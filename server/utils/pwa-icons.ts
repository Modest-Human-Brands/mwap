import sharp from 'sharp'
import { ofetch } from 'ofetch'
import { publicHttpsUrl } from '../../templates/_shared/schema'
import { BRAND_LOGO_URL } from '../../shared/utils/brand'
import { monogramOf, normalizeHex, PWA_ICONS, pwaVersion, readableOn, type PwaIconFile } from '../../shared/utils/pwa'
import type { SitePayload } from '../../shared/types/site'

/**
 * Icons of a site, drawn on demand from its logo and brand colors and kept in memory (the URL stays the same, the answer
 * carries an ETag of the brand version). Nothing is stored on disk and no URL expires.
 * A site without a usable logo gets its monogram on the primary color. The monogram is drawn as vector paths, not as text:
 * the runtime image has no fonts, and text in an SVG would render as empty boxes there.
 */

// Monoline glyphs on a 6 x 8 grid; drawn with round caps, so they read as one geometric alphabet
const GLYPHS: Record<string, string> = {
  A: 'M0 8L3 0L6 8M1.2 5.4H4.8',
  B: 'M0 0V8M0 0H3.5Q5.5 0 5.5 2Q5.5 3.8 3.5 3.9H0M3.5 3.9Q6 3.9 6 6Q6 8 3.5 8H0',
  C: 'M6 1.5Q5 0 3 0Q0 0 0 4Q0 8 3 8Q5 8 6 6.5',
  D: 'M0 0V8H2.5Q6 8 6 4Q6 0 2.5 0H0',
  E: 'M5.5 0H0V8H5.5M0 3.9H4.5',
  F: 'M5.5 0H0V8M0 3.9H4.5',
  G: 'M6 1.5Q5 0 3 0Q0 0 0 4Q0 8 3 8Q6 8 6 5V4.5H3.5',
  H: 'M0 0V8M6 0V8M0 3.9H6',
  I: 'M3 0V8M1 0H5M1 8H5',
  J: 'M5 0V5.5Q5 8 2.5 8Q0.5 8 0 6',
  K: 'M0 0V8M5.5 0L0 4.5M1.8 3.2L6 8',
  L: 'M0 0V8H5.5',
  M: 'M0 8V0L3 5L6 0V8',
  N: 'M0 8V0L6 8V0',
  O: 'M3 0Q0 0 0 4Q0 8 3 8Q6 8 6 4Q6 0 3 0Z',
  P: 'M0 8V0H3.5Q6 0 6 2.5Q6 5 3.5 5H0',
  Q: 'M3 0Q0 0 0 4Q0 8 3 8Q6 8 6 4Q6 0 3 0ZM3.5 5.5L6 8.5',
  R: 'M0 8V0H3.5Q6 0 6 2.5Q6 5 3.5 5H0M3 5L6 8',
  S: 'M5.5 1.2Q4.5 0 3 0Q0.5 0 0.5 2Q0.5 3.6 3 4Q5.5 4.4 5.5 6Q5.5 8 3 8Q1 8 0 6.8',
  T: 'M0 0H6M3 0V8',
  U: 'M0 0V5Q0 8 3 8Q6 8 6 5V0',
  V: 'M0 0L3 8L6 0',
  W: 'M0 0L1.5 8L3 3L4.5 8L6 0',
  X: 'M0 0L6 8M6 0L0 8',
  Y: 'M0 0L3 4L6 0M3 4V8',
  Z: 'M0 0H6L0 8H6',
  '0': 'M3 0Q0.5 0 0.5 4Q0.5 8 3 8Q5.5 8 5.5 4Q5.5 0 3 0Z',
  '1': 'M1 2L3 0V8M1 8H5',
  '2': 'M0.5 1.5Q1 0 3 0Q5.5 0 5.5 2.2Q5.5 3.5 3 5L0.5 8H6',
  '3': 'M0.5 0.8Q1.5 0 3 0Q5.5 0 5.5 2Q5.5 3.8 2.5 3.9Q5.8 4 5.8 6Q5.8 8 3 8Q1 8 0 7',
  '4': 'M4.5 8V0L0 5.5H6',
  '5': 'M5.5 0H1L0.6 3.6Q1.5 3 3 3Q5.8 3 5.8 5.5Q5.8 8 3 8Q1 8 0 7',
  '6': 'M5 1Q4 0 3 0Q0 0 0 4.5Q0 8 3 8Q6 8 6 5.5Q6 3.2 3 3.2Q1 3.2 0.2 4.5',
  '7': 'M0 0H6L2 8',
  '8': 'M3 4Q0.5 3.8 0.5 2Q0.5 0 3 0Q5.5 0 5.5 2Q5.5 3.8 3 4Q0 4.2 0 6Q0 8 3 8Q6 8 6 6Q6 4.2 3 4Z',
  '9': 'M1 7Q2 8 3 8Q6 8 6 3.5Q6 0 3 0Q0 0 0 2.5Q0 4.8 3 4.8Q5 4.8 5.8 3.5',
}
// A name in a script without glyphs here still gets an icon: a diamond
const FALLBACK_GLYPH = 'M3 0L6 4L3 8L0 4Z'

