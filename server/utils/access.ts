import type { H3Event } from 'h3'
import { z } from 'zod'

const userIdSchema = z.string().regex(NOTION_ID, 'x-user-id is the Notion page ID of the user').transform(dashedId)

/** Reads who makes the request from the x-user-id header; 400 when it is missing or not a Notion page ID */
export function requireUserId(event: H3Event): string {
  const result = userIdSchema.safeParse(getHeader(event, 'x-user-id')?.trim() ?? '')
  if (!result.success) throw validationError([{ field: 'x-user-id', message: result.error.issues[0]!.message, code: 'invalid_format' }])
  return result.data
}

/**
 * What every protected route needs, checked in this order: the API key (401), then the organization and the user headers (400),
 * then that the organization exists (404) and the user is a verified member of it (403). The key goes first so a wrong key
 * never learns whether the organization exists. The key identifies the calling application, never a tenant.
 * Always await it. The organization returned is its Id, also when x-org-id was its page ID.
 */
export async function requireAccess(event: H3Event, options: { cached?: boolean } = {}): Promise<{ orgId: string; userId: string }> {
  requireApiKey(event)
  const requested = requireOrgId(event)
  const userId = requireUserId(event)
  return { orgId: await requireMembership(event, requested, userId, options), userId }
}

/**
 * Reads are public. A read that sends an API key asks to be scoped to its organization, so the whole check applies
 * (a wrong key is 401, never a quiet fall back to the public answer) and the caller's organization is returned.
 */
export async function optionalAccess(event: H3Event) {
  return getHeader(event, 'x-api-key') === undefined ? undefined : await requireAccess(event)
}

/** Only the user who created a site can change or delete it; a site saved before owners were recorded has none and stays open to its organization */
export function assertOwner(site: SitePayload, userId: string): void {
  if (site.createdBy && site.createdBy !== userId) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'This site was created by another user of your organization' })
  }
}

/** A site as the public sees it: without who owns it */
export function withoutOwner(site: SitePayload): SitePayload {
  const { createdBy: _createdBy, updatedBy: _updatedBy, ...rest } = site
  return rest
}
