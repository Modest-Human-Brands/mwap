// Shared auth for the Modest Human Brands services (MConnect, MDoc, MDrive, MWap). MWap runs on Nuxt (h3 v1), so this
// copy uses h3 v1 helpers and also knows the built-in sample organizations; the rules are the same as the others.
import { timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'
import type { PageObjectResponse } from '@notionhq/client'

/**
 * Who a request acts for, set by server/middleware/auth.ts.
 * - `user`: an Organization Member acting through an app (`x-org-id` + `x-user-id`)
 * - `system`: a service acting for an organization, with no member (`x-org-id` only)
 * - `service`: a service call that is not scoped to an organization (API key only)
 */
export interface Auth {
  actor: 'user' | 'system' | 'service'
  /** The Notion Organization page id (lowercase, dashed). Empty for `service`. */
  orgId: string
  /** The organization's `Id` text (e.g. `modest-human-brands`), which sites are stored under. Empty for `service`. */
  orgSlug: string
  /** The Notion Organization Member page id (lowercase, dashed), from `x-user-id`. Null unless `user`. */
  memberId: string | null
  /** The Notion User page the member links to. Null when there is none. */
  userPageId: string | null
  name: string | null
  /** The member's Role, e.g. CEO or Marketing. */
  role: string | null
  /** `team` when the Role is a team role, otherwise `client`. Null unless `user`. */
  kind: 'team' | 'client' | null
}

export type RouteKind = 'public' | 'service' | 'system' | 'user'

/** One spelling of a Notion id: lowercase, with dashes. */
export const toUuid = (id: string) =>
  id
    .replaceAll('-', '')
    .toLowerCase()
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')

/** The one error shape of every service: `data.errors[{ field, message, code }]`. */
export function authError(statusCode: number, statusMessage: string, field: string, message: string, code: string) {
  return createError({ statusCode, statusMessage, message, data: { errors: [{ field, message, code }] } })
}

export function getAuth(event: H3Event): Auth {
  const auth = (event.context as { auth?: Auth }).auth
  if (!auth) throw authError(401, 'Unauthorized', 'x-api-key', 'This request is not authenticated.', 'unauthorized')
  return auth
}

// --- API key

/** 503 when no key is configured (never "no protection"), 401 when the key is missing or wrong. */
export function assertApiKey(event: H3Event, expected: string | undefined) {
  if (!expected) throw authError(503, 'Service Unavailable', 'x-api-key', 'No API key is configured on this server.', 'not_configured')
  const provided = getHeader(event, 'x-api-key') ?? ''
  const valid = provided.length === expected.length && timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
  if (!valid) throw authError(401, 'Unauthorized', 'x-api-key', 'A valid x-api-key header is required.', 'unauthorized')
}

// --- Organizations and members, read from Notion and shared by every request for 30 seconds

/** Member statuses that may act. Unfilled, Filled and Inactive may not. */
const MEMBER_STATUSES = new Set(['verified', 'active'])
/** Roles that make a member part of the team. Any other Role, or none, is a client. Lower-case. */
const TEAM_ROLES = new Set(['ceo', 'managing director', 'system', 'marketing and sales'])
const CACHE_MS = 30_000

interface Member {
  name: string | null
  role: string | null
  userPageId: string | null
}

interface Organization {
  id: string
  slug: string
  /** Members whose status lets them act, by member page id. */
  members: Map<string, Member>
}

// Built-in organizations for tests and local work (NUXT_MWAP_PRIVATE_ORG_NOTION_DB_ID=sample): their members' page ids
const SAMPLE_MEMBERS = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222']
const SAMPLE_ORGANIZATIONS: Record<string, string> = {
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa': 'pm-org',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb': 'pm-other-org',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc': 'pm-empty-org',
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd': 'default',
}

function sampleOrganization(orgId: string): Organization | null {
  const slug = SAMPLE_ORGANIZATIONS[orgId]
  if (!slug) return null
  return { id: orgId, slug, members: new Map(SAMPLE_MEMBERS.map((id) => [id, { name: null, role: null, userPageId: id }])) }
}

type Page = Pick<PageObjectResponse, 'id' | 'properties' | 'parent'>
type RichText = { plain_text?: string; text?: { content?: string } }[]
/** The Notion properties read here, of the Organization and Organization Member pages. */
type Property = { relation?: { id: string }[]; status?: { name?: string } | null; select?: { name?: string } | null; rich_text?: RichText; title?: RichText }
type Properties = Record<string, Property | undefined>
const textOf = (property: { rich_text?: RichText; title?: RichText } | undefined) =>
  (property?.rich_text ?? property?.title ?? [])
    .map((t) => t.plain_text ?? t.text?.content ?? '')
    .join('')
    .trim()

async function notionOrganization(orgId: string, source: string): Promise<Organization | null> {
  const page = (await notion.pages.retrieve({ page_id: orgId }).catch((error: { code?: string; status?: number }) => {
    if (error?.code === 'object_not_found' || error?.code === 'validation_error' || error?.status === 404) return null
    throw error
  })) as Page | null
  // Any other page the integration can read must not pass for an organization
  const parent = page?.parent?.type === 'data_source_id' ? page.parent.data_source_id : ''
  if (!page || toUuid(parent) !== toUuid(source)) return null
  const properties = page.properties as Properties

  const relation: { id: string }[] = properties['Organization Members']?.relation ?? []
  // One lookup per member. A relation lists at most 25 pages, far above the size of an organization here
  const pages = (await Promise.all(relation.map(({ id }) => notion.pages.retrieve({ page_id: id })))) as Page[]
  const members = new Map<string, Member>()
  for (const member of pages) {
    const p = member.properties as Properties
    const status = (p.Status?.status?.name ?? p.Status?.select?.name ?? '').toLowerCase()
    if (!MEMBER_STATUSES.has(status)) continue
    const user = p.User?.relation?.[0]?.id as string | undefined
    members.set(toUuid(member.id), { name: textOf(p.Name) || null, role: p.Role?.select?.name ?? null, userPageId: user ? toUuid(user) : null })
  }
  return { id: toUuid(page.id), slug: textOf(properties.Id) || toUuid(page.id), members }
}

const orgCache = new Map<string, { expires: number; org: Promise<Organization | null> }>()

function loadOrganization(orgId: string, source: string): Promise<Organization | null> {
  const hit = orgCache.get(orgId)
  if (hit && hit.expires > Date.now()) return hit.org
  const org = source === 'sample' ? Promise.resolve(sampleOrganization(orgId)) : notionOrganization(orgId, source)
  orgCache.set(orgId, { expires: Date.now() + CACHE_MS, org })
  // A failed lookup is not remembered, so the next request tries again
  org.catch(() => {
    if (orgCache.get(orgId)?.org === org) orgCache.delete(orgId)
  })
  return org
}

function readId(event: H3Event, header: 'x-org-id' | 'x-user-id', fallback?: string | null) {
  const value = (getHeader(event, header) ?? fallback ?? '').trim()
  const label = header === 'x-org-id' ? 'the Notion page ID of the organization' : 'the Notion page ID of the organization member'
  if (!value) throw authError(400, 'Bad Request', header, `An ${header} header is required: ${label}.`, 'required')
  if (!NOTION_ID.test(value)) throw authError(400, 'Bad Request', header, `${header} must be ${label}.`, 'invalid_format')
  return toUuid(value)
}

async function organizationOf(event: H3Event, orgId: string) {
  const source = String(useRuntimeConfig(event).mwap.private.orgNotionDbId ?? '')
  if (!source) throw authError(500, 'Organisation database is not configured', 'x-org-id', 'NUXT_MWAP_PRIVATE_ORG_NOTION_DB_ID is not set', 'not_configured')
  let org: Organization | null
  try {
    org = await loadOrganization(orgId, source)
  } catch (error) {
    console.error(`[auth] organization lookup failed: ${(error as Error).message}`)
    throw authError(502, 'Bad Gateway', 'x-org-id', 'Could not read the organization from Notion.', 'lookup_failed')
  }
  if (!org) throw authError(404, 'Not Found', 'x-org-id', 'No organization has this ID.', 'organization_not_found')
  return org
}

/**
 * Checks a request of the given kind, after its API key, and returns who it acts for. In order: the org and member
 * headers (400), that the organization exists (404) and that the member is Verified or Active in it (403).
 */
export async function resolveAuth(event: H3Event, kind: Exclude<RouteKind, 'public'>, orgFallback?: string | null): Promise<Auth> {
  if (kind === 'service') return { actor: 'service', orgId: '', orgSlug: '', memberId: null, userPageId: null, name: null, role: null, kind: null }

  const orgId = readId(event, 'x-org-id', orgFallback)
  // A `system` route still acts for a member when one is named
  const memberId = kind === 'user' || getHeader(event, 'x-user-id') ? readId(event, 'x-user-id') : null
  const org = await organizationOf(event, orgId)
  if (!memberId) return { actor: 'system', orgId: org.id, orgSlug: org.slug, memberId: null, userPageId: null, name: null, role: null, kind: null }

  const member = org.members.get(memberId)
  if (!member) throw authError(403, 'Forbidden', 'x-user-id', 'This member is not a verified or active member of the organization.', 'not_a_member')
  return {
    actor: 'user',
    orgId: org.id,
    orgSlug: org.slug,
    memberId,
    userPageId: member.userPageId,
    name: member.name,
    role: member.role,
    kind: member.role && TEAM_ROLES.has(member.role.toLowerCase()) ? 'team' : 'client',
  }
}

/** The answer of `GET /api/access`: who the caller is, the same in every service. */
export function accessProfile(auth: Auth) {
  return {
    organization: { id: auth.orgId, slug: auth.orgSlug },
    member: { id: auth.memberId, userId: auth.userPageId, name: auth.name, role: auth.role },
    role: auth.kind,
  }
}
