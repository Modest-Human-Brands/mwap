import type { H3Event } from 'h3'
import type { PageObjectResponse } from '@notionhq/client'

// Who may act for an organization, with the rules of MDoc: the Notion "Organization" database holds the organizations (text
// property "Id", relation "Organization Members"), each member page a "Status" and the relation "User"
const MEMBER_STATUSES = new Set(['Verified', 'Active'])
const PREVIEW_CACHE_MS = 30_000

export const NOTION_ID = /^[\da-f]{8}-?[\da-f]{4}-?[\da-f]{4}-?[\da-f]{4}-?[\da-f]{12}$/i

const plainId = (id: string) => id.replaceAll('-', '').toLowerCase()

/** A Notion page ID in one spelling (lowercase, with dashes), so a stored owner matches however the id is sent */
export const dashedId = (id: string) => plainId(id).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')

interface Organization {
  /** The "Id" slug, which sites are stored under; a page without one goes by its page ID */
  id: string
  /** User ids of the members whose status lets them act */
  members: string[]
}

function accessError(statusCode: number, statusMessage: string, field: string, message: string, code: string) {
  return createError({ statusCode, statusMessage, data: { errors: [{ field, message, code }] } })
}

const unknownOrganization = (orgId: string) => accessError(404, 'Organisation not found', 'x-org-id', `No organisation "${orgId}" exists`, 'organization_not_found')

// --- Built-in organizations for tests and local work (NUXT_MWAP_PRIVATE_ORG_NOTION_DB_ID=sample)
const SAMPLE_USERS = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222']
const SAMPLE_PAGES: Record<string, string> = {
  'pm-org': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'pm-other-org': 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'pm-empty-org': 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  default: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
}

function sampleOrganizationOf(orgId: string): Organization {
  const id = Object.keys(SAMPLE_PAGES).find((slug) => slug === orgId || plainId(SAMPLE_PAGES[slug]!) === plainId(orgId))
  if (!id) throw unknownOrganization(orgId)
  // A user who is listed but not yet verified is, to the check, not a member
  return { id, members: SAMPLE_USERS }
}

// --- Notion
type Page = Pick<PageObjectResponse, 'id' | 'properties' | 'parent'>

const textOf = (page: Page, name: string) => {
  const property = page.properties[name]
  return property?.type === 'rich_text'
    ? property.rich_text
        .map((t) => t.plain_text)
        .join('')
        .trim()
    : ''
}

const relationOf = (page: Page, name: string) => {
  const property = page.properties[name]
  return property?.type === 'relation' ? property.relation.map(({ id }) => id) : []
}

/** The Id slug of an organization page, or its page ID when it has none */
export const organizationIdOf = (page: Page) => textOf(page, 'Id') || plainId(page.id)

async function findPage(orgId: string, source: string): Promise<Page> {
  if (NOTION_ID.test(orgId)) {
    const page = (await notion.pages.retrieve({ page_id: orgId }).catch((error: { code?: string }) => {
      if (error?.code === 'object_not_found') throw unknownOrganization(orgId)
      throw error
    })) as PageObjectResponse
    // Any other page the integration can read must not pass for an organization
    const parent = page.parent?.type === 'data_source_id' ? page.parent.data_source_id : ''
    if (plainId(parent) !== plainId(source)) throw unknownOrganization(orgId)
    return page
  }

  const { results } = await notion.dataSources.query({ data_source_id: source, filter: { property: 'Id', rich_text: { equals: orgId } }, page_size: 2 })
  if (results.length > 1) throw accessError(409, 'Conflict', 'x-org-id', `More than one organisation has the Id "${orgId}"`, 'ambiguous_organization')
  if (!results.length) throw unknownOrganization(orgId)
  return results[0] as PageObjectResponse
}

async function notionOrganization(orgId: string, userId: string, source: string): Promise<Organization> {
  const page = await findPage(orgId, source)
  // One lookup per member. A page lists at most 25 relations, far above the size of an organization here
  const members = (await Promise.all(relationOf(page, 'Organization Members').map((id) => notion.pages.retrieve({ page_id: id })))) as PageObjectResponse[]
  const allowed = members.filter(({ properties }) => {
    const status = properties.Status
    const name = status?.type === 'status' ? status.status?.name : status?.type === 'select' ? status.select?.name : undefined
    return MEMBER_STATUSES.has(name ?? '')
  })
  return { id: organizationIdOf(page), members: allowed.flatMap((member) => relationOf(member, 'User')).filter((id) => plainId(id) === plainId(userId)) }
}

const cache = new Map<string, { expires: number; id: string }>()

/**
 * The organization of x-org-id (its Id slug or page ID), for a user who is a verified member of it: 404 when there is no such
 * organization, 403 when the user is not a member, 503 when Notion cannot be asked. Returns the Id the sites are stored under.
 * `cached` accepts a membership checked up to 30 seconds ago and is only for previews.
 */
export async function requireMembership(event: H3Event, orgId: string, userId: string, { cached = false } = {}): Promise<string> {
  const source = String(useRuntimeConfig(event).mwap.private.orgNotionDbId ?? '')
  if (!source) throw accessError(500, 'Organisation database is not configured', 'x-org-id', 'NUXT_MWAP_PRIVATE_ORG_NOTION_DB_ID is not set', 'not_configured')

  const key = `${plainId(orgId)}|${plainId(userId)}`
  const hit = cached ? cache.get(key) : undefined
  if (hit && hit.expires > Date.now()) return hit.id

  const organization = await (source === 'sample' ? Promise.resolve().then(() => sampleOrganizationOf(orgId)) : notionOrganization(orgId, userId, source)).catch((error: unknown) => {
    if (isError(error)) throw error
    console.error(`[organizations] lookup failed: ${(error as Error).message}`)
    throw createError({ statusCode: 503, statusMessage: 'Organisation source unavailable' })
  })

  if (!organization.members.some((id) => plainId(id) === plainId(userId))) {
    cache.delete(key)
    throw accessError(403, 'Forbidden', 'x-user-id', 'You are not a verified member of this organisation', 'not_a_member')
  }

  for (const [k, { expires }] of cache) if (expires < Date.now()) cache.delete(k)
  cache.set(key, { expires: Date.now() + PREVIEW_CACHE_MS, id: organization.id })
  return organization.id
}
