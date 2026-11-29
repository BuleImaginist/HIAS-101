<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vitepress'
import { SITE_CONFIG } from '../../data/site-config'

const route = useRoute()
const walineContainer = ref<HTMLElement | null>(null)

const isWalineEnabled = computed(
  () =>
    SITE_CONFIG.comments.provider === 'waline' &&
    Boolean(SITE_CONFIG.comments.walineServerUrl.trim()),
)

let walineInstance: { destroy?: () => void } | null = null

async function mountWaline() {
  if (!isWalineEnabled.value || !walineContainer.value) return
  try {
    if (walineInstance?.destroy) {
      walineInstance.destroy()
    }
    if (!document.getElementById('hias-waline-css')) {
      const link = document.createElement('link')
      link.id = 'hias-waline-css'
      link.rel = 'stylesheet'
      link.href = 'https://unpkg.com/@waline/client@v3/dist/waline.css'
      document.head.appendChild(link)
    }
    const walineUrl = 'https://unpkg.com/@waline/client@v3/dist/waline.js'
    const mod = await import(/* @vite-ignore */ walineUrl)
    walineInstance = mod.init({
      el: walineContainer.value,
      serverURL: SITE_CONFIG.comments.walineServerUrl.trim(),
      path: decodeURIComponent(route.path),
      lang: 'zh-CN',
      dark: 'html.dark',
      reaction: true,
      meta: ['nick'],
      requiredMeta: [],
    })
  } catch {
    // 评论插件加载失败时静默降级
  }
}

onMounted(() => {
  mountWaline()
})

watch(
  () => route.path,
  () => {
    mountWaline()
  },
)
</script>

<template>
  <section v-if="isWalineEnabled" class="waline-wrap">
    <h3 class="waline-title">更多讨论</h3>
    <div ref="walineContainer" />
  </section>
</template>

<style scoped>
.waline-wrap {
  margin-top: 36px;
  padding-top: 24px;
  border-top: 1px solid var(--hias-border);
}

.waline-title {
  margin: 0 0 14px !important;
  padding: 0 !important;
  border: none !important;
  font-size: 18px;
  font-weight: 600;
}
</style>
