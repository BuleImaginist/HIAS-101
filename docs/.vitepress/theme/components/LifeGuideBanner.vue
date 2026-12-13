<script setup lang="ts">
import { computed } from 'vue'
import { useData, useRoute, withBase } from 'vitepress'
import { data as allGuides } from '../../data/life.data'
import { buildRepoFileEditUrl } from '../../data/submit-adapters'

import { verificationLabel } from '../../data/guide-verification'

const route = useRoute()
const { frontmatter } = useData()

const matchedGuide = computed(() => {
  const current = decodeURIComponent(route.path).replace(/\.html$/, '')
  return (
    allGuides.find((item) => {
      const target = decodeURIComponent(withBase(item.url)).replace(/\.html$/, '')
      return (
        current === target ||
        current.endsWith(decodeURIComponent(item.url).replace(/\.html$/, ''))
      )
    }) || null
  )
})

const title = computed(
  () => matchedGuide.value?.title || String(frontmatter.value.title || ''),
)
const logistics = computed(
  () =>
    matchedGuide.value?.logistics ||
    String(frontmatter.value.logistics || '').trim(),
)
const lastVerified = computed(
  () =>
    matchedGuide.value?.lastVerified ||
    String(frontmatter.value.lastVerified || '').trim(),
)

const oneLineEditUrl = computed(() =>
  matchedGuide.value
    ? buildRepoFileEditUrl(matchedGuide.value.repoPath)
    : withBase('/life-submit?mode=update'),
)

const guidedUpdateUrl = computed(() =>
  withBase(
    `/life-submit?mode=update&guide=${encodeURIComponent(title.value)}`,
  ),
)
</script>

<template>
  <div class="life-banner">
    <div class="banner-nav">
      <a :href="withBase('/life/')" class="back-link">← 办事指南</a>

      <div class="banner-actions">
        <a
          :href="guidedUpdateUrl"
          class="hias-btn hias-btn-primary action-sm"
        >
          补充 / 纠错
        </a>
        <a
          :href="oneLineEditUrl"
          target="_blank"
          rel="noopener"
          class="hias-btn hias-btn-secondary action-sm"
        >
          提 PR
        </a>
      </div>
    </div>

    <div class="fact-card">
      <p v-if="logistics" class="fact-text">{{ logistics }}</p>
      <span class="fact-date">{{ verificationLabel(lastVerified, matchedGuide?.reviewNote || '') }}</span>
    </div>
  </div>
</template>

<style scoped>
.life-banner {
  margin-bottom: 24px;
}

.banner-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.back-link {
  font-size: 14.5px;
  font-weight: 500;
  color: var(--hias-text-2);
  text-decoration: none;
}

.back-link:hover {
  color: var(--vp-c-brand-1);
}

.banner-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.action-sm {
  padding: 8px 14px;
  font-size: 13.5px;
}

.fact-card {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-md);
  padding: 14px 18px;
}

.fact-text {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--hias-text-1);
}

.fact-date {
  font-size: 12.5px;
  color: var(--hias-text-3);
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
