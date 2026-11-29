<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { data as allCourses } from '../../data/courses.data'
import { data as allGuides } from '../../data/life.data'
import { loadReviewLeaderboard } from '../../data/review-leaderboard-store'

const initialPosts =
  allCourses.reduce((sum, c) => sum + c.reviewCount, 0) + allGuides.length

const initialUsersSet = new Set<string>()
for (const c of allCourses) {
  for (const a of c.reviewAuthors) {
    if (a.trim()) initialUsersSet.add(a.trim())
  }
}
for (const g of allGuides) {
  for (const a of g.contributors) {
    if (a.trim()) initialUsersSet.add(a.trim())
  }
}

const experienceCount = ref(initialPosts)
const participantCount = ref(initialUsersSet.size)

onMounted(async () => {
  try {
    const lb = await loadReviewLeaderboard()
    const users = new Set<string>(lb.entries.map((e) => e.nickname))
    for (const g of allGuides) {
      for (const a of g.contributors) {
        if (a.trim()) users.add(a.trim())
      }
    }
    const publishedReviews = allCourses.reduce((sum, c) => sum + c.reviewCount, 0)
    let localCount = 0
    try {
      const raw = localStorage.getItem('hias-local-review-previews-v3')
      if (raw) {
        const arr = JSON.parse(raw)
        if (Array.isArray(arr)) {
          localCount = arr.filter(
            (x) => x && typeof x.takeaways === 'string' && x.takeaways.trim(),
          ).length
        }
      }
    } catch {
      // ignore
    }
    experienceCount.value = publishedReviews + localCount + allGuides.length
    participantCount.value = users.size
  } catch {
    // keep SSR counts
  }
})
</script>

<template>
  <main class="home-shell">
    <div class="home-backdrop" aria-hidden="true" />
    <div class="home-inner">
      <header class="home-hero">
        <div class="home-kicker">
          <span class="kicker-rule" aria-hidden="true" />
          <span class="kicker-full">UCAS · HANGZHOU INSTITUTE FOR ADVANCED STUDY</span>
          <span class="kicker-short">UCAS · HIAS</span>
          <span class="kicker-rule" aria-hidden="true" />
        </div>

        <h1 class="home-title">HIAS 生存手册</h1>
        <p class="home-sub">非官方学生共建</p>
      </header>

      <section class="home-core" aria-label="核心入口与社区数据">
        <nav class="home-entries" aria-label="核心板块入口">
          <a :href="withBase('/courses/')" class="entry-card is-primary">
            <div class="entry-text">
              <span class="entry-label">选课经验</span>
              <span class="entry-hint">课程信息与修读评价</span>
            </div>
            <span class="entry-arrow-wrap" aria-hidden="true">→</span>
          </a>

          <a :href="withBase('/life/')" class="entry-card is-secondary">
            <div class="entry-text">
              <span class="entry-label">办事指南</span>
              <span class="entry-hint">校园实操与自由投稿</span>
            </div>
            <span class="entry-arrow-wrap" aria-hidden="true">→</span>
          </a>
        </nav>

        <div class="home-metrics" aria-label="社区共建数据">
          <a :href="withBase('/leaderboard')" class="metric-link">
            <span class="metric-num">{{ experienceCount }}</span>
            <span class="metric-unit">篇经验贴</span>
          </a>
          <span class="metric-sep" aria-hidden="true" />
          <a :href="withBase('/leaderboard?tab=users')" class="metric-link">
            <span class="metric-num">{{ participantCount }}</span>
            <span class="metric-unit">位参与同学</span>
          </a>
        </div>
      </section>

      <figure class="home-epigraph">
        <span class="epigraph-rule" aria-hidden="true" />
        <blockquote class="epigraph-zh">
          我就是我与我的处境 若我不拯救我的处境 我便无法拯救我自己
        </blockquote>
        <p class="epigraph-orig" lang="es">
          Yo soy yo y mi circunstancia, y si no la salvo a ella no me salvo yo.
        </p>
        <figcaption class="epigraph-cite">
          —— 何塞·奥尔特加·加塞特，《堂吉诃德的沉思》（1914）
        </figcaption>
      </figure>

      <footer class="home-foot">
        <a :href="withBase('/rules')">社区公约</a>
        <span aria-hidden="true">·</span>
        <a :href="withBase('/guide/contribute')">投稿指南</a>
      </footer>
    </div>
  </main>
</template>

<style scoped>
.home-shell {
  position: relative;
  overflow-x: clip;
  min-height: calc(100vh - var(--vp-nav-height));
  min-height: calc(100svh - var(--vp-nav-height));
  background: var(--hias-bg-canvas);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(24px, 4.5vh, 52px) clamp(18px, 4vw, 40px)
    calc(clamp(32px, 6vh, 64px) + env(safe-area-inset-bottom, 0px));
}

