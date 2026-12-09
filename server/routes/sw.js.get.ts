// Custom domain: the service worker of the site that owns the host, scope `/`
export default defineEventHandler((event) => serviceWorkerResponse(event))
