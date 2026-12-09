// @vitest-environment node
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { buildManifest, monogramOf, normalizeHex, PWA_ICONS, pwaBase, pwaSettings, pwaVersion, readableOn, shortNameOf } from '../../shared/utils/pwa'
import { monogramSvg, renderIcon } from '../../server/utils/pwa-icons'
import { offlinePage } from '../../server/utils/pwa-offline'
import type { SitePayload } from '../../shared/types/site'

const colors = (primary: string, background: string) => ({ primary, secondary: '#eeeae0', accent: '#e8a33d', background, text: '#f2efe6' })

const site = (slug: string, name: string, primary: string, background: string, extra: Partial<SitePayload> = {}) =>
  ({
    slug,
    brand: { name, logoUrl: 'https://cdn.example.com/logo.png', faviconUrl: 'https://cdn.example.com/favicon.png', fontFamily: 'Geist', colors: colors(primary, background) },
    data: { pages: { home: { title: `${name} | Home`, description: `The portfolio of ${name}` } } },
    ...extra,
  }) as unknown as SitePayload

const rune = site('rune', 'Rune Atelier', '#ff3b1f', '#0e0e0c')
const lumen = site('lumen', 'Lumen Studio', '#0ea5e9', '#ffffff', { pwa: { enabled: true, installPrompt: false, shortName: 'Lumen', themeColor: '#0ea5e9' } })

