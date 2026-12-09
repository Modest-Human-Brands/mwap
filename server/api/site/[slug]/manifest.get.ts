/** Web app manifest of one site (same body as `/<slug>/manifest.webmanifest`, which the pages link to): installing the site uses its brand and not MWap's identity */
export default defineEventHandler((event) => manifestResponse(event))
