// Renders the home page of every template with its sample content to public/templates/<id>.png: the static thumbnails the
// template picker shows. Needs a production server (the dev server injects styles with scripts, which previews do not run):
// `bun run build`, then `node .output/server/index.mjs` with PORT and NUXT_APP_SECRET set, and Chrome or Edge installed.
//
//   THUMBNAIL_BASE_URL=http://localhost:3000 bun run thumbnails
//
//   bun run thumbnails                   every template
//   bun run thumbnails <template id>     one template
import { mkdir, writeFile } from 'node:fs/promises'
import { FetchError, ofetch } from 'ofetch'
import { chromium } from 'playwright-core'

import { BRAND_LOGO_URL } from '../shared/utils/brand'

const BASE_URL = process.env.THUMBNAIL_BASE_URL ?? 'http://localhost:3000'
const OUTPUT_DIR = new URL('../public/templates/', import.meta.url)
const SIZE = { width: 1440, height: 900 }

const icon = (name: string, color: string) => `https://api.iconify.design/lucide/${name}.svg?color=${encodeURIComponent(color)}`

// A neutral brand per template, in the colors the template is designed for
const brands: Record<string, unknown> = {
  'portfolio-model-contact-sheet': {
    name: 'Sample Model',
    logoUrl: icon('aperture', '#FF3B1F'),
    faviconUrl: icon('aperture', '#FF3B1F'),
    fontFamily: 'Geist',
    colors: { primary: '#FF3B1F', secondary: '#EEEAE0', accent: '#E8A33D', background: '#0E0E0C', text: '#F2EFE6' },
  },
  'portfolio-psychiatrist-editorial': {
    name: 'Sample Clinic',
    logoUrl: icon('heart-pulse', '#2E7C7B'),
    faviconUrl: icon('heart-pulse', '#2E7C7B'),
    fontFamily: 'Outfit',
    colors: { primary: '#E7B66B', secondary: '#10303A', accent: '#2E7C7B', background: '#F4F7F6', text: '#14262B' },
  },
  'portfolio-photographer-microverse': {
    name: 'Sample Studio',
    logoUrl: BRAND_LOGO_URL,
    faviconUrl: icon('aperture', '#FB3737'),
    fontFamily: 'Oxanium',
    colors: { primary: '#CD2D2D', secondary: '#1A0B0B', accent: '#FB3737', background: '#090303', text: '#FFFFFF' },
  },
  'portfolio-developer-signal': {
    name: 'Sample Dev',
    logoUrl: icon('terminal', '#5BBBFF'),
    faviconUrl: icon('terminal', '#5BBBFF'),
    fontFamily: 'Exo 2',
    colors: { primary: '#0593FA', secondary: '#262626', accent: '#5BBBFF', background: '#171717', text: '#F8FAFC' },
  },
}

const only = process.argv[2]
const ids = Object.keys(brands).filter((id) => !only || id === only)
if (!ids.length) throw new Error(`Unknown template "${only}". Known: ${Object.keys(brands).join(', ')}`)

await mkdir(OUTPUT_DIR, { recursive: true })
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome' })

try {
  for (const templateId of ids) {
    const { html } = await ofetch<{ html: string }>('/api/site/template/preview', {
      baseURL: BASE_URL,
      method: 'POST',
      body: { templateId, brand: brands[templateId] },
    }).catch((error: unknown) => {
      throw new Error(`${templateId}: preview answered ${error instanceof FetchError ? error.status : error}`)
    })

    const page = await browser.newPage({ viewport: SIZE })
    await page.setContent(html, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await writeFile(new URL(`${templateId}.png`, OUTPUT_DIR), await page.screenshot({ type: 'png' }))
    await page.close()
    console.info(`[thumbnail] ${templateId}`)
  }
} finally {
  await browser.close()
}
