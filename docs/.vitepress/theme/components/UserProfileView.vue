<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import {
  getAllReviewsByUser,
  loadReviewLeaderboard,
  type ReviewLeaderboardEntry,
} from '../../data/review-leaderboard-store'
import { SITE_CONFIG } from '../../data/site-config'
import FormattedRichText from './FormattedRichText.vue'
import type { PublishedReview } from '../../data/schema'

const targetNickname = ref('')
const userReviews = ref<PublishedReview[]>([])
const allContributors = ref<ReviewLeaderboardEntry[]>([])
const isLoaded = ref(false)

const positiveSet = new Set<string>(SITE_CONFIG.positiveTags)
const cautionSet = new Set<string>(SITE_CONFIG.cautionTags)

function tagTone(tag: string): string {
  if (cautionSet.has(tag)) return 'is-caution'
  if (positiveSet.has(tag)) return 'is-positive'
  return ''
}

function avatarChar(name: string): string {
  const clean = name.trim()
  return clean ? clean.slice(0, 1).toUpperCase() : '匿'
}

const coveredColleges = computed(
  () => new Set(userReviews.value.map((r) => r.collegeShort || r.college)).size,
)

const avgOverall = computed(() => {
  const scored = userReviews.value.filter((r) => r.scores !== null)
  if (scored.length === 0) return null
  const sum = scored.reduce((s, r) => s + (r.scores?.overall || 0), 0)
  return (sum / scored.length).toFixed(1)
})

function selectContributor(name: string) {
  targetNickname.value = name
  userReviews.value = getAllReviewsByUser(name)
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href)
    url.searchParams.set('name', name)
    window.history.pushState({ name }, '', url.toString())
  }
}

function syncFromUrl() {
  if (typeof window === 'undefined') return
  const params = new URLSearchParams(window.location.search)
  const qName = (params.get('name') || '').trim()
  targetNickname.value = qName
  userReviews.value = qName ? getAllReviewsByUser(qName) : []
}

onMounted(async () => {
  const lb = await loadReviewLeaderboard()
  allContributors.value = lb.entries
  syncFromUrl()
  isLoaded.value = true

  if (typeof window !== 'undefined') {
    window.addEventListener('hias-route-changed', syncFromUrl)
    window.addEventListener('popstate', syncFromUrl)
    window.addEventListener('hias-local-preview-changed', syncFromUrl)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('hias-route-changed', syncFromUrl)
    window.removeEventListener('popstate', syncFromUrl)
    window.removeEventListener('hias-local-preview-changed', syncFromUrl)
  }
})
</script>