/* 建筑感微点阵 + 双层柔和氛围光晕 */
.home-backdrop {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image:
    radial-gradient(
      820px 440px at 50% 6%,
      rgba(37, 99, 235, 0.085),
      transparent 70%
    ),
    radial-gradient(
      540px 360px at 84% 78%,
      rgba(14, 165, 233, 0.055),
      transparent 72%
    ),
    radial-gradient(rgba(15, 23, 42, 0.058) 1px, transparent 1px);
  background-size: auto, auto, 28px 28px;
  mask-image: radial-gradient(ellipse 84% 76% at 50% 42%, #000 32%, transparent 100%);
  -webkit-mask-image: radial-gradient(ellipse 84% 76% at 50% 42%, #000 32%, transparent 100%);
}

:global(.dark) .home-backdrop {
  background-image:
    radial-gradient(
      820px 440px at 50% 6%,
      rgba(96, 165, 250, 0.14),
      transparent 70%
    ),
    radial-gradient(
      540px 360px at 84% 78%,
      rgba(56, 189, 248, 0.08),
      transparent 72%
    ),
    radial-gradient(rgba(226, 232, 240, 0.075) 1px, transparent 1px);
}

.home-inner {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 780px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  animation: home-fade-up 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;
}

@keyframes home-fade-up {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.home-hero {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: clamp(26px, 4.2vh, 42px);
}

.home-kicker {
  display: inline-flex;
  align-items: center;
  gap: 14px;
  margin: 0 0 clamp(12px, 2vh, 18px);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.2em;
  color: var(--hias-text-3);
  white-space: nowrap;
}

.kicker-short {
  display: none;
}

.kicker-rule {
  width: 24px;
  height: 1px;
  background: var(--hias-border-strong);
  flex-shrink: 0;
}

.home-title {
  margin: 0;
  font-size: clamp(36px, 8.2vw, 76px);
  font-weight: 800;
  letter-spacing: -0.04em;
  line-height: 1.08;
  white-space: nowrap;
  background: linear-gradient(
    180deg,
    var(--hias-text-1) 36%,
    color-mix(in srgb, var(--hias-text-1) 66%, var(--vp-c-brand-1)) 100%
  );
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.home-sub {
  margin: clamp(10px, 1.8vh, 16px) 0 0;
  font-size: clamp(16px, 1.8vw, 20px);
  font-weight: 400;
  color: var(--hias-text-2);
  letter-spacing: 0.12em;
}

/* 核心交互区：双入口与统计条共用同一对齐轴线 */
.home-core {
  width: 100%;
  max-width: 640px;
  display: flex;
  flex-direction: column;
  gap: clamp(14px, 2.2vh, 20px);
}

.home-entries {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  width: 100%;
}

.entry-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 26px;
  border-radius: 20px;
  text-align: left;
  text-decoration: none !important;
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1),
    box-shadow 0.22s ease, border-color 0.22s ease, background-color 0.22s ease;
}

.entry-card:hover {
  transform: translateY(-3px);
}

.entry-card:active {
  transform: translateY(-1px) scale(0.99);
}

.entry-card.is-primary {
  background: linear-gradient(145deg, #1d4ed8 0%, #2563eb 52%, #1e40af 100%);
  color: #ffffff !important;
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.24),
    0 12px 30px -8px rgba(37, 99, 235, 0.42);
}

.entry-card.is-primary:hover {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.3),
    0 18px 38px -8px rgba(37, 99, 235, 0.52);
}

.entry-card.is-secondary {
  background: color-mix(in srgb, var(--hias-bg-card) 88%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: var(--hias-text-1) !important;
  border: 1px solid var(--hias-border-strong);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.65),
    0 8px 24px -10px rgba(15, 23, 42, 0.12);
}

:global(.dark) .entry-card.is-secondary {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.08),
    0 10px 28px -10px rgba(0, 0, 0, 0.45);
}

.entry-card.is-secondary:hover {
  border-color: var(--vp-c-brand-1);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.72),
    0 14px 32px -10px rgba(37, 99, 235, 0.18);
}

