<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { SITE_CONFIG } from '../../data/site-config'
import {
  loadCourseLeaderboard,
  loadReviewLeaderboard,
  type CourseLeaderboardEntry,
  type CourseRankDimension,
  type ReviewLeaderboardData,
} from '../../data/review-leaderboard-store'

type BoardTab = 'courses' | 'users'

const activeTab = ref<BoardTab>('courses')
const rankDim = ref<CourseRankDimension>('reviews')
const collegeFilter = ref('全部')
const bayesianPriorMean = ref(3.8)

const isLoadingUsers = ref(true)
const userBoard = ref<ReviewLeaderboardData>({
  entries: [],
  totalOptInReviews: 0,
  totalContributors: 0,
})

const courseEntries = ref<CourseLeaderboardEntry[]>([])

const courseDims: Array<{ key: CourseRankDimension; label: string }> = [
  { key: 'reviews', label: '已收录经验' },
  { key: 'overall', label: '综合口碑榜' },
  { key: 'grading', label: '给分友好榜' },
  { key: 'workload', label: '摸鱼轻松榜' },
  { key: 'gain', label: '干货收获榜' },
]

const TOP_USERS_LIMIT = 10

const topUserEntries = computed(() =>
  userBoard.value.entries.slice(0, TOP_USERS_LIMIT),
)

const maxUserCount = computed(() =>
  topUserEntries.value.length > 0 ? topUserEntries.value[0].count : 1,
)

const maxCourseMetric = computed(() => {
  if (courseEntries.value.length === 0) return 5
  if (rankDim.value === 'reviews') {
    return Math.max(1, courseEntries.value[0].metricValue)
  }
  return 5
})

function refreshCourseBoard() {
  const { ranked, bayesianPriorMean: prior } = loadCourseLeaderboard(
    rankDim.value,
    collegeFilter.value,
  )
  courseEntries.value = ranked.slice(0, 30)
  bayesianPriorMean.value = prior
}

function selectCourseDim(dim: CourseRankDimension) {
  rankDim.value = dim
  refreshCourseBoard()
}

function avatarChar(name: string): string {
  const clean = name.trim()
  return clean ? clean.slice(0, 1).toUpperCase() : '匿'
}

function rankClass(rank: number): string {
  if (rank === 1) return 'is-gold'
  if (rank === 2) return 'is-silver'
  if (rank === 3) return 'is-bronze'
  return ''
}

function syncTabFromUrl() {
  if (typeof window === 'undefined') return
  const tab = new URLSearchParams(window.location.search).get('tab')
  activeTab.value = tab === 'users' ? 'users' : 'courses'
}

async function refreshAll() {
  syncTabFromUrl()
  refreshCourseBoard()
  userBoard.value = await loadReviewLeaderboard()
  isLoadingUsers.value = false
}

onMounted(() => {
  refreshAll()
  if (typeof window !== 'undefined') {
    window.addEventListener('hias-route-changed', syncTabFromUrl)
    window.addEventListener('popstate', syncTabFromUrl)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('hias-route-changed', syncTabFromUrl)
    window.removeEventListener('popstate', syncTabFromUrl)
  }
})
</script>

