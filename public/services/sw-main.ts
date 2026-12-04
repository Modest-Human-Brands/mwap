import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'
import { NetworkFirst, NetworkOnly, CacheFirst } from 'workbox-strategies'
import { onNotificationClick, onPush } from './sw-push'

declare let self: ServiceWorkerGlobalScope & { __WB_MANIFEST: unknown[] }

const entries = self.__WB_MANIFEST

// During development, also cache “/” so you can test offline:
if (import.meta.env.DEV) {
  entries.push({ url: '/', revision: Math.random().toString() })
}

// 1) Precache all injected files (including index.html)
precacheAndRoute(entries)

// 2) Clean up old caches
cleanupOutdatedCaches()

// 3) For navigation requests, always serve the cached SPA shell:
// 1) HTML navigations
registerRoute(
  ({ request }) => request.mode === 'navigate',
  new NetworkFirst({
    cacheName: 'html-cache',
    networkTimeoutSeconds: 3,
  })
)

// 2) JSON API: fresh from the network, the cache only answers when that fails. A request with an API key is never cached
const isApi = (url: URL) => url.origin === self.location.origin && url.pathname.startsWith('/api/')

registerRoute(({ url, request }) => isApi(url) && request.headers.has('x-api-key'), new NetworkOnly())

registerRoute(
  ({ url }) => isApi(url),
  new NetworkFirst({
    cacheName: 'public-api-cache',
    plugins: [],
  })
)

// The cache of earlier versions answered stale first and could hold answers to requests with a key
self.addEventListener('activate', (event) => event.waitUntil(caches.delete('api-cache')))

// 3) Static assets
registerRoute(
  ({ request }) => ['style', 'script', 'image', 'font'].includes(request.destination),
  new CacheFirst({
    cacheName: 'assets-cache',
    plugins: [],
  })
)

// 4) Register event listeners
self.addEventListener('push', onPush)
self.addEventListener('notificationclick', onNotificationClick)
