import { pwaBase, pwaSettings, shortNameOf } from '~~/shared/utils/pwa'

/**
 * A site as an installable app: head tags, service worker registration and the install state the install prompt of the templates reads.
 * Everything is per site: the manifest, icons and worker are served from the site's own path (see server/utils/pwa-routes.ts).
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// Browser state, set only on the client (the server never touches it); shared by the registration and the prompt
const deferred = shallowRef<BeforeInstallPromptEvent | null>(null)
const installed = ref(false)
let listening = false
// Scope already handled in this tab: moving between pages of a site must not register again
let handled = ''

/** Linked from the `<head>` of every page of the site: manifest, icons, colors and the iOS "web app" tags */
export function useSitePwaHead(site: MaybeRefOrGetter<SitePayload>, customDomain: boolean) {
  useHead(() => {
    const value = toValue(site)
    const settings = pwaSettings(value)
    if (!settings.enabled) return {}

    const base = pwaBase(value.slug, customDomain)
    return {
      link: [
        { rel: 'manifest', href: `${base}manifest.webmanifest` },
        // Stable, same-origin icons drawn from the logo (or a monogram): they replace the favicon URL of the brand
        { key: 'favicon', rel: 'icon', type: 'image/png', sizes: '32x32', href: `${base}_pwa/favicon-32.png` },
        { rel: 'apple-touch-icon', sizes: '180x180', href: `${base}_pwa/apple-touch-icon.png` },
      ],
      meta: [
        ...(settings.themeColor ? [{ name: 'theme-color', content: settings.themeColor }] : []),
        { name: 'application-name', content: shortNameOf(value) },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-title', content: shortNameOf(value) },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
      ],
    }
  })
}

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

/**
 * Client only: registers the worker of the site at its own scope (or removes it when the site turned its PWA off) and listens
 * for the browser's install offer. A new worker takes over by itself (it skips waiting), and pages are network-first, so nobody stays on an old version.
 */
export function useSitePwaRegistration(site: MaybeRefOrGetter<SitePayload>, customDomain: boolean) {
  if (import.meta.server) return

  onNuxtReady(async () => {
    const value = toValue(site)
    const settings = pwaSettings(value)
    const base = pwaBase(value.slug, customDomain)

    if (handled === `${base}:${settings.enabled}`) return
    handled = `${base}:${settings.enabled}`

    installed.value = isStandalone()
    if (!listening) {
      listening = true
      window.addEventListener('beforeinstallprompt', (event) => {
        // Not the browser's own mini-infobar: the site's prompt decides when to ask
        event.preventDefault()
        deferred.value = event as BeforeInstallPromptEvent
      })
      window.addEventListener('appinstalled', () => {
        installed.value = true
        deferred.value = null
      })
    }

    if (!('serviceWorker' in navigator) || import.meta.dev) return
    try {
      if (!settings.enabled) {
        await (await navigator.serviceWorker.getRegistration(base))?.unregister()
        return
      }
      const registration = await navigator.serviceWorker.register(`${base}sw.js`, { scope: base, updateViaCache: 'none' })
      // Look for a new version when the visitor comes back to the tab
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void registration.update().catch(() => {}))
    } catch (error) {
      console.warn('[pwa] service worker not registered', error)
    }
  })
}

const dismissKey = (slug: string) => `mwap-pwa-dismissed:${slug}`
const DISMISS_DAYS = 30

/** What the install prompt shows. Everything is false until the page is mounted, so the server HTML and the first client render match */
export function useSiteInstall(slug: MaybeRefOrGetter<string>) {
  const ready = ref(false)
  const dismissed = ref(false)
  const isIos = ref(false)

  onMounted(() => {
    ready.value = true
    const at = Number(localStorage.getItem(dismissKey(toValue(slug))) ?? 0)
    dismissed.value = Date.now() - at < DISMISS_DAYS * 86_400_000
    isIos.value = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  })

  const canInstall = computed(() => ready.value && !installed.value && !dismissed.value && !!deferred.value)
  // iOS has no install event: Safari's share sheet is the only way, so the prompt explains it (Safari only: other iOS browsers add to the home screen too since iOS 16.4, but the hint is the same)
  const showIosHint = computed(() => ready.value && !installed.value && !dismissed.value && isIos.value && !deferred.value)

  async function install() {
    const event = deferred.value
    if (!event) return
    deferred.value = null
    await event.prompt()
    const { outcome } = await event.userChoice
    // gtag only exists on a site with an analytics id
    if (outcome === 'accepted') (window as { gtag?: (...args: unknown[]) => void }).gtag?.('event', 'install')
    else dismiss()
  }

  function dismiss() {
    localStorage.setItem(dismissKey(toValue(slug)), String(Date.now()))
    dismissed.value = true
  }

  return { canInstall, showIosHint, install, dismiss }
}
