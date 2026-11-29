<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, useRoute, withBase } from 'vitepress'
import { data as allCourses } from '../../data/courses.data'
import { SITE_CONFIG, getCollegeShortName } from '../../data/site-config'
import { getMergedCourseMetrics } from '../../data/review-leaderboard-store'
import {
  SCHEDULE_CHANGED_EVENT,
  isCoursePlanned,
  loadPlannedCourses,
  togglePlannedCourse,
  type PlannedCourseEntry,
} from '../../data/schedule-store'
import type { CourseScores } from '../../data/schema'

const route = useRoute()
const { frontmatter } = useData()

const cautionSet = new Set<string>(SITE_CONFIG.cautionTags)
const positiveSet = new Set<string>(SITE_CONFIG.positiveTags)

const matchedCourse = computed(() => {
  const current = decodeURIComponent(route.path).replace(/\.html$/, '')
  return (
    allCourses.find((item) => {
      const target = decodeURIComponent(withBase(item.url)).replace(/\.html$/, '')
      return (
        current === target ||
        current.endsWith(decodeURIComponent(item.url).replace(/\.html$/, ''))
      )
    }) || null
  )
})

const isHydrated = ref(false)
const mergedScores = ref<CourseScores | null>(null)
const mergedReviewCount = ref(0)
const mergedGradeDist = ref<Record<string, number>>({})
const mergedTags = ref<string[]>([])
const plannedList = ref<PlannedCourseEntry[]>([])

function syncMerged() {
  if (!matchedCourse.value) {
    mergedScores.value = null
    mergedReviewCount.value = 0
    mergedGradeDist.value = {}
    mergedTags.value = []
    return
  }
  const merged = getMergedCourseMetrics(matchedCourse.value)
  mergedScores.value = merged.scores
  mergedReviewCount.value = merged.reviewCount
  mergedGradeDist.value = merged.gradeDistribution
  mergedTags.value = merged.tags
}

function syncPlanned() {
  plannedList.value = loadPlannedCourses()
}

onMounted(() => {
  isHydrated.value = true
  syncMerged()
  syncPlanned()
  if (typeof window !== 'undefined') {
    window.addEventListener('hias-local-preview-changed', syncMerged)
    window.addEventListener(SCHEDULE_CHANGED_EVENT, syncPlanned)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('hias-local-preview-changed', syncMerged)
    window.removeEventListener(SCHEDULE_CHANGED_EVENT, syncPlanned)
  }
})

watch(() => route.path, syncMerged)

const courseTitle = computed(
  () => matchedCourse.value?.title || String(frontmatter.value.title || ''),
)
const college = computed(
  () => matchedCourse.value?.college || String(frontmatter.value.college || ''),
)
const collegeShort = computed(() =>
  college.value ? getCollegeShortName(college.value) : '',
)
const courseType = computed(
  () =>
    matchedCourse.value?.courseType || String(frontmatter.value.courseType || ''),
)
const level = computed(
  () => matchedCourse.value?.level || String(frontmatter.value.level || ''),
)
const credits = computed(
  () => matchedCourse.value?.credits || String(frontmatter.value.credits || ''),
)
const creditNum = computed(
  () => matchedCourse.value?.creditNum || Number(frontmatter.value.creditNum || 0),
)
const hoursNum = computed(
  () => matchedCourse.value?.hoursNum || Number(frontmatter.value.hoursNum || 0),
)
const teachMode = computed(
  () => matchedCourse.value?.teachMode || String(frontmatter.value.teachMode || ''),
)
const examMode = computed(
  () => matchedCourse.value?.examMode || String(frontmatter.value.examMode || ''),
)
const teachers = computed(() => matchedCourse.value?.teachers || [])
const hasTeamTeachers = computed(() => Boolean(matchedCourse.value?.hasTeamTeachers))
const institutes = computed(() => matchedCourse.value?.institutes || [])
const capacity = computed(() => matchedCourse.value?.capacity ?? 0)
const enrolled = computed(() => matchedCourse.value?.enrolled ?? 0)
const schedules = computed(() => matchedCourse.value?.schedules || [])

const enrollHeatPercent = computed(() => {
  if (capacity.value <= 0) return null
  return Math.round((enrolled.value / capacity.value) * 100)
})