<template>
  <main class="lb-shell">
    <div class="lb-container">
      <header class="lb-header">
        <div class="lb-title-row">
          <div>
            <h1>排行榜</h1>
            <p class="lb-sub">课程口碑与同学贡献</p>
          </div>
          <a :href="withBase('/review')" class="hias-btn hias-btn-primary">
            写评价
          </a>
        </div>

        <!-- 双榜主切换 -->
        <div class="main-switch" role="group" aria-label="排行榜类型切换">
          <button
            type="button"
            class="main-tab"
            :class="{ 'is-active': activeTab === 'courses' }"
            :aria-pressed="activeTab === 'courses'"
            @click="activeTab = 'courses'"
          >
            课程排行榜
          </button>
          <button
            type="button"
            class="main-tab"
            :class="{ 'is-active': activeTab === 'users' }"
            :aria-pressed="activeTab === 'users'"
            @click="activeTab = 'users'"
          >
            用户评价数排行榜
          </button>
        </div>
      </header>

      <!-- Tab 1：课程排行榜 -->
      <section v-if="activeTab === 'courses'" class="lb-card">
        <div class="course-toolbar">
          <div class="dim-pills" role="group" aria-label="课程排行维度">
            <button
              v-for="d in courseDims"
              :key="d.key"
              type="button"
              class="dim-pill"
              :class="{ 'is-active': rankDim === d.key }"
              :aria-pressed="rankDim === d.key"
              @click="selectCourseDim(d.key)"
            >
              {{ d.label }}
            </button>
          </div>

          <select
            v-model="collegeFilter"
            class="college-select"
            aria-label="按开课单位筛选课程榜"
            @change="refreshCourseBoard"
          >
            <option value="全部">全部单位</option>
            <option
              v-for="col in SITE_CONFIG.colleges"
              :key="col.name"
              :value="col.name"
            >
              {{ col.shortName }}
            </option>
          </select>
        </div>

        <p v-if="rankDim === 'reviews'" class="algo-note">按公开评价数量展示，含纯文字评价。数量不代表课程质量。评分榜每门课至少需要 3 份完整打分。</p>
        <div v-if="courseEntries.length > 0 && rankDim !== 'reviews'" class="algo-note">
          按贝叶斯加权排序（先验 {{ bayesianPriorMean.toFixed(2) }}，m=3），右侧为原始均分。
        </div>

        <ol v-if="courseEntries.length > 0" class="lb-list">
          <li
            v-for="item in courseEntries"
            :key="item.course.url"
            class="lb-row"
          >
            <div v-if="rankDim !== 'reviews'" class="rank-badge" :class="rankClass(item.rank)">
              {{ item.rank }}
            </div>

            <div class="user-main">
              <div class="user-head">
                <a
                  :href="withBase(item.course.url)"
                  class="course-link"
                >
                  {{ item.course.title }}
                </a>
                <span class="college-tag">{{ item.course.collegeShort }}</span>
              </div>

              <div class="course-sub-meta">
                <span v-if="item.course.teachers.length > 0">
                  {{ item.course.teachers.join(' · ') }}{{ item.course.hasTeamTeachers ? ' 等' : '' }}
                </span>
                <span v-if="rankDim !== 'reviews'">{{ item.effectiveReviewCount }} 条评价，{{ item.course.scoredReviewCount }} 条打分</span>
                <span v-if="rankDim !== 'reviews'" class="bayes-pill">
                  加权分 {{ item.metricValue.toFixed(2) }}
                </span>
              </div>

              <div class="bar-track">
                <div
                  class="bar-fill"
                  :style="{
                    width: `${Math.max(10, (item.metricValue / maxCourseMetric) * 100)}%`,
                  }"
                />
              </div>
            </div>

            <div class="user-count">
              <template v-if="rankDim === 'reviews'">
                <strong>{{ item.metricValue }}</strong>
                <span>条评价</span>
              </template>
              <template v-else>
                <span class="score-star">★</span>
                <strong>{{ (item.rawScore ?? item.metricValue).toFixed(1) }}</strong>
              </template>
            </div>
          </li>
        </ol>

        <div v-else class="lb-empty">
          <p class="empty-title">26 秋课程排行榜待点亮</p>
          <p class="empty-sub">
            每门课至少收录 3 份完整打分后才参与评分排名。文字评价可在「已收录经验」查看。
          </p>
          <a :href="withBase('/review')" class="hias-btn hias-btn-primary">
            分享我的修读经验
          </a>
        </div>
      </section>

      <!-- Tab 2：用户评价数排行榜（展示前 10 位，点击用户可查看 TA 发布过的全部评价） -->
      <section v-else class="lb-card">
        <div v-if="!isLoadingUsers && topUserEntries.length > 0" class="lb-card-head">
          <span>
            展示前 <strong>{{ TOP_USERS_LIMIT }}</strong> 位贡献用户（全站共
            <strong>{{ userBoard.totalContributors }}</strong> 位上榜 · 累计
            <strong>{{ userBoard.totalOptInReviews }}</strong> 篇评价，点击用户可查看 TA 发布过的全部评价）
          </span>
        </div>

        <div v-if="isLoadingUsers" class="lb-empty">正在加载用户榜单...</div>

        <ol v-else-if="topUserEntries.length > 0" class="lb-list">
          <li
            v-for="item in topUserEntries"
            :key="item.nickname"
            class="lb-row-wrap"
          >
            <a
              :href="withBase(`/user?name=${encodeURIComponent(item.nickname)}`)"
              class="lb-row lb-user-link"
              :title="`点击查看 ${item.nickname} 的全部评价`"
            >
              <div class="rank-badge" :class="rankClass(item.rank)">
                {{ item.rank }}
              </div>

              <div class="user-avatar">{{ avatarChar(item.nickname) }}</div>

              <div class="user-main">
                <div class="user-head">
                  <span class="user-name">{{ item.nickname }}</span>
                  <span class="user-note">{{ item.lastTermOrTime }} · 查看全部评价 →</span>
                </div>
                <div class="bar-track">
                  <div
                    class="bar-fill"
                    :style="{
                      width: `${Math.max(10, (item.count / maxUserCount) * 100)}%`,
                    }"
                  />
                </div>
              </div>

              <div class="user-count">
                <strong>{{ item.count }}</strong>
                <span>篇评价</span>
              </div>
            </a>
          </li>
        </ol>

        <div v-else class="lb-empty">
          <p class="empty-title">暂无上榜用户记录</p>
          <p class="empty-sub">
            前往评课台发表课程评价，并勾选「参与评价数排行榜统计」即可登上榜单。
          </p>
          <a :href="withBase('/review')" class="hias-btn hias-btn-primary">
            去写第一篇评价
          </a>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.lb-shell {
  background: var(--hias-bg-canvas);
  min-height: calc(100vh - var(--vp-nav-height));
  padding: 44px 20px 80px;
}