describe('manifest', () => {
  it('is built from the site: name, colors, description, standalone, own start_url and scope', () => {
    const manifest = buildManifest(rune, false)

    expect(manifest).toMatchObject({
      id: '/rune/',
      name: 'Rune Atelier',
      short_name: 'Rune Atelier',
      description: 'The portfolio of Rune Atelier',
      lang: 'en',
      start_url: '/rune/',
      scope: '/rune/',
      display: 'standalone',
      background_color: '#0e0e0c',
      theme_color: '#0e0e0c',
    })
  })

  it('has 192, 512 and maskable 512 icons of the site, at stable paths under its own scope', () => {
    const { icons, scope } = buildManifest(rune, false)

    expect(icons).toEqual([
      { src: '/rune/_pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/rune/_pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/rune/_pwa/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ])
    for (const icon of icons) {
      expect(icon.src.startsWith(scope)).toBe(true)
      // A stable URL: nothing signed, nothing that expires
      expect(icon.src).not.toMatch(/[?&](exp|sig|token|expires)=/i)
    }
  })

  it('is served from the root on a custom domain', () => {
    const manifest = buildManifest(rune, true)
    expect(manifest).toMatchObject({ id: '/', start_url: '/', scope: '/' })
    expect(manifest.icons[0]!.src).toBe('/_pwa/icon-192.png')
  })

  it('differs per site: scope, id, name, colors and icons', () => {
    const a = buildManifest(rune, false)
    const b = buildManifest(lumen, false)

    expect(a.scope).not.toBe(b.scope)
    expect(a.id).not.toBe(b.id)
    expect(a.name).not.toBe(b.name)
    expect(a.background_color).not.toBe(b.background_color)
    expect(a.icons.map((i) => i.src)).not.toEqual(b.icons.map((i) => i.src))
    // "/a/" never contains "/ab/": two sites cannot share an install
    expect(buildManifest(site('lum', 'Lum', '#000', '#fff'), false).scope).not.toBe(b.scope.slice(0, 4))
    expect(b.scope.startsWith(buildManifest(site('lum', 'Lum', '#000', '#fff'), false).scope)).toBe(false)
  })

  it('uses the settings of the site: short name, theme color', () => {
    expect(buildManifest(lumen, false)).toMatchObject({ short_name: 'Lumen', theme_color: '#0ea5e9', background_color: '#ffffff' })
  })

  it('cuts a long brand name for the home screen', () => {
    expect(shortNameOf(site('x', 'A very long brand name', '#000', '#fff'))).toBe('A very long ')
  })

  it('applies defaults when a site has no pwa settings', () => {
    expect(pwaSettings(rune)).toEqual({ enabled: true, installPrompt: true, shortName: undefined, themeColor: undefined })
    expect(pwaSettings(lumen).installPrompt).toBe(false)
  })
})

describe('helpers', () => {
  it('base always ends in a slash', () => {
    expect(pwaBase('rune', false)).toBe('/rune/')
    expect(pwaBase('rune', true)).toBe('/')
  })

  it('normalizes hex colors to six digits without alpha', () => {
    expect(normalizeHex('#0EA')).toBe('#00eeaa')
    expect(normalizeHex('#0ea5e9ff')).toBe('#0ea5e9')
  })

  it('picks a readable text color', () => {
    expect(readableOn('#ffffff')).toBe('#000000')
    expect(readableOn('#0e0e0c')).toBe('#ffffff')
  })

  it('makes monograms from the initials', () => {
    expect(monogramOf('Sample Model')).toBe('SM')
    expect(monogramOf('rune')).toBe('R')
    expect(monogramOf('  ')).toBe('?')
  })

  it('versions change with the brand, not with the content of the pages', () => {
    expect(pwaVersion(rune)).toBe(pwaVersion({ ...rune }))
    expect(pwaVersion(rune)).not.toBe(pwaVersion(site('rune', 'Rune Atelier', '#00ff00', '#0e0e0c')))
  })
})

describe('icons', () => {
  const png = async (spec: Parameters<typeof renderIcon>[0]) => {
    const buffer = await renderIcon(spec)
    return { buffer, meta: await sharp(buffer).metadata(), raw: await sharp(buffer).raw().toBuffer({ resolveWithObject: true }) }
  }
  const base = { name: 'Rune Atelier', primary: '#ff3b1f', background: '#0e0e0c' }
  const pixel = (image: Awaited<ReturnType<typeof png>>, x: number, y: number) => {
    const { data, info } = image.raw
    const i = (y * info.width + x) * info.channels
    return [data[i], data[i + 1], data[i + 2]]
  }

  it('draws every size as a square PNG', async () => {
    for (const { size, maskable } of Object.values(PWA_ICONS)) {
      const { meta } = await png({ ...base, size, maskable })
      expect(meta).toMatchObject({ format: 'png', width: size, height: size })
    }
  })

  it('without a logo, the monogram sits on the primary color (vector paths, no text, so no fonts needed)', async () => {
    const svg = monogramSvg({ ...base, size: 512, maskable: false })
    expect(svg).not.toContain('<text')
    expect(svg).toContain('fill="#ff3b1f"')

    const image = await png({ ...base, size: 192, maskable: false })
    expect(pixel(image, 2, 2)).toEqual([255, 59, 31])
    // Something is drawn in the middle: not just the flat background
    const centre = [pixel(image, 96, 96), pixel(image, 80, 96), pixel(image, 112, 96), pixel(image, 96, 80)]
    expect(centre.some(([r, g, b]) => r !== 255 || g !== 59 || b !== 31)).toBe(true)
  })

  it('with a logo, it sits on the background color, inside the safe zone when maskable', async () => {
    const logo = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#00ff00' } })
      .png()
      .toBuffer()
    const any = await png({ ...base, size: 512, maskable: false, logo })
    const maskable = await png({ ...base, size: 512, maskable: true, logo })

    expect(pixel(any, 2, 2)).toEqual([14, 14, 12])
    expect(pixel(any, 256, 256)).toEqual([0, 255, 0])
    // 16% from the edge: the "any" logo (72% wide) is there, the maskable one (56% wide: 22% margin) has not reached it
    expect(pixel(any, 80, 256)).toEqual([0, 255, 0])
    expect(pixel(maskable, 80, 256)).toEqual([14, 14, 12])
  })

  it('differs between two sites', async () => {
    const a = await renderIcon({ ...base, size: 192, maskable: false })
    const b = await renderIcon({ name: 'Lumen Studio', size: 192, maskable: false, primary: '#0ea5e9', background: '#ffffff' })
    expect(a.equals(b)).toBe(false)
  })

  it('falls back to the monogram when the logo is not an image', async () => {
    const image = await png({ ...base, size: 192, maskable: false, logo: new TextEncoder().encode('<html>not an image</html>') })
    expect(pixel(image, 2, 2)).toEqual([255, 59, 31])
  })

  it('draws a name in a script without glyphs as a diamond instead of nothing', () => {
    expect(monogramSvg({ ...base, name: 'शिरशेंदु', size: 192, maskable: false })).toContain('M3 0L6 4L3 8L0 4Z')
  })
})

describe('offline page', () => {
  it('wears the brand and escapes the name', () => {
    const html = offlinePage(site('x', '<script>alert(1)</script>', '#ff3b1f', '#0e0e0c'))
    expect(html).toContain('background:#0e0e0c')
    expect(html).toContain('background:#ff3b1f')
    expect(html).not.toContain('<script>alert')
    expect(html).toContain('&lt;script&gt;')
  })
})