const inMockSchedule = computed(() =>
  matchedCourse.value ? isCoursePlanned(plannedList.value, matchedCourse.value.title) : false,
)

function handleToggleSchedule() {
  if (!matchedCourse.value) return
  const res = togglePlannedCourse(matchedCourse.value)
  plannedList.value = res.list
}

const scores = computed(
  () => mergedScores.value || matchedCourse.value?.scores || null,
)
const tags = computed(() =>
  mergedTags.value.length > 0 ? mergedTags.value : matchedCourse.value?.tags || [],
)
const reviewCount = computed(() =>
  Math.max(mergedReviewCount.value, matchedCourse.value?.reviewCount ?? 0),
)

// SSR 安全回退：未挂载时直接读取构建期 gradeDistribution，消除水合后高度跳变（CLS）
const effectiveGradeDist = computed(() =>
  isHydrated.value
    ? mergedGradeDist.value
    : matchedCourse.value?.gradeDistribution || {},
)

const gradeBars = computed(() => {
  const dist = effectiveGradeDist.value
  const total = Object.values(dist).reduce((s, n) => s + n, 0)
  if (total === 0) return []
  return SITE_CONFIG.gradeBands
    .map((band) => {
      const count = dist[band.key] || 0
      return {
        key: band.key,
        label: band.label,
        count,
        percent: Math.round((count / total) * 100),
      }
    })
    .filter((b) => b.count > 0)
})

const reviewPrefillUrl = computed(() => {
  const params = new URLSearchParams()
  params.set('mode', 'append')
  if (courseTitle.value) params.set('course', courseTitle.value)
  if (college.value) params.set('college', college.value)
  return withBase(`/review?${params.toString()}`)
})

// 四维雷达图几何（放宽 viewBox 至 296×220，彻底避免右侧「给分 4.5」文字贴边越界）
const CX = 148
const CY = 110
const R_MAX = 60

function diamondPoints(ratio: number): string {
  const r = R_MAX * ratio
  return [
    `${CX},${CY - r}`,
    `${CX + r},${CY}`,
    `${CX},${CY + r}`,
    `${CX - r},${CY}`,
  ].join(' ')
}

const radarVertices = computed(() => {
  const s = scores.value || {
    overall: 3.5,
    grading: 3.5,
    workload: 3.5,
    gain: 3.5,
  }
  const top = { x: CX, y: CY - (Math.min(5, s.overall) / 5) * R_MAX }
  const right = { x: CX + (Math.min(5, s.grading) / 5) * R_MAX, y: CY }
  const bottom = { x: CX, y: CY + (Math.min(5, s.workload) / 5) * R_MAX }
  const left = { x: CX - (Math.min(5, s.gain) / 5) * R_MAX, y: CY }
  return [top, right, bottom, left]
})

const radarPolygonPoints = computed(() =>
  radarVertices.value.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
)

const RING_R = 24
const RING_C = 2 * Math.PI * RING_R

const creditDashOffset = computed(() => {
  const ratio = Math.min(1, Math.max(0.08, creditNum.value / 5))
  return RING_C * (1 - ratio)
})

const hoursDashOffset = computed(() => {
  const ratio = Math.min(1, Math.max(0.08, hoursNum.value / 100))
  return RING_C * (1 - ratio)
})

function tagTone(tag: string): string {
  if (cautionSet.has(tag)) return 'is-caution'
  if (positiveSet.has(tag)) return 'is-positive'
  return ''
}
</script>

