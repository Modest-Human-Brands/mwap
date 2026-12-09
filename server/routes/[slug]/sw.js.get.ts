// /<slug>/sw.js: the service worker of one site, scope `/<slug>/`
export default defineEventHandler((event) => serviceWorkerResponse(event))
