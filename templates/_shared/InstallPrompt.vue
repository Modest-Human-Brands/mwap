<script setup lang="ts">
import { pwaSettings } from '~~/shared/utils/pwa'
import type { SitePayload } from '~~/shared/types/site'

/**
 * "Install this site" offer, shown by SiteRenderer on every template. Optional per site (`pwa.installPrompt: false` or `pwa.enabled: false` hides it).
 * A small floating pill in the style of the Nuxt devtools button: site icon | label | action, with a soft glow in the brand color.
 * Chromium: the browser's install offer (captured in useSitePwa), hidden once installed. iOS: how to Add to Home Screen.
 * It wears the brand variables of the site (--brand-*), so it fits any template.
 */
const props = defineProps<{ site: Pick<SitePayload, 'slug' | 'brand' | 'pwa'> }>()

const settings = computed(() => pwaSettings(props.site))
const { canInstall, showIosHint, install, dismiss } = useSiteInstall(() => props.site.slug)
const visible = computed(() => settings.value.enabled && settings.value.installPrompt && (canInstall.value || showIosHint.value))

// The template is a sibling of this prompt, not its parent, so `siteBase` is not injectable here: same source as the templates use
const customDomain = useState<{ slug: string } | null>('customDomain', () => null)
const iconSrc = computed(() => `${customDomain.value ? '' : `/${props.site.slug}`}/_pwa/icon-192.png`)
</script>

<template>
  <aside v-if="visible" class="site-install" role="region" :aria-label="`Install ${site.brand.name}`">
    <img class="site-install__icon" :src="iconSrc" alt="" width="24" height="24" />
    <span class="site-install__sep" aria-hidden="true" />
    <span class="site-install__label">
      <template v-if="canInstall">Install app</template>
      <template v-else>Share, then <em>Add to Home Screen</em></template>
    </span>
    <span class="site-install__sep" aria-hidden="true" />
    <button v-if="canInstall" type="button" class="site-install__btn" :aria-label="`Install ${site.brand.name}`" @click="install">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="8" />
        <path d="M12 7.5v7M8.8 11.8 12 15l3.2-3.2" />
      </svg>
    </button>
    <button type="button" class="site-install__btn site-install__close" aria-label="Not now" @click="dismiss">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>
    </button>
  </aside>
</template>

<style scoped>
.site-install {
  position: fixed;
  bottom: max(1rem, env(safe-area-inset-bottom));
  left: 50%;
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  max-width: calc(100vw - 2rem);
  padding: 0.5rem 0.75rem 0.5rem 1rem;
  border: 1px solid color-mix(in srgb, var(--brand-text, #000) 14%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--brand-bg, #fff) 88%, transparent);
  color: var(--brand-text, #000);
  font: 500 0.9375rem/1.25rem var(--brand-font, system-ui, sans-serif);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  /* The glow of the devtools button, in the brand color */
  box-shadow:
    0 0 28px 4px color-mix(in srgb, var(--brand-primary, #22c55e) 40%, transparent),
    0 4px 16px rgb(0 0 0 / 0.18);
  transform: translateX(-50%);
}
.site-install__icon {
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 0.375rem;
  object-fit: cover;
}
.site-install__sep {
  align-self: stretch;
  width: 2px;
  margin-block: 0.25rem;
  border-radius: 2px;
  background: color-mix(in srgb, var(--brand-text, #000) 35%, transparent);
}
.site-install__label {
  white-space: nowrap;
}
.site-install__label em {
  font-style: normal;
  opacity: 0.8;
}
.site-install__btn {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--brand-primary, currentColor);
  cursor: pointer;
}
.site-install__btn:hover {
  background: color-mix(in srgb, var(--brand-text, #000) 10%, transparent);
}
.site-install__close {
  width: 1.75rem;
  height: 1.75rem;
  color: inherit;
  opacity: 0.6;
}
.site-install__btn:focus-visible {
  outline: 2px solid var(--brand-primary, currentColor);
  outline-offset: 2px;
}
</style>