<template>
  <div class="detail-banner">
    <div class="banner-nav">
      <a :href="withBase('/courses/')" class="back-link">← 选课经验</a>
      <div class="banner-btns">
        <button
          v-if="matchedCourse && schedules.length > 0"
          type="button"
          class="hias-btn hias-btn-secondary quick-review-btn"
          :class="{ 'is-planned': inMockSchedule }"
          @click="handleToggleSchedule"
        >
          {{ inMockSchedule ? '✓ 已排课' : '+ 课表' }}
        </button>
        <a :href="reviewPrefillUrl" class="hias-btn hias-btn-primary quick-review-btn">
          写评价
        </a>
      </div>
    </div>

    <div class="course-viz-card">
      <!-- 左侧：四维课程能力雷达图 -->
      <div class="radar-panel">
        <div class="radar-title">课程四维画像</div>
        <svg
          class="radar-svg"
          viewBox="0 0 296 220"
          role="img"
          :aria-label="scores ? `课程四维雷达图：综合 ${scores.overall} 分` : '等待首位同学评分点亮的课程四维雷达图'"
        >
          <polygon
            v-for="lvl in [0.25, 0.5, 0.75, 1]"
            :key="lvl"
            :points="diamondPoints(lvl)"
            class="radar-grid"
          />
          <line :x1="CX" :y1="CY - R_MAX" :x2="CX" :y2="CY + R_MAX" class="radar-axis" />
          <line :x1="CX - R_MAX" :y1="CY" :x2="CX + R_MAX" :y2="CY" class="radar-axis" />

          <polygon
            :points="radarPolygonPoints"
            :class="scores ? 'radar-area' : 'radar-blueprint'"
          />

          <template v-if="scores">
            <circle
              v-for="(pt, i) in radarVertices"
              :key="i"
              :cx="pt.x"
              :cy="pt.y"
              r="4.2"
              class="radar-dot"
            />
          </template>

          <text
            :x="CX"
            :y="CY + 4"
            text-anchor="middle"
            :class="scores ? 'radar-center-score' : 'radar-center-empty'"
          >
            {{ scores ? scores.overall.toFixed(1) : '待点亮' }}
          </text>

          <text :x="CX" :y="26" text-anchor="middle" class="radar-label">
            综合{{ scores ? ` ${scores.overall.toFixed(1)}` : '' }}
          </text>
          <text :x="CX + R_MAX + 12" :y="CY + 4" text-anchor="start" class="radar-label">
            给分{{ scores ? ` ${scores.grading.toFixed(1)}` : '' }}
          </text>
          <text :x="CX" :y="200" text-anchor="middle" class="radar-label">
            轻松{{ scores ? ` ${scores.workload.toFixed(1)}` : '' }}
          </text>
          <text :x="CX - R_MAX - 12" :y="CY + 4" text-anchor="end" class="radar-label">
            收获{{ scores ? ` ${scores.gain.toFixed(1)}` : '' }}
          </text>
        </svg>
        <div class="radar-foot">
          {{ reviewCount > 0 ? `基于 ${reviewCount} 条评价汇总` : '尚无评分 · 欢迎贡献首评' }}
        </div>
      </div>

      <!-- 右侧：课程 DNA 环形仪表 + 课表信息 + 匿名成绩区间统计 + 标签 -->
      <div class="dna-panel">
        <div class="overview-meta">
          <span v-if="collegeShort" class="meta-pill is-brand">{{ collegeShort }}</span>
          <span v-if="courseType" class="meta-pill">{{ courseType }}</span>
          <span v-if="level" class="meta-pill">{{ level }}</span>
          <span class="meta-pill">2026 秋</span>
        </div>

        <div v-if="creditNum > 0 || hoursNum > 0" class="ring-row">
          <div class="ring-item">
            <svg viewBox="0 0 60 60" class="ring-svg" aria-hidden="true">
              <circle cx="30" cy="30" :r="RING_R" class="ring-bg" />
              <circle
                cx="30"
                cy="30"
                :r="RING_R"
                class="ring-fg is-c1"
                :stroke-dasharray="RING_C"
                :stroke-dashoffset="creditDashOffset"
              />
              <text x="30" y="34" text-anchor="middle" class="ring-val">
                {{ creditNum }}
              </text>
            </svg>
            <div class="ring-meta">
              <div class="ring-k">课程学分</div>
              <div class="ring-v">{{ creditNum }} 学分</div>
            </div>
          </div>

          <div class="ring-item">
            <svg viewBox="0 0 60 60" class="ring-svg" aria-hidden="true">
              <circle cx="30" cy="30" :r="RING_R" class="ring-bg" />
              <circle
                cx="30"
                cy="30"
                :r="RING_R"
                class="ring-fg is-c2"
                :stroke-dasharray="RING_C"
                :stroke-dashoffset="hoursDashOffset"
              />
              <text x="30" y="34" text-anchor="middle" class="ring-val">
                {{ hoursNum }}
              </text>
            </svg>
            <div class="ring-meta">
              <div class="ring-k">计划学时</div>
              <div class="ring-v">{{ hoursNum }} 学时</div>
            </div>
          </div>
        </div>

        <div class="dna-facts">
          <div v-if="teachers.length > 0" class="fact-item">
            <span class="fact-k">授课教师（首字母）</span>
            <span class="fact-v">
              {{ teachers.join(' · ') }}{{ hasTeamTeachers ? ' 等' : '' }}
            </span>
          </div>
          <div v-if="examMode" class="fact-item">
            <span class="fact-k">课表考核</span>
            <span class="fact-v">{{ examMode }}</span>
          </div>
          <div v-if="institutes.length > 0" class="fact-item">
            <span class="fact-k">授课培养单位 / 研究所</span>
            <span class="fact-v">{{ institutes.join(' · ') }}</span>
          </div>
          <div v-if="enrolled > 0 || capacity > 0" class="fact-item">
            <span class="fact-k">26秋选课热度</span>
            <span class="fact-v">
              <template v-if="capacity > 0">
                {{ enrolled }} / {{ capacity }} 人
                <span
                  class="heat-badge"
                  :class="{ 'is-hot': (enrollHeatPercent ?? 0) >= 85 }"
                >
                  {{ enrollHeatPercent }}%
                </span>
              </template>
              <template v-else>
                已选 {{ enrolled }} 人（不限人数）
              </template>
            </span>
          </div>
          <div v-else-if="teachMode" class="fact-item">
            <span class="fact-k">授课方式</span>
            <span class="fact-v">{{ teachMode }}</span>
          </div>
          <div v-if="!creditNum && credits" class="fact-item">
            <span class="fact-k">学分学时</span>
            <span class="fact-v">{{ credits }}</span>
          </div>
        </div>

        <!-- 26秋上课时间与教室速览 -->
        <div v-if="schedules.length > 0" class="schedule-box">
          <div class="schedule-box-title">26 秋上课时间与教室</div>
          <div class="schedule-rows">
            <div v-for="cls in schedules" :key="cls.code || cls.className" class="schedule-row">
              <span v-if="schedules.length > 1" class="cls-badge">
                {{ cls.className }}
              </span>
              <span class="cls-sessions">
                {{
                  cls.sessions
                    .map((s) => `${s.weeks} ${s.slot}${s.room ? `（${s.room}）` : ''}`)
                    .join('；')
                }}
              </span>
            </div>
          </div>
        </div>

        <!-- 匿名成绩区间统计可视化（有数据时自动呈现，含 SSR 同步输出） -->
        <div v-if="gradeBars.length > 0" class="grade-dist-box">
          <div class="grade-dist-title">匿名成绩区间参考</div>
          <div class="grade-bars">
            <div v-for="g in gradeBars" :key="g.key" class="grade-bar-row">
              <span class="grade-band-lbl">{{ g.label }}</span>
              <div class="grade-track">
                <div
                  class="grade-fill"
                  :style="{ width: `${Math.max(10, g.percent)}%` }"
                />
              </div>
              <span class="grade-pct">{{ g.percent }}%</span>
            </div>
          </div>
        </div>

        <div v-if="tags.length > 0" class="detail-tags">
          <span
            v-for="tag in tags"
            :key="tag"
            class="detail-tag"
            :class="tagTone(tag)"
          >
            #{{ tag }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.detail-banner {
  margin-bottom: 28px;
}

