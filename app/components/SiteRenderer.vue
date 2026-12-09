<script setup lang="ts">
import { templateComponents } from '~~/templates/components'
import InstallPrompt from '~~/templates/_shared/InstallPrompt.vue'

const props = defineProps<{
  site: SitePayload
  pageKey: PageKey
}>()

const isPreview = useRoute().path === '/_preview'

// Loaded on demand, one component per template id (see templates/components.ts)
const TemplateComponent = computed(() => defineAsyncComponent(templateComponents[props.site.templateId]!))
</script>

<template>
  <component :is="TemplateComponent" :site="site" :page-key="pageKey" />
  <!-- Every template gets the optional install prompt; the editor preview does not (it is not the site) -->
  <InstallPrompt v-if="!isPreview" :site="site" />
</template>