.entry-text {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.entry-label {
  font-size: 21px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.entry-hint {
  font-size: 13.5px;
  line-height: 1.3;
  opacity: 0.78;
}

.entry-card.is-secondary .entry-hint {
  color: var(--hias-text-3);
  opacity: 1;
}

.entry-arrow-wrap {
  width: 38px;
  height: 38px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  flex-shrink: 0;
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.2s ease;
}

.entry-card.is-primary .entry-arrow-wrap {
  background: rgba(255, 255, 255, 0.18);
  color: #ffffff;
}

.entry-card.is-secondary .entry-arrow-wrap {
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
}

.entry-card:hover .entry-arrow-wrap {
  transform: translateX(3px);
}

.entry-card.is-secondary:hover .entry-arrow-wrap {
  background: var(--hias-accent-soft);
  color: var(--vp-c-brand-1);
}

/* 对齐双卡宽度的两列数据栏 */
.home-metrics {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  width: 100%;
  padding: 16px 20px;
  border-radius: 18px;
  background: color-mix(in srgb, var(--hias-bg-card) 86%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--hias-border);
  box-shadow: 0 6px 24px -12px rgba(15, 23, 42, 0.1);
}

.metric-link {
  display: inline-flex;
  align-items: baseline;
  justify-content: center;
  gap: 8px;
  padding: 2px 8px;
  text-decoration: none !important;
  color: inherit;
  transition: opacity 0.15s ease;
}

.metric-link:hover {
  opacity: 0.72;
}

.metric-num {
  font-size: clamp(28px, 3.6vw, 36px);
  font-weight: 800;
  letter-spacing: -0.04em;
  line-height: 1;
  color: var(--hias-text-1);
  font-variant-numeric: tabular-nums;
}

.metric-unit {
  font-size: clamp(14px, 1.5vw, 16px);
  font-weight: 500;
  color: var(--hias-text-2);
  white-space: nowrap;
}

.metric-sep {
  width: 1px;
  height: 26px;
  background: var(--hias-border-strong);
}

/* 哲学名言：典雅平衡编排 */
.home-epigraph {
  margin: clamp(30px, 5vh, 48px) 0 0;
  max-width: 700px;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.epigraph-rule {
  width: 44px;
  height: 1.5px;
  background: var(--hias-border-strong);
  margin-bottom: clamp(18px, 3vh, 26px);
}

.epigraph-zh {
  margin: 0;
  font-family: 'Songti SC', 'Noto Serif SC', 'Source Han Serif SC', 'STSong', Georgia, serif;
  font-size: clamp(17.5px, 2.2vw, 23px);
  font-weight: 500;
  line-height: 1.72;
  color: var(--hias-text-1);
  letter-spacing: 0.025em;
  text-wrap: balance;
}

.epigraph-orig {
  margin: 10px 0 0;
  font-family: Georgia, 'Times New Roman', serif;
  font-style: italic;
  font-size: clamp(12.5px, 1.35vw, 15px);
  line-height: 1.55;
  color: var(--hias-text-3);
  max-width: 92%;
}

.epigraph-cite {
  margin-top: 10px;
  font-size: clamp(12.5px, 1.3vw, 14.5px);
  color: var(--hias-text-2);
  letter-spacing: 0.02em;
}

.home-foot {
  margin-top: clamp(24px, 4vh, 38px);
  display: inline-flex;
  align-items: center;
  gap: 12px;
  font-size: 14.5px;
  color: var(--hias-text-3);
}

.home-foot a {
  color: var(--hias-text-3);
  text-decoration: none;
  transition: color 0.14s ease;
}

.home-foot a:hover {
  color: var(--vp-c-brand-1);
}

/* 平板过渡断点 */
@media (max-width: 768px) {
  .home-core {
    max-width: 540px;
  }

  .entry-card {
    padding: 18px 20px;
    border-radius: 18px;
  }

  .entry-label {
    font-size: 19.5px;
  }
}

/* 手机端专属精致适配 */
@media (max-width: 600px) {
  .home-shell {
    align-items: flex-start;
    padding-top: clamp(32px, 7svh, 56px);
  }

  .kicker-full {
    display: none;
  }

  .kicker-short {
    display: inline;
  }

  .home-kicker {
    font-size: 12px;
    letter-spacing: 0.24em;
    gap: 10px;
  }

  .kicker-rule {
    width: 18px;
  }

  .home-core {
    max-width: 420px;
    gap: 12px;
  }

  .home-entries {
    grid-template-columns: 1fr;
    gap: 12px;
  }

  .entry-card {
    padding: 18px 20px;
    border-radius: 16px;
  }

  .entry-label {
    font-size: 19px;
  }

  .entry-hint {
    font-size: 13px;
  }

  .entry-arrow-wrap {
    width: 34px;
    height: 34px;
    font-size: 16px;
  }

  .home-metrics {
    padding: 14px 10px;
    border-radius: 16px;
  }

  .metric-sep {
    height: 22px;
  }

  .epigraph-orig {
    max-width: 100%;
  }

  .home-foot {
    font-size: 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .home-inner {
    animation: none;
  }
}
</style>