<template>
  <div class="user-shell">
    <div class="user-container">
      <div class="top-nav-row">
        <a :href="withBase('/leaderboard?tab=users')" class="back-link">← 排行榜</a>
        <a :href="withBase('/courses/')" class="back-link">选课经验</a>
      </div>

      <!-- 场景 A：指定用户主页 -->
      <template v-if="targetNickname">
        <header class="profile-card">
          <div class="profile-avatar">{{ avatarChar(targetNickname) }}</div>
          <div class="profile-main">
            <h1 class="profile-name">{{ targetNickname }}</h1>
            <div class="profile-stats">
              <span class="stat-pill is-brand">
                共 <strong>{{ userReviews.length }}</strong> 篇课程评价
              </span>
              <span v-if="coveredColleges > 0" class="stat-pill">
                覆盖 <strong>{{ coveredColleges }}</strong> 个开课单位
              </span>
              <span v-if="avgOverall" class="stat-pill is-star">
                平均综合评分 ★ {{ avgOverall }}
              </span>
            </div>
          </div>
          <a :href="withBase('/review')" class="hias-btn hias-btn-primary">
            写修读体验
          </a>
        </header>

        <section v-if="isLoaded && userReviews.length > 0" class="reviews-list">
          <article
            v-for="rev in userReviews"
            :key="rev.id"
            class="review-item-card"
          >
            <div class="rev-top">
              <div class="rev-course-info">
                <a :href="withBase(rev.courseUrl)" class="rev-course-title">
                  {{ rev.courseTitle }}
                </a>
                <span class="badge-college">{{ rev.collegeShort || rev.college }}</span>
                <span v-if="rev.term" class="badge-muted">{{ rev.term }}</span>
                <span v-if="rev.teacher" class="badge-muted">{{ rev.teacher }}</span>
                <span v-if="rev.isLocalPreview" class="badge-preview">
                  本机预览 · 尚未正式投稿
                </span>
              </div>

              <div v-if="rev.scores" class="rev-score-pill">
                <span class="star">★</span>
                <strong>{{ rev.scores.overall.toFixed(1) }}</strong>
              </div>
            </div>

            <div v-if="rev.scores || rev.gradeBand" class="rev-sub-scores">
              <span v-if="rev.scores">
                给分 {{ rev.scores.grading }} · 轻松 {{ rev.scores.workload }} · 收获 {{ rev.scores.gain }}
              </span>
              <span v-if="rev.gradeBand" class="grade-pill">
                成绩区间：{{ rev.gradeBand }}
              </span>
            </div>

            <div v-if="rev.tags.length > 0" class="rev-tags">
              <span
                v-for="t in rev.tags"
                :key="t"
                class="rev-tag"
                :class="tagTone(t)"
              >
                #{{ t }}
              </span>
            </div>

            <div class="rev-body">
              <div v-if="rev.takeaways" class="rev-field">
                <span class="field-k">收获与避雷：</span>
                <div class="field-v">
                  <FormattedRichText :text="rev.takeaways" :heading-base-level="4" :emoji-size="20" />
                </div>
              </div>
              <div v-if="rev.attendance" class="rev-field">
                <span class="field-k">考勤与平时：</span>
                <div class="field-v">
                  <FormattedRichText :text="rev.attendance" :heading-base-level="4" :emoji-size="18" />
                </div>
              </div>
              <div v-if="rev.grading" class="rev-field">
                <span class="field-k">考核与给分：</span>
                <div class="field-v">
                  <FormattedRichText :text="rev.grading" :heading-base-level="4" :emoji-size="18" />
                </div>
              </div>
              <div v-if="rev.recommendedFor" class="rev-field">
                <span class="field-k">推荐人群：</span>
                <span class="field-v">{{ rev.recommendedFor }}</span>
              </div>
            </div>

            <div class="rev-foot">
              <a :href="withBase(rev.courseUrl)" class="go-course-link">
                前往《{{ rev.courseTitle }}》课程页查看详情与评论 →
              </a>
            </div>
          </article>
        </section>

        <section v-else-if="isLoaded" class="empty-card">
          <h2>暂未找到「{{ targetNickname }}」的公开评价</h2>
          <p>
            可能该昵称尚未有已合入仓库的署名评价，或相关投稿仍在审核合入中。
          </p>
          <a :href="withBase('/leaderboard?tab=users')" class="hias-btn hias-btn-secondary">
            返回用户排行榜
          </a>
        </section>
      </template>

      <!-- 场景 B：未指定昵称时展示所有上榜贡献者目录 -->
      <section v-else class="directory-card">
        <h1>社区评价贡献者</h1>
        <p class="dir-sub">
          点击任意自愿署名的同学，即可查看 TA 在全站分享过的所有课程修读体验。
        </p>

        <div v-if="allContributors.length > 0" class="contrib-grid">
          <button
            v-for="u in allContributors"
            :key="u.nickname"
            type="button"
            class="contrib-pill"
            @click="selectContributor(u.nickname)"
          >
            <span class="mini-avatar">{{ avatarChar(u.nickname) }}</span>
            <span class="contrib-name">{{ u.nickname }}</span>
            <span class="contrib-cnt">{{ u.count }} 篇</span>
          </button>
        </div>

        <div v-else class="empty-inline">
          当前暂无已署名的公开贡献者，欢迎从课程页点「写修读体验」分享你的第一篇经验！
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.user-shell {
  background: var(--hias-bg-canvas);
  min-height: calc(100vh - var(--vp-nav-height));
  padding: 36px 20px 80px;
}