.lb-container {
  max-width: 860px;
  margin: 0 auto;
}

.lb-header {
  margin-bottom: 24px;
}

.lb-title-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
}

.lb-header h1 {
  margin: 0 0 10px;
  font-size: clamp(30px, 4.2vw, 40px);
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--hias-text-1);
}

.lb-sub {
  margin: 0;
  font-size: 16px;
  line-height: 1.65;
  color: var(--hias-text-2);
}

.main-switch {
  display: inline-flex;
  margin-top: 22px;
  padding: 4px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-bg-surface);
  border: 1px solid var(--hias-border);
  gap: 4px;
}

.main-tab {
  border: none;
  background: transparent;
  color: var(--hias-text-2);
  font-size: 15.5px;
  font-weight: 600;
  padding: 10px 22px;
  border-radius: var(--hias-radius-pill);
  cursor: pointer;
  transition: all 0.16s ease;
}

.main-tab.is-active {
  background: var(--hias-bg-card);
  color: var(--vp-c-brand-1);
  box-shadow: var(--hias-shadow-xs);
}

.lb-card {
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-lg);
  box-shadow: var(--hias-shadow-sm);
  overflow: hidden;
}

.course-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 16px 20px;
  border-bottom: 1px solid var(--hias-border);
  background: var(--hias-bg-surface);
}

.dim-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.dim-pill {
  border: 1px solid var(--hias-border);
  background: var(--hias-bg-card);
  color: var(--hias-text-2);
  font-size: 14px;
  font-weight: 500;
  padding: 6px 14px;
  border-radius: var(--hias-radius-pill);
  cursor: pointer;
  transition: all 0.14s ease;
}

.dim-pill:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.dim-pill.is-active {
  background: var(--hias-accent-bg);
  border-color: var(--hias-accent-bg);
  color: var(--hias-accent-fg);
}

.college-select {
  font-size: 14px;
  padding: 7px 12px;
  border-radius: 10px;
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-card);
  color: var(--hias-text-1);
  cursor: pointer;
}

.lb-card-head {
  padding: 16px 24px;
  border-bottom: 1px solid var(--hias-border);
  background: var(--hias-bg-surface);
  font-size: 14.5px;
  color: var(--hias-text-2);
}

