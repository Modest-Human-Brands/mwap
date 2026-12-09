/**
 * Same-origin delivery of MDrive media: `/media/<kind>/<slug>` on a site's own domain. The server fetches it from MDrive and
 * follows MDrive's 302 to the CDN itself, so a crawler sees one 200 on the site's domain and no redirect. Only released media
 * is public at MDrive (anything else answers 403/404 there), which is a 404 here: pages fall back to their poster or placeholder.
 */
export const KINDS = ['image', 'video'] as const
export type DriveKind = (typeof KINDS)[number]

export const IMMUTABLE = 'public, max-age=31536000, immutable'
const MISSING_CACHE = 'public, max-age=60'
const SLUG = /^[a-z\d][\w.-]{0,200}$/i

/** What passes through from the CDN's answer. Cache-control is replaced, never copied */
const PASS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified', 'content-disposition']
/** What a visitor may send on to the CDN: conditional and range requests, and the formats the browser accepts */
const FORWARD = ['if-none-match', 'if-modified-since', 'range', 'if-range', 'accept']

export const isDriveKind = (value: unknown): value is DriveKind => KINDS.includes(value as DriveKind)
export const isDriveSlug = (value: unknown): value is string => typeof value === 'string' && SLUG.test(value) && !value.includes('..')

/**
 * The request to MDrive: always the stable path, never a query (a visitor cannot hand MWap a signed `?exp=&sig=` URL and get
 * `private, no-store` or unreleased media), and never the service key.
 */
export function upstreamRequest(baseUrl: string, kind: DriveKind, slug: string, incoming: Headers): { url: string; headers: Record<string, string> } {
  const headers: Record<string, string> = {}
  for (const name of FORWARD) {
    const value = incoming.get(name)
    if (value) headers[name] = value
  }
  return { url: `${baseUrl.replace(/\/$/, '')}/media/${kind}/${encodeURIComponent(slug)}`, headers }
}

export interface Upstream {
  status: number
  headers: Headers
  body: ReadableStream<Uint8Array> | null
}

/** What this server answers for what MDrive (after the CDN) answered */
export function proxyAnswer(upstream: Upstream): { status: number; headers: Record<string, string>; body: ReadableStream<Uint8Array> | null } {
  const { status } = upstream
  // Not released, no longer released, or unknown: all the same to the visitor
  if (status === 403 || status === 404 || status === 410) return { status: 404, headers: { 'cache-control': MISSING_CACHE }, body: null }
  if (status >= 500 || (status >= 300 && status !== 304)) return { status: 502, headers: { 'cache-control': 'no-store' }, body: null }

  const headers: Record<string, string> = {}
  for (const name of PASS) {
    const value = upstream.headers.get(name)
    if (value) headers[name] = value
  }
  headers['cache-control'] = IMMUTABLE
  return { status, headers, body: status === 304 ? null : upstream.body }
}
