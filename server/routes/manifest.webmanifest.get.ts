// Custom domain: the manifest of the site that owns the host (the shared host has no site at its root)
export default defineEventHandler((event) => manifestResponse(event))
