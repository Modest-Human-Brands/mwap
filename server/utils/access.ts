import type { H3Event } from 'h3'
import type { Auth } from './auth'

/**
 * Who makes a protected request, as server/middleware/auth.ts checked it: the API key (401), the organization and member
 * headers (400), that the organization exists (404) and the member is a verified member of it (403).
 * `orgId` is the organization's Id slug, which sites are stored under; `userId` is the member page ID, which new sites
 * record as their owner. `ownerIds` also holds the member's User page, which sites recorded before members were sent.
 */
export async function requireAccess(event: H3Event, _options: { cached?: boolean } = {}): Promise<{ orgId: string; userId: string; ownerIds: string[] }> {
  const auth = getAuth(event)
  const userId = auth.memberId ?? ''
  return { orgId: auth.orgSlug, userId, ownerIds: [userId, auth.userPageId].filter((id): id is string => !!id) }
}

/**
 * Reads are public. A read that sends an API key asks to be scoped to its organization, so the whole check applies
 * (a wrong key is 401, never a quiet fall back to the public answer) and the caller's organization is returned.
 */
export async function optionalAccess(event: H3Event) {
  return (event.context as { auth?: Auth }).auth ? await requireAccess(event) : undefined
}

/** Only the user who created a site can change or delete it; a site saved before owners were recorded has none and stays open to its organization */
export function assertOwner(site: SitePayload, ownerIds: string[]): void {
  if (site.createdBy && !ownerIds.includes(site.createdBy)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'This site was created by another user of your organization' })
  }
}

/** A site as the public sees it: without who owns it */
export function withoutOwner(site: SitePayload): SitePayload {
  const { createdBy: _createdBy, updatedBy: _updatedBy, ...rest } = site
  return rest
}