.user-container {
  max-width: 880px;
  margin: 0 auto;
}

.top-nav-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}

.back-link {
  font-size: 15px;
  font-weight: 500;
  color: var(--hias-text-2);
  text-decoration: none;
}

.back-link:hover {
  color: var(--vp-c-brand-1);
}

.profile-card {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-lg);
  padding: 24px 26px;
  margin-bottom: 24px;
  box-shadow: var(--hias-shadow-sm);
}

.profile-avatar {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
  font-size: 24px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.profile-main {
  flex: 1;
  min-width: 220px;
}

.profile-name {
  margin: 0 0 10px;
  font-size: 28px;
  font-weight: 700;
  color: var(--hias-text-1);
  letter-spacing: -0.025em;
}

.profile-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.stat-pill {
  font-size: 13.5px;
  padding: 4px 12px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
}

.stat-pill.is-brand {
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
}

.stat-pill.is-star {
  background: var(--hias-star-bg);
  color: var(--hias-star);
  font-weight: 600;
}

.reviews-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.review-item-card {
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-lg);
  padding: 22px 24px;
  box-shadow: var(--hias-shadow-xs);
}

.rev-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.rev-course-info {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.rev-course-title {
  font-size: 20px;
  font-weight: 700;
  color: var(--hias-text-1);
  text-decoration: none;
}

.rev-course-title:hover {
  color: var(--vp-c-brand-1);
}

.badge-college {
  font-size: 12.5px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
}

.badge-muted {
  font-size: 12.5px;
  padding: 3px 10px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
}

.badge-preview {
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-star-bg);
  color: var(--hias-star);
}

.rev-score-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 12px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-star-bg);
  color: var(--hias-star);
  font-size: 15px;
  flex-shrink: 0;
}

.rev-sub-scores {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 13.5px;
  color: var(--hias-text-2);
  margin-bottom: 10px;
}

.grade-pill {
  padding: 2px 10px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-bg-surface);
  font-weight: 600;
}

.rev-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 14px;
}

.rev-tag {
  font-size: 13px;
  padding: 3px 10px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
}

.rev-tag.is-positive {
  background: var(--hias-emerald-bg);
  color: var(--hias-emerald);
}

.rev-tag.is-caution {
  background: var(--hias-rose-bg);
  color: var(--hias-rose);
}

.rev-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 15px;
  line-height: 1.7;
  color: var(--hias-text-1);
}

.field-k {
  font-weight: 600;
  color: var(--hias-text-2);
}

.field-v {
  white-space: pre-wrap;
  word-break: break-word;
}

.rev-foot {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--hias-border);
}

.go-course-link {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
  text-decoration: none;
}

.go-course-link:hover {
  text-decoration: underline;
}

.empty-card,
.directory-card {
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-lg);
  padding: 36px 28px;
  text-align: center;
}

.directory-card {
  text-align: left;
}

.directory-card h1 {
  margin: 0 0 8px;
  font-size: 28px;
  font-weight: 700;
  color: var(--hias-text-1);
}

.dir-sub {
  margin: 0 0 20px;
  font-size: 15.5px;
  color: var(--hias-text-2);
}

.contrib-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.contrib-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-surface);
  color: var(--hias-text-1);
  font-size: 14.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.14s ease;
}

.contrib-pill:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  background: var(--hias-accent-soft);
}

.mini-avatar {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
  font-size: 12.5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.contrib-cnt {
  font-size: 12.5px;
  color: var(--hias-text-3);
  font-weight: 500;
}

.empty-inline {
  font-size: 15px;
  color: var(--hias-text-2);
  padding: 20px 0;
}
</style>
