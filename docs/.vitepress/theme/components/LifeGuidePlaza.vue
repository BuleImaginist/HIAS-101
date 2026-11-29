<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'
import { data as allGuides } from '../../data/life.data'

const searchQuery = ref('')

const filteredGuides = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return allGuides
  return allGuides.filter((item) => {
    const hay = [
      item.title,
      item.logistics,
      item.summary,
    ]
      .join(' ')
      .toLowerCase()
    return hay.includes(q)
  })
})

function isStaleVerified(lastVerified: string): boolean {
  const m = lastVerified.match(/(\d{4})[-/.](\d{1,2})/)
  if (!m) return false
  const verifiedDate = new Date(Number(m[1]), Number(m[2]) - 1, 1)
  const monthsDiff =
    (Date.now() - verifiedDate.getTime()) / (1000 * 60 * 60 * 24 * 30.4)
  return monthsDiff >= 12
}
</script>

<template>
  <div class="life-shell">
    <div class="life-container">
      <header class="life-head">
        <div>
          <h1 class="life-title">办事指南</h1>
          <p class="life-sub">校园实操 · 自由投稿</p>
        </div>
        <a
          :href="withBase('/life-submit?mode=new')"
          class="hias-btn hias-btn-primary life-cta"
        >
          写指南
        </a>
      </header>

      <!-- 有内容时：极简搜索 + 清爽卡片 -->
      <template v-if="allGuides.length > 0">
        <div class="life-toolbar">
          <input
            v-model="searchQuery"
            type="search"
            class="life-search"
            placeholder="搜索办事主题、地点或材料…"
            aria-label="搜索办事指南"
          />
          <span class="life-count">共 {{ filteredGuides.length }} 篇</span>
        </div>

        <div v-if="filteredGuides.length > 0" class="guide-grid">
          <article
            v-for="item in filteredGuides"
            :key="item.url"
            class="guide-card"
          >
            <div class="card-head">
              <a :href="withBase(item.url)" class="card-title-link">
                <h2 class="card-title">{{ item.title }}</h2>
              </a>
              <span
                v-if="item.lastVerified"
                class="meta-date"
                :class="{ 'is-stale': isStaleVerified(item.lastVerified) }"
              >
                {{ isStaleVerified(item.lastVerified) ? `${item.lastVerified} · 待复核` : item.lastVerified }}
              </span>
            </div>

            <p v-if="item.logistics || item.summary" class="card-logistics">
              {{ item.logistics || item.summary }}
            </p>

            <div class="card-foot">
              <a
                :href="
                  withBase(
                    `/life-submit?mode=update&guide=${encodeURIComponent(item.title)}`,
                  )
                "
                class="foot-muted"
              >
                纠错
              </a>
              <a :href="withBase(item.url)" class="foot-more">
                查看 →
              </a>
            </div>
          </article>
        </div>

        <div v-else class="empty-minimal">
          <p class="empty-title">暂无匹配结果</p>
          <button
            type="button"
            class="hias-btn hias-btn-secondary btn-sm"
            @click="searchQuery = ''"
          >
            重置搜索
          </button>
        </div>
      </template>

      <!-- 0 篇内容时：极简留白空态 -->
      <section v-else class="empty-minimal">
        <p class="empty-title">暂无投稿</p>
        <p class="empty-desc">
          欢迎自由分享校园办事流程、地点时间与避坑经验。
        </p>
        <a
          :href="withBase('/life-submit?mode=new')"
          class="hias-btn hias-btn-primary btn-sm"
        >
          投稿第一篇
        </a>
      </section>
    </div>
  </div>
</template>

<style scoped>
.life-shell {
  background: var(--hias-bg-canvas);
  min-height: calc(100vh - var(--vp-nav-height));
  padding: 44px 20px 80px;
}

.life-container {
  max-width: 920px;
  margin: 0 auto;
}

.life-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 24px;
  margin-bottom: 28px;
  border-bottom: 1px solid var(--hias-border);
}

.life-title {
  margin: 0;
  font-size: clamp(30px, 4.5vw, 38px);
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--hias-text-1);
  line-height: 1.15;
}

.life-sub {
  margin: 6px 0 0;
  font-size: 14.5px;
  color: var(--hias-text-3);
}

.life-cta {
  padding: 10px 22px;
  font-size: 14.5px;
}

.life-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
}

.life-search {
  width: min(320px, 100%);
  height: 38px;
  padding: 0 14px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-card);
  color: var(--hias-text-1);
  font-size: 14px;
}

.life-search:focus {
  outline: none;
  border-color: var(--vp-c-brand-1);
}

.life-count {
  font-size: 13px;
  color: var(--hias-text-3);
  white-space: nowrap;
}

.guide-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
}

.guide-card {
  display: flex;
  flex-direction: column;
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-lg);
  padding: 20px;
  transition: border-color 0.16s ease, transform 0.16s ease;
}

.guide-card:hover {
  border-color: var(--vp-c-brand-1);
  transform: translateY(-2px);
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.card-title-link {
  text-decoration: none;
}

.card-title {
  margin: 0;
  font-size: 17.5px;
  font-weight: 700;
  color: var(--hias-text-1);
  line-height: 1.35;
}

.card-title-link:hover .card-title {
  color: var(--vp-c-brand-1);
}

.meta-date {
  font-size: 12.5px;
  color: var(--hias-text-3);
  white-space: nowrap;
  flex-shrink: 0;
}

.meta-date.is-stale {
  color: var(--hias-star);
  font-weight: 600;
}

.card-logistics {
  margin: 0 0 16px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--hias-text-2);
  flex: 1;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card-foot {
  padding-top: 12px;
  border-top: 1px solid var(--hias-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13.5px;
}

.foot-muted {
  color: var(--hias-text-3);
  text-decoration: none;
}

.foot-muted:hover {
  color: var(--vp-c-brand-1);
}

.foot-more {
  color: var(--vp-c-brand-1);
  font-weight: 600;
  text-decoration: none;
}

.empty-minimal {
  padding: 72px 20px;
  text-align: center;
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-lg);
}

.empty-title {
  margin: 0 0 8px;
  font-size: 18px;
  font-weight: 600;
  color: var(--hias-text-1);
}

.empty-desc {
  margin: 0 auto 24px;
  max-width: 360px;
  font-size: 14.5px;
  line-height: 1.65;
  color: var(--hias-text-3);
}

.btn-sm {
  padding: 10px 22px;
  font-size: 14.5px;
}

@media (max-width: 640px) {
  .life-shell {
    padding: 28px 16px 64px;
  }
}
</style>
