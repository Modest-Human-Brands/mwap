// Sites stored before URL schemes were restricted may hold a "javascript:" (or similar) URL; it is never handed out.
// URL fields are known by their key: "...Url", "...Endpoint" and "ogImage" are loaded or posted to, "url" and "href" are followed
const LOADED = /(Url|Endpoint)$|^ogImage$/
const FOLLOWED = /^(url|href)$/
const WEB = ['http:', 'https:']
const LINK = [...WEB, 'mailto:', 'tel:']

// Parsed as a browser would, so padding or line breaks inside the scheme do not hide it; anchors and paths stay relative
const protocolOf = (value: string) => (URL.canParse(value, 'https://relative.invalid/') ? new URL(value, 'https://relative.invalid/').protocol : '')

export function withSafeUrls<T>(value: T, key = ''): T {
  if (typeof value === 'string') {
    const allowed = LOADED.test(key) ? WEB : FOLLOWED.test(key) ? LINK : undefined
    return (allowed && !allowed.includes(protocolOf(value)) ? '#' : value) as T
  }
  if (Array.isArray(value)) return value.map((item) => withSafeUrls(item, key)) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, withSafeUrls(item, name)])) as T
  return value
}
