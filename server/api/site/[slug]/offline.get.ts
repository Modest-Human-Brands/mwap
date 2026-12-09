// Offline page of a site, precached by its service worker (see server/utils/pwa-routes.ts)
export default defineEventHandler((event) => offlineResponse(event))