.banner-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.banner-btns {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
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

.quick-review-btn {
  padding: 10px 18px;
  font-size: 14.5px;
}

.quick-review-btn.is-planned {
  background: var(--hias-emerald-bg);
  border-color: var(--hias-emerald);
  color: var(--hias-emerald) !important;
}

.course-viz-card {
  display: grid;
  grid-template-columns: 274px minmax(0, 1fr);
  gap: 24px;
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-lg);
  padding: 22px 24px;
  box-shadow: var(--hias-shadow-xs);
}

.radar-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding-right: 16px;
  border-right: 1px solid var(--hias-border);
}

.radar-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--hias-text-2);
  margin-bottom: 4px;
}

.radar-svg {
  width: 256px;
  height: 192px;
  overflow: visible;
}

.radar-grid {
  fill: none;
  stroke: var(--hias-border-strong);
  stroke-width: 1;
}

.radar-axis {
  stroke: var(--hias-border);
  stroke-width: 1;
}

.radar-area {
  fill: rgba(37, 99, 235, 0.2);
  stroke: var(--hias-bar-1);
  stroke-width: 2.2;
}

.radar-blueprint {
  fill: rgba(37, 99, 235, 0.06);
  stroke: var(--hias-bar-1);
  stroke-width: 1.6;
  stroke-dasharray: 5 4;
  opacity: 0.72;
}