.algo-note {
  padding: 10px 24px;
  border-bottom: 1px solid var(--hias-border);
  background: var(--hias-bg-card);
  font-size: 12.5px;
  color: var(--hias-text-3);
  line-height: 1.5;
}

.bayes-pill {
  font-size: 12px;
  color: var(--hias-accent-ink);
  background: var(--hias-accent-soft);
  padding: 1px 7px;
  border-radius: var(--hias-radius-pill);
}

.lb-card-head strong {
  color: var(--hias-text-1);
  font-weight: 700;
}

.lb-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.lb-row-wrap {
  border-bottom: 1px solid var(--hias-border);
}

.lb-row-wrap:last-child {
  border-bottom: none;
}

.lb-user-link {
  text-decoration: none;
  border-bottom: none !important;
  cursor: pointer;
}

.lb-user-link:hover .user-name {
  color: var(--vp-c-brand-1);
}

.lb-row {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px 24px;
  border-bottom: 1px solid var(--hias-border);
  transition: background-color 0.14s ease;
}

.lb-row:last-child {
  border-bottom: none;
}

.lb-row:hover {
  background: var(--hias-bg-surface);
}

.rank-badge {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--hias-text-2);
  background: var(--hias-bg-surface);
  flex-shrink: 0;
}

.rank-badge.is-gold {
  background: #fef3c7;
  color: #b45309;
}

.rank-badge.is-silver {
  background: #e2e8f0;
  color: #334155;
}

.rank-badge.is-bronze {
  background: #ffedd5;
  color: #9a3412;
}

.dark .rank-badge.is-gold {
  background: rgba(251, 191, 36, 0.2);
  color: #fbbf24;
}

.dark .rank-badge.is-silver {
  background: rgba(148, 163, 184, 0.2);
  color: #cbd5e1;
}

.dark .rank-badge.is-bronze {
  background: rgba(251, 146, 60, 0.2);
  color: #fdba74;
}

.user-avatar {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
  font-size: 16px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.user-main {
  flex: 1;
  min-width: 0;
}

.user-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 6px;
}

.course-link {
  font-size: 17.5px;
  font-weight: 700;
  color: var(--hias-text-1);
  text-decoration: none;
  overflow-wrap: anywhere;
  white-space: normal;
}

.course-link:hover {
  color: var(--vp-c-brand-1);
}

.college-tag {
  font-size: 12.5px;
  font-weight: 600;
  padding: 2px 10px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
  flex-shrink: 0;
}

.course-sub-meta {
  display: flex;
  gap: 12px;
  font-size: 13.5px;
  color: var(--hias-text-3);
  margin-bottom: 8px;
}

.user-name {
  font-size: 17px;
  font-weight: 600;
  color: var(--hias-text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-note {
  font-size: 13.5px;
  color: var(--hias-text-3);
  flex-shrink: 0;
}

.bar-track {
  height: 6px;
  border-radius: 99px;
  background: var(--hias-bg-surface);
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  border-radius: 99px;
  background: var(--hias-bar-1);
}

.user-count {
  display: flex;
  align-items: baseline;
  gap: 4px;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.score-star {
  color: var(--hias-star);
  font-size: 18px;
}

.user-count strong {
  font-size: 22px;
  font-weight: 700;
  color: var(--hias-text-1);
}

.user-count span:not(.score-star) {
  font-size: 14px;
  color: var(--hias-text-2);
}

.lb-empty {
  text-align: center;
  padding: 56px 24px;
  font-size: 15.5px;
  color: var(--hias-text-2);
}

.empty-title {
  margin: 0 0 8px;
  font-size: 19px;
  font-weight: 700;
  color: var(--hias-text-1);
}

.empty-sub {
  margin: 0 auto 22px;
  max-width: 460px;
  font-size: 15px;
  line-height: 1.65;
}

@media (max-width: 640px) {
  .lb-row {
    padding: 16px;
    gap: 12px;
  }

  .user-note {
    font-size: 12px;
    max-width: 112px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
