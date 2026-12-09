import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import vue from '@vitejs/plugin-vue'
import { BRAND_LOGO_URL } from './shared/utils/brand'

// Every template folder with an `api/` directory (a template's own, or the _shared one of its profession) is scanned like server/api:
// templates/<category>/<profession>/<Template>/api/site/[slug]/projects.get.ts is served at /api/site/:slug/projects
const templatesDir = join(import.meta.dirname, 'templates')
const templateApiDirs = (dir: string, depth = 0): string[] =>
  depth > 3
    ? []
    : readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && entry.name !== 'api' && entry.name !== 'sections')
        .flatMap((entry) => {
          const path = join(dir, entry.name)
          return [...(existsSync(join(path, 'api')) ? [path] : []), ...templateApiDirs(path, depth + 1)]
        })

const host = process.env.TAURI_DEV_HOST || 'localhost'
const port = process.env.PORT ? parseInt(process.env.PORT) : 3000

const nativeConfig =
  process.env.PLATFORM_ENV === 'native'
    ? {
        ssr: false,
        devServer: { host },
        ignore: ['**/src-tauri/**', '**/node_modules/**', '**/dist/**', '**/.git/**', '**/.nuxt/**', '**/.output/**'],
        vite: {
          clearScreen: false,
          envPrefix: ['VITE_', 'TAURI_'],
          server: {
            strictPort: true,
            port,
            host: host || false,
            hmr: host
              ? {
                  protocol: 'ws',
                  host,
                  port,
                }
              : undefined,
          },
        },
        nitro: {
          rollupConfig: {
            plugins: [vue()],
          },
          prerender: {
            routes: [],
          },
        },
      }
    : {}

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  // Video.js 10 players are custom elements: Vue leaves them alone instead of resolving them as components
  vue: {
    compilerOptions: {
      isCustomElement: (tag) => ['video-player', 'video-skin', 'live-video-player', 'live-video-skin', 'hls-video', 'background-video', 'hls-background-video'].includes(tag),
    },
  },
  // Pages cross-fade (View Transitions API) when the visitor moves between pages of a site
  experimental: { viewTransition: true },
  modules: [
    '@nuxt/eslint',
    '@nuxt/fonts',
    '@nuxt/icon',
    '@nuxt/image',
    '@nuxt/scripts',
    '@nuxt/test-utils/module',
    '@nuxtjs/color-mode',
    '@nuxtjs/mcp-toolkit',
    '@nuxtjs/seo',
    '@nuxtjs/tailwindcss',
    '@tresjs/nuxt',
    '@vite-pwa/nuxt',
    '@vueuse/nuxt',
    'v-gsap-nuxt',
  ],
  nitro: {
    scanDirs: templateApiDirs(templatesDir),
    compressPublicAssets: true,
    externals: {
      inline: ['unhead'],
    },
    rollupConfig: {
      plugins: [vue()],
    },
    storage: {
      fs: {
        driver: 'fs',
        base: './static',
      },
      /*  r2: {
         driver: 's3',
         accessKeyId: '',
         secretAccessKey: '',
         endpoint: '',
         bucket: '',
         region: '',
       }, */
    },
  },
  routeRules: {
    // Security headers of every response. frame-ancestors keeps other sites from framing a tenant page
    '/**': {
      headers: {
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'strict-transport-security': 'max-age=31536000',
        'content-security-policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
      },
    },
    '/': { ssr: true },
    // Editor previews (and the page they render) may show unreleased media, so they are never indexed
    '/_preview': { headers: { 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store' } },
    '/_ipx/**': { headers: { 'cache-control': 'public, max-age=31536000, immutable' } },
    '/templates/**': { cors: true, headers: { 'cache-control': 'public, max-age=3600' } },
    '/images/**': { headers: { 'cache-control': 'public, max-age=31536000, immutable' } },
    '/fonts/**': { cors: true, headers: { 'cache-control': 'public, max-age=31536000, immutable' } },
    // Previews are embedded in srcdoc iframes (opaque origin), which fetch crossorigin assets in CORS mode
    '/_nuxt/**': { cors: true, headers: { 'cache-control': 'public, max-age=31536000, immutable' } },
    '/api/**': { cors: true },
  },
  runtimeConfig: {
    meta: {
      version: '',
      buildTime: '',
    },
    public: {
      siteUrl: process.env.NUXT_MWAP_PUBLIC_SITE_URL || '',
      vapidKey: '',
    },
    mwap: {
      private: {
        apiKey: '',
        sitesDir: './data/sites',
        // MDrive: where site media comes from, and MWap's own read-only key there (NUXT_MWAP_PRIVATE_DRIVE_URL / _DRIVE_API_KEY)
        driveUrl: '',
        driveApiKey: '',
      },
    },
    private: {
      vapidKey: '',
      vapidSubject: '',
    },
  },
  app: {
    head: {
      htmlAttrs: {
        lang: 'en',
      },
      link: [{ key: 'favicon', rel: 'icon', type: 'image/svg+xml', href: BRAND_LOGO_URL }],
    },
  },
  icon: {
    componentName: 'NuxtIcon',
    provider: 'none',
    mode: 'svg',
    customCollections: [
      {
        prefix: 'local',
        dir: './app/assets/icons',
      },
    ],
    clientBundle: {
      scan: true,
    },
  },
  image: {},
  aiReady: {
    database: false,
  },
  colorMode: {
    preference: 'system',
    fallback: 'light',
    classSuffix: '',
  },
  mcp: {
    name: 'MWap MCP Server',
    version: '1.0.0',
  },
  site: {
    name: 'MWap',
    url: process.env.NUXT_MWAP_PUBLIC_SITE_URL,
  },
  sitemap: {
    autoLastmod: true,
    exclude: ['/', '/_preview'],
    sources: ['/api/__sitemap__/urls'],
  },
  robots: {
    disallow: ['/_nuxt/'],
  },
  // Every site is its own installable app, so there is no manifest and no service worker of MWap's own: the module only BUILDS the shared
  // worker (app/pwa/site-sw.ts -> /mwap-sw.js). server/utils/pwa-routes.ts serves it per site at /<slug>/sw.js (or /sw.js on a custom domain),
  // and app/composables/useSitePwa.ts registers it. See "Installable sites" in the README.
  pwa: {
    strategies: 'build-sw',
    filename: 'mwap-sw.js',
    manifest: false,
    injectRegister: false,
    registerType: 'autoUpdate',
    client: { registerPlugin: false, installPrompt: false },
    // Nothing is precached from the build: the worker caches what a visitor opens (a site's own pages are rendered per site)
    buildSW: { swSrc: 'app/pwa/site-sw.ts' },
    devOptions: { enabled: false },
  },
  ...nativeConfig,
})