.radar-dot {
  fill: var(--hias-bar-1);
  stroke: var(--hias-bg-card);
  stroke-width: 2;
}

.radar-center-score {
  font-size: 20px;
  font-weight: 800;
  fill: var(--hias-star);
}

.radar-center-empty {
  font-size: 13px;
  font-weight: 600;
  fill: var(--hias-accent-ink);
}

.radar-label {
  font-size: 12px;
  font-weight: 600;
  fill: var(--hias-text-2);
}

.radar-foot {
  margin-top: 2px;
  font-size: 12.5px;
  color: var(--hias-text-3);
  text-align: center;
}

.dna-panel {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 14px;
  min-width: 0;
}

.overview-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.meta-pill {
  font-size: 13px;
  padding: 4px 11px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
}

.meta-pill.is-brand {
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
  font-weight: 600;
}

.ring-row {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
}

.ring-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-bg-surface);
  flex: 1;
  min-width: 150px;
}

.ring-svg {
  width: 52px;
  height: 52px;
  flex-shrink: 0;
}

.ring-bg {
  fill: none;
  stroke: var(--hias-border);
  stroke-width: 5;
}

.ring-fg {
  fill: none;
  stroke-width: 5;
  stroke-linecap: round;
  transform: rotate(-90deg);
  transform-origin: 30px 30px;
}

.ring-fg.is-c1 {
  stroke: var(--hias-bar-1);
}

.ring-fg.is-c2 {
  stroke: var(--hias-bar-2);
}

.ring-val {
  font-size: 13px;
  font-weight: 700;
  fill: var(--hias-text-1);
}

.ring-k {
  font-size: 12.5px;
  color: var(--hias-text-3);
}

.ring-v {
  font-size: 15.5px;
  font-weight: 700;
  color: var(--hias-text-1);
}

.dna-facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
}

.fact-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.fact-k {
  font-size: 12.5px;
  color: var(--hias-text-3);
}

.fact-v {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--hias-text-1);
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.heat-badge {
  font-size: 12px;
  padding: 1px 7px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
  font-weight: 700;
}

.heat-badge.is-hot {
  background: var(--hias-rose-bg);
  color: var(--hias-rose);
}

.schedule-box {
  padding: 11px 14px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-bg-surface);
}

.schedule-box-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--hias-text-3);
  margin-bottom: 6px;
}

.schedule-rows {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.schedule-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 13.5px;
  color: var(--hias-text-1);
  line-height: 1.5;
}

.cls-badge {
  font-size: 12px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 6px;
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
  flex-shrink: 0;
}

/* 匿名成绩区间统计 */
.grade-dist-box {
  padding: 12px 14px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-bg-surface);
}

.grade-dist-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--hias-text-2);
  margin-bottom: 8px;
}

.grade-bars {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.grade-bar-row {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}

.grade-band-lbl {
  width: 68px;
  color: var(--hias-text-2);
  font-variant-numeric: tabular-nums;
}

.grade-track {
  flex: 1;
  height: 6px;
  border-radius: 99px;
  background: var(--hias-border);
  overflow: hidden;
}

.grade-fill {
  height: 100%;
  border-radius: 99px;
  background: var(--hias-bar-3);
}

.grade-pct {
  width: 38px;
  text-align: right;
  font-weight: 600;
  color: var(--hias-text-1);
  font-variant-numeric: tabular-nums;
}

.detail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.detail-tag {
  font-size: 13.5px;
  padding: 4px 12px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
  font-weight: 500;
}

.detail-tag.is-positive {
  background: var(--hias-emerald-bg);
  color: var(--hias-emerald);
}

.detail-tag.is-caution {
  background: var(--hias-rose-bg);
  color: var(--hias-rose);
}

@media (max-width: 760px) {
  .course-viz-card {
    grid-template-columns: 1fr;
    gap: 18px;
    padding: 18px;
  }

  .radar-panel {
    padding-right: 0;
    padding-bottom: 16px;
    border-right: none;
    border-bottom: 1px solid var(--hias-border);
  }

  .dna-facts {
    grid-template-columns: 1fr;
  }
}
</style>
