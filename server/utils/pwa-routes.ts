import type { H3Event } from 'h3'
import { buildManifest, isPwaIconFile, pwaBase, pwaSettings, pwaVersion } from '../../shared/utils/pwa'
import type { SitePayload } from '../../shared/types/site'
import { siteIcon } from './pwa-icons'
import { offlinePage } from './pwa-offline'

/** File name of the service worker the Nuxt PWA module builds (see `pwa` in nuxt.config.ts); served per site below, with the site's identity in front of it */
export const SW_BUILD_FILE = '/mwap-sw.js'

const notFound = (what: string) => createError({ statusCode: 404, statusMessage: `Not found: ${what}` })

/**
 * The site a PWA route answers for, and where it lives. On a custom domain (server/middleware/domain.ts) the routes are at the root
 * and the site is the domain's; on the shared host they are under `/<slug>/`. A site that turned its PWA off, or does not exist, is a 404.
 */
export async function pwaSiteOf(event: H3Event): Promise<{ site: SitePayload; customDomain: boolean; base: string }> {
  const domain = event.context.customDomain as { slug: string } | undefined
  const slug = domain?.slug ?? getRouterParam(event, 'slug') ?? ''
  const site = slug ? await getSite(slug) : undefined
  if (!site || !pwaSettings(site).enabled) throw notFound(slug || 'site')
  return { site, customDomain: !!domain, base: pwaBase(site.slug, !!domain) }
}

export async function manifestResponse(event: H3Event) {
  const { site, customDomain } = await pwaSiteOf(event)
  setHeader(event, 'Content-Type', 'application/manifest+json; charset=utf-8')
  setHeader(event, 'Cache-Control', PUBLIC_SITE_CACHE)
  return buildManifest(site, customDomain)
}

export async function iconResponse(event: H3Event) {
  const file = getRouterParam(event, 'file')
  if (!isPwaIconFile(file)) throw notFound('icon')
  const { site } = await pwaSiteOf(event)

  // The URL never changes; the ETag does when the brand does, so a cache revalidates cheaply
  const etag = `"${pwaVersion(site)}-${file}"`
  setHeader(event, 'ETag', etag)
  setHeader(event, 'Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400')
  if (getRequestHeader(event, 'if-none-match') === etag) {
    setResponseStatus(event, 304)
    return ''
  }
  setHeader(event, 'Content-Type', 'image/png')
  return siteIcon(site, file)
}

/** The offline page of a site, in its colors. Precached by the service worker; also a plain page of its own */
export async function offlineResponse(event: H3Event) {
  const slug = getRouterParam(event, 'slug') ?? ''
  const site = await getSite(slug)
  if (!site || !pwaSettings(site).enabled) throw notFound(slug)
  setHeader(event, 'Content-Type', 'text/html; charset=utf-8')
  setHeader(event, 'Cache-Control', 'public, max-age=300')
  setHeader(event, 'X-Robots-Tag', 'noindex')
  return offlinePage(site)
}

let built: Promise<string> | undefined

/** The built worker, read once per process (it is a static asset of the build) */
function workerSource(): Promise<string> {
  built ??= $fetch<string>(SW_BUILD_FILE, { responseType: 'text' }).catch((error) => {
    built = undefined
    throw error
  })
  return built
}

/**
 * The service worker of one site: the shared worker with the site's identity (slug, scope, cache names, offline page) set in front.
 * It is served from the site's own path, so the browser cannot give it a wider scope than the site; the answer is never cached
 * (a changed brand changes the bytes, and that is what makes browsers install the new worker).
 */
export async function serviceWorkerResponse(event: H3Event) {
  const { site, base } = await pwaSiteOf(event)

  let source: string
  try {
    source = await workerSource()
  } catch {
    // Only a dev server without a build: there is no worker to hand out
    throw createError({ statusCode: 503, statusMessage: 'Service worker is not built' })
  }

  const config = { slug: site.slug, name: site.brand.name, base, version: pwaVersion(site), offline: `/api/site/${site.slug}/offline` }
  setHeader(event, 'Content-Type', 'text/javascript; charset=utf-8')
  setHeader(event, 'Cache-Control', 'no-cache')
  setHeader(event, 'Service-Worker-Allowed', base)
  return `self.__MWAP_SITE__=${JSON.stringify(config).replace(/</g, '\\u003c')};\n${source}`
}
