import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import vue from '@vitejs/plugin-vue'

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
      link: [{ key: 'favicon', rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' }],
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
  pwa: {
    srcDir: '../public/services',
    filename: 'sw-main.ts',
    strategies: 'injectManifest',
    injectRegister: 'auto',
    registerType: 'autoUpdate',
    includeManifestIcons: false,
    manifest: {
      name: 'MWap',
      short_name: 'MWap',
      description: 'Nuxt + Typescript + Tailwind + Tauri Template',
      theme_color: '#FFFFFF',
      background_color: '#FFFFFF',
      display: 'fullscreen',
      icons: [
        {
          src: '/pwa/icon-48.png',
          sizes: '48x48',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa/icon-72.png',
          sizes: '72x72',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa/icon-96.png',
          sizes: '96x96',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa/icon-128.png',
          sizes: '128x128',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa/icon-192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa/icon-384.png',
          sizes: '384x384',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa/icon-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa/icon-maskable-48.png',
          sizes: '48x48',
          type: 'image/png',
          purpose: 'maskable',
        },
        {
          src: '/pwa/icon-maskable-72.png',
          sizes: '72x72',
          type: 'image/png',
          purpose: 'maskable',
        },
        {
          src: '/pwa/icon-maskable-96.png',
          sizes: '96x96',
          type: 'image/png',
          purpose: 'maskable',
        },
        {
          src: '/pwa/icon-maskable-128.png',
          sizes: '128x128',
          type: 'image/png',
          purpose: 'maskable',
        },
        {
          src: '/pwa/icon-maskable-192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'maskable',
        },
        {
          src: '/pwa/icon-maskable-384.png',
          sizes: '384x384',
          type: 'image/png',
          purpose: 'maskable',
        },
        {
          src: '/pwa/icon-maskable-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
      screenshots: [
        {
          src: '/pwa/screenshot-desktop-1.webp',
          sizes: '1024x576',
          type: 'image/webp',
          form_factor: 'wide',
          label: 'Screenshot 1',
        },
        {
          src: '/pwa/screenshot-desktop-2.webp',
          sizes: '1024x576',
          type: 'image/webp',
          form_factor: 'wide',
          label: 'Screenshot 2',
        },
        {
          src: '/pwa/screenshot-desktop-3.webp',
          sizes: '1024x576',
          type: 'image/webp',
          form_factor: 'wide',
          label: 'Screenshot 3',
        },
        {
          src: '/pwa/screenshot-mobile-1.webp',
          sizes: '576x1024',
          type: 'image/webp',
          form_factor: 'narrow',
          label: 'Screenshot 1',
        },
        {
          src: '/pwa/screenshot-mobile-2.webp',
          sizes: '576x1024',
          type: 'image/webp',
          form_factor: 'narrow',
          label: 'Screenshot 2',
        },
        {
          src: '/pwa/screenshot-mobile-3.webp',
          sizes: '576x1024',
          type: 'image/webp',
          form_factor: 'narrow',
          label: 'Screenshot 3',
        },
      ],
    },
    injectManifest: {
      globPatterns: ['**/*.{js,json,css,html,txt,svg,png,ico,webp,woff,woff2,ttf,eot,otf,wasm}'],
      globIgnores: ['manifest**.webmanifest'],
      maximumFileSizeToCacheInBytes: 5242880,
    },
    devOptions: {
      type: 'module',
      enabled: false,
      suppressWarnings: false,
    },
  },
  ...nativeConfig,
})
