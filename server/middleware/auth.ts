/**
 * Which API routes need a member of an organization. Site reads stay public, but a read that sends an API key asks to be
 * scoped to its organization, so it gets the whole check too (a wrong key is 401, never a quiet fall back).
 */
const USER_ROUTES: [method: string | null, pattern: RegExp][] = [
  ['GET', /^\/api\/access$/],
  ['GET', /^\/api\/site$/], // the list is the caller's own organization's
  ['POST', /^\/api\/site$/],
  ['POST', /^\/api\/site\/template\/preview$/], // rendering costs the server, so it takes the same access as a write
  ['PUT', /^\/api\/site\/[^/]+$/],
  ['DELETE', /^\/api\/site\/[^/]+$/],
]

export default defineEventHandler(async (event) => {
  const { pathname } = getRequestURL(event)
  if (event.method === 'OPTIONS' || !pathname.startsWith('/api/')) return

  const required = USER_ROUTES.some(([method, pattern]) => (!method || method === event.method) && pattern.test(pathname))
  if (!required && getHeader(event, 'x-api-key') === undefined) return

  assertApiKey(event, useRuntimeConfig(event).mwap.private.apiKey)
  event.context.auth = await resolveAuth(event, 'user')
})
