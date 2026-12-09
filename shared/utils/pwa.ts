/**
 * Per-site PWA: what a site installs as. Pure functions shared by the server routes (manifest, icons, service worker) and the
 * head of the pages, so both always agree on the URLs. See the "Installable sites" section of the README.
 */

import { sitePage } from './site'
import type { SitePayload } from '../types/site'

type PwaSite = Pick<SitePayload, 'slug' | 'brand' | 'data' | 'pwa'>

/** The icons a site serves, at `<base>_pwa/<file>`. `maskable` icons keep the artwork inside the 80% safe zone and fill the whole square with the brand color */
export const PWA_ICONS = {
  'icon-192.png': { size: 192, maskable: false, purpose: 'any' },
  'icon-512.png': { size: 512, maskable: false, purpose: 'any' },
  'icon-maskable-512.png': { size: 512, maskable: true, purpose: 'maskable' },
  'apple-touch-icon.png': { size: 180, maskable: true, purpose: 'apple' },
  'favicon-32.png': { size: 32, maskable: false, purpose: 'favicon' },
} as const

export type PwaIconFile = keyof typeof PWA_ICONS

export const isPwaIconFile = (value: unknown): value is PwaIconFile => typeof value === 'string' && Object.hasOwn(PWA_ICONS, value)

/** The install settings of a site, defaults applied. A site without `pwa` installs and shows the prompt */
export function pwaSettings(site: Pick<SitePayload, 'pwa'>) {
  return { enabled: site.pwa?.enabled ?? true, installPrompt: site.pwa?.installPrompt ?? true, shortName: site.pwa?.shortName, themeColor: site.pwa?.themeColor }
}

/**
 * Where the site lives on its host, always with a trailing slash: `/` on its own domain, `/<slug>/` on the shared host.
 * The trailing slash matters: a scope of `/a` would also take `/ab`, so two sites could end up sharing one install.
 */
export const pwaBase = (slug: string, customDomain: boolean) => (customDomain ? '/' : `/${slug}/`)

/** `#0ea` / `#0ea5e9` / `#0ea5e9ff` -> `#0ea5e9` (manifest colors are opaque six-digit hex) */
export function normalizeHex(hex: string): string {
  const digits = hex.replace(/^#/, '')
  const full = digits.length <= 4 ? [...digits].map((d) => d + d).join('') : digits
  return `#${full.slice(0, 6).toLowerCase()}`
}

/** Black or white, whichever reads on `hex` (WCAG relative luminance) */
export function readableOn(hex: string): '#000000' | '#ffffff' {
  const value = parseInt(normalizeHex(hex).slice(1), 16)
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff'
}

/** The letters of the fallback icon: the initials of the first two words of the name (`Sample Model` -> `SM`), one letter for one word */
export function monogramOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? [words[0], words[1]].map((w) => [...w!][0]!).join('') : [...(words[0] ?? '?')].slice(0, 1).join('')
  return letters.toUpperCase()
}

/** Name under the icon: the configured one, else the brand name cut to 12 characters */
export const shortNameOf = (site: PwaSite) => (pwaSettings(site).shortName ?? site.brand.name).slice(0, 12)

/** The site's own web app manifest. `scope` and `id` differ per site, so two sites on one host are two installs */
export function buildManifest(site: PwaSite, customDomain: boolean) {
  const { brand } = site
  const base = pwaBase(site.slug, customDomain)
  const settings = pwaSettings(site)
  const description = sitePage(site.data, 'home', brand.name)?.description ?? brand.name
  const icon = (file: PwaIconFile) => ({ src: `${base}_pwa/${file}`, sizes: `${PWA_ICONS[file].size}x${PWA_ICONS[file].size}`, type: 'image/png', purpose: PWA_ICONS[file].purpose })

  return {
    id: base,
    name: brand.name,
    short_name: shortNameOf(site),
    description,
    lang: 'en',
    start_url: base,
    scope: base,
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    background_color: normalizeHex(brand.colors.background),
    theme_color: normalizeHex(settings.themeColor ?? brand.colors.background),
    icons: [icon('icon-192.png'), icon('icon-512.png'), icon('icon-maskable-512.png')],
  }
}

/** Version of a site as far as the service worker and the icons are concerned: changes when any of what they show changes */
export function pwaVersion(site: PwaSite): string {
  const input = JSON.stringify([site.brand.name, site.brand.logoUrl, site.brand.faviconUrl, site.brand.colors, site.brand.fontFamily, site.pwa])
  let hash = 5381
  for (let i = 0; i < input.length; i++) hash = ((hash << 5) + hash + input.charCodeAt(i)) >>> 0
  return hash.toString(36)
}
