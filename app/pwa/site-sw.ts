/// <reference lib="webworker" />
/**
 * Service worker of ONE site. The server serves it from the site's own path (`/<slug>/sw.js`, or `/sw.js` on a custom domain)
 * with `self.__MWAP_SITE__` set in front (server/utils/pwa-routes.ts), so everything below is scoped by that identity:
 * - only navigations inside the site's scope are handled, never another site's pages, the editor preview or the API
 * - caches are named after the site; a site never reads or deletes the caches of another
 * - the offline page is the site's own, in its brand colors
 * Pages are network-first, so a visitor never sees an old version of the site while online; assets are content-hashed, so keeping them is safe.
 */
import { ExpirationPlugin } from 'workbox-expiration'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { registerRoute, setCatchHandler } from 'workbox-routing'
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies'

interface SiteIdentity {
  slug: string
  name: string
  /** Scope, with a trailing slash: `/` or `/<slug>/` */
  base: string
  /** Changes when the brand changes; versions the offline page */
  version: string
  /** URL of the offline page */
  offline: string
}

declare const self: ServiceWorkerGlobalScope & { __MWAP_SITE__: SiteIdentity }

const site = self.__MWAP_SITE__
const prefix = `mwap-${site.slug}-`
const caches_ = { shell: `${prefix}shell-${site.version}`, pages: `${prefix}pages`, assets: `${prefix}assets`, media: `${prefix}media`, fonts: `${prefix}fonts` }
const sameOrigin = (url: URL) => url.origin === self.location.origin
// Never handled: the API (editor and private calls), the preview, MDrive's signed or video traffic
const NEVER = /^\/(api|_preview|__sitemap__|mcp)(\/|$)/

self.addEventListener('install', (event) => {
  // The offline page is the only thing the worker needs to work offline at all; the rest is cached as it is visited
  event.waitUntil(
    caches
      .open(caches_.shell)
      .then((cache) => cache.add(new Request(site.offline, { cache: 'reload' })))
      // A new version takes over at once: pages are network-first, so nobody is kept on an old copy of the site
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set(Object.values(caches_))
      // Only this site's caches (`mwap-<slug>-`), and only those of other versions
      for (const name of await caches.keys()) if (name.startsWith(prefix) && !keep.has(name)) await caches.delete(name)
      await self.clients.claim()
    })()
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting()
})

// Pages of this site
registerRoute(
  ({ request, url }) => request.mode === 'navigate' && sameOrigin(url) && url.pathname.startsWith(site.base) && !NEVER.test(url.pathname),
  new NetworkFirst({
    cacheName: caches_.pages,
    networkTimeoutSeconds: 4,
    plugins: [new CacheableResponsePlugin({ statuses: [200] }), new ExpirationPlugin({ maxEntries: 40, maxAgeSeconds: 7 * 24 * 3600, purgeOnQuotaError: true })],
  })
)

// Built assets, fonts and images of the site (content-hashed or immutable at the server)
registerRoute(
  ({ request, url }) => sameOrigin(url) && /^\/(_nuxt|_ipx|fonts|images)\//.test(url.pathname) && ['style', 'script', 'image', 'font'].includes(request.destination),
  new CacheFirst({
    cacheName: caches_.assets,
    plugins: [new CacheableResponsePlugin({ statuses: [200] }), new ExpirationPlugin({ maxEntries: 150, maxAgeSeconds: 30 * 24 * 3600, purgeOnQuotaError: true })],
  })
)

// Pictures from MDrive (stable URLs, immutable). Video is not cached: it is streamed in ranges
registerRoute(
  ({ request, url }) => sameOrigin(url) && url.pathname.startsWith('/media/') && request.destination === 'image',
  new CacheFirst({
    cacheName: caches_.media,
    plugins: [new CacheableResponsePlugin({ statuses: [200] }), new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 30 * 24 * 3600, purgeOnQuotaError: true })],
  })
)

// The brand's Google font
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
  new StaleWhileRevalidate({ cacheName: caches_.fonts, plugins: [new CacheableResponsePlugin({ statuses: [0, 200] }), new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 365 * 24 * 3600 })] })
)

// A page that is neither reachable nor cached: the offline page of the site
setCatchHandler(async ({ request }) => {
  if (request.mode === 'navigate') {
    const offline = await caches.match(site.offline, { cacheName: caches_.shell })
    if (offline) return offline
  }
  return Response.error()
})