const GLYPH_W = 6
const GLYPH_H = 8
const GAP = 2.5
const STROKE = 1.35

export interface IconSpec {
  /** Brand name: its initials are the monogram */
  name: string
  /** Pixel size of the square icon */
  size: number
  /** Maskable: the artwork stays inside the 60% centre, so any mask shape (circle, squircle) keeps it whole */
  maskable: boolean
  /** Brand colors: the monogram sits on `primary`, a logo on `background` */
  primary: string
  background: string
  /** The logo as image bytes (PNG, JPEG, WebP, SVG ...); without it the icon is the monogram */
  logo?: Uint8Array
}

/** SVG of the monogram icon (vector paths, no fonts) */
export function monogramSvg({ name, size, maskable, primary }: Pick<IconSpec, 'name' | 'size' | 'maskable' | 'primary'>): string {
  const letters = [...monogramOf(name)]
  const glyphs = letters.map((letter) => GLYPHS[letter] ?? FALLBACK_GLYPH)
  const inner = size * (maskable ? 0.5 : 0.6)
  const width = glyphs.length * GLYPH_W + (glyphs.length - 1) * GAP
  const scale = Math.min(inner / GLYPH_H, (inner * 1.1) / width)
  const x = (size - width * scale) / 2
  const y = (size - GLYPH_H * scale) / 2
  const color = readableOn(primary)
  const paths = glyphs.map((d, i) => `<path d="${d}" transform="translate(${i * (GLYPH_W + GAP)} 0)"/>`).join('')

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" fill="${normalizeHex(primary)}"/>` +
    `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(4)})" fill="none" stroke="${color}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round">${paths}</g>` +
    `</svg>`
  )
}

/** PNG of one icon */
export async function renderIcon(spec: IconSpec): Promise<Buffer> {
  const { size, maskable, background } = spec

  if (spec.logo) {
    try {
      const inner = Math.round(size * (maskable ? 0.56 : 0.72))
      // SVG logos are rasterized at a density that keeps them sharp at 512px; the pixel limit keeps a hostile image from filling memory
      const logo = await sharp(spec.logo, { density: 384, limitInputPixels: 24_000_000 })
        .resize({ width: inner, height: inner, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer()
      return await sharp({ create: { width: size, height: size, channels: 4, background: normalizeHex(background) } })
        .composite([{ input: logo, gravity: 'centre' }])
        .png()
        .toBuffer()
    } catch {
      // Not an image sharp can read: the monogram stands in
    }
  }

  return sharp(Buffer.from(monogramSvg(spec)))
    .png()
    .toBuffer()
}

const MAX_LOGO_BYTES = 4 * 1024 * 1024

// The unified brand logo, fetched once per process: a site without a logo of its own wears it instead of a monogram
let brandLogo: Promise<Uint8Array | undefined> | undefined
function defaultLogo(): Promise<Uint8Array | undefined> {
  brandLogo ??= loadLogo(BRAND_LOGO_URL).then((bytes) => {
    if (!bytes) brandLogo = undefined // not remembered: try again on the next icon
    return bytes
  })
  return brandLogo
}

/** The logo bytes, or undefined when it cannot be had: only public https hosts, no redirects (they could end on a private address), small and quick */
export async function loadLogo(url: string): Promise<Uint8Array | undefined> {
  if (!publicHttpsUrl().safeParse(url).success) return undefined
  try {
    const bytes = await ofetch<ArrayBuffer, 'arrayBuffer'>(url, { responseType: 'arrayBuffer', redirect: 'manual', timeout: 5000, retry: 1, retryDelay: 250, headers: { accept: 'image/*' } })
    return bytes.byteLength > 0 && bytes.byteLength <= MAX_LOGO_BYTES ? new Uint8Array(bytes) : undefined
  } catch {
    return undefined
  }
}

// In memory, per process: icons are small, and a restart only means they are drawn once more
const MAX_ENTRIES = 300
const cache = new Map<string, Promise<Buffer>>()

/** The icon of a site, drawn once per brand version and kept; the favicon prefers the favicon image, the others the logo */
export function siteIcon(site: Pick<SitePayload, 'slug' | 'brand' | 'pwa' | 'data'>, file: PwaIconFile): Promise<Buffer> {
  const key = `${site.slug}:${file}:${pwaVersion(site)}`
  const hit = cache.get(key)
  if (hit) {
    // Most recently used last, so the oldest entry is the one dropped
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }

  const { brand } = site
  const { size, maskable } = PWA_ICONS[file]
  const sources = file === 'favicon-32.png' ? [brand.faviconUrl, brand.logoUrl] : [brand.logoUrl, brand.faviconUrl]
  const made = (async () => {
    let logo: Uint8Array | undefined
    for (const source of sources) {
      logo = await loadLogo(source)
      if (logo) break
    }
    logo ??= await defaultLogo()
    return renderIcon({ name: brand.name, size, maskable, primary: brand.colors.primary, background: brand.colors.background, logo })
  })()
  // A failed drawing is not remembered
  made.catch(() => cache.delete(key))
  cache.set(key, made)
  if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!)
  return made
}
