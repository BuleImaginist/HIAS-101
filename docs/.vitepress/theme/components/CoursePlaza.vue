<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { withBase } from 'vitepress'
import { data as allCourses } from '../../data/courses.data'
import { SITE_CONFIG } from '../../data/site-config'
import {
  getMergedCourseMetrics,
  loadCommunityOverviewStats,
  type CommunityOverviewStats,
} from '../../data/review-leaderboard-store'
import {
  SCHEDULE_CHANGED_EVENT,
  isCoursePlanned,
  loadPlannedCourses,
  togglePlannedCourse,
  type PlannedCourseEntry,
} from '../../data/schedule-store'
import type { CourseItem } from '../../data/schema'

type SortKey =
  | 'default'
  | 'overall'
  | 'grading'
  | 'workload'
  | 'reviews'
  | 'heat_desc'
  | 'credits_desc'
  | 'hours_asc'
  | 'title_asc'

const LEVEL_OPTIONS = ['全部', '硕博通用课程', '硕士课程'] as const
const EXAM_OPTIONS = ['全部', '课堂开卷', '闭卷笔试', '文献综述', '读书报告'] as const

const PAGE_SIZE = 24
const FILTER_SESSION_KEY = 'hias-plaza-filter-state-v2'

const searchQuery = ref('')
const selectedCollege = ref('全部')
const selectedLevel = ref<string>('全部')
const selectedExam = ref<string>('全部')
const onlyReviewed = ref(false)
const selectedTags = ref<string[]>([])
const sortBy = ref<SortKey>('default')
const visibleLimit = ref(PAGE_SIZE)
const showAdvancedFilters = ref(false)
const isHydrated = ref(false)
const plannedList = ref<PlannedCourseEntry[]>([])

const stats = ref<CommunityOverviewStats>({
  courseCount: allCourses.length,
  reviewCount: allCourses.reduce((sum, c) => sum + c.reviewCount, 0),
  userCount: new Set(allCourses.flatMap((c) => c.reviewAuthors)).size,
})

const cautionSet = new Set<string>(SITE_CONFIG.cautionTags)
const positiveSet = new Set<string>(SITE_CONFIG.positiveTags)

function persistFilters() {
  if (typeof window === 'undefined' || !isHydrated.value) return
  try {
    sessionStorage.setItem(
      FILTER_SESSION_KEY,
      JSON.stringify({
        searchQuery: searchQuery.value,
        selectedCollege: selectedCollege.value,
        selectedLevel: selectedLevel.value,
        selectedExam: selectedExam.value,
        onlyReviewed: onlyReviewed.value,
        selectedTags: selectedTags.value,
        sortBy: sortBy.value,
        visibleLimit: visibleLimit.value,
      }),
    )
  } catch {
    // ignore
  }
}

function restoreFilters() {
  if (typeof window === 'undefined') return
  try {
    const raw = sessionStorage.getItem(FILTER_SESSION_KEY)
    if (!raw) return
    const saved = JSON.parse(raw)
    if (!saved || typeof saved !== 'object') return
    if (typeof saved.searchQuery === 'string') searchQuery.value = saved.searchQuery
    if (typeof saved.selectedCollege === 'string') selectedCollege.value = saved.selectedCollege
    if (typeof saved.selectedLevel === 'string') selectedLevel.value = saved.selectedLevel
    if (typeof saved.selectedExam === 'string') selectedExam.value = saved.selectedExam
    if (typeof saved.onlyReviewed === 'boolean') onlyReviewed.value = saved.onlyReviewed
    if (Array.isArray(saved.selectedTags)) {
      selectedTags.value = saved.selectedTags.filter((x: unknown) => typeof x === 'string')
    }
    if (typeof saved.sortBy === 'string') sortBy.value = saved.sortBy as SortKey
    if (typeof saved.visibleLimit === 'number' && saved.visibleLimit >= PAGE_SIZE) {
      visibleLimit.value = saved.visibleLimit
    }
  } catch {
    // ignore
  }
}

const collegeCounts = computed(() => {
  const counts: Record<string, number> = {}
  for (const course of allCourses) {
    counts[course.college] = (counts[course.college] || 0) + 1
  }
  return counts
})

const availableTags = computed(() => {
  const fromCourses = new Set<string>()
  for (const c of allCourses) {
    for (const tag of c.tags) fromCourses.add(tag)
  }
  const merged: string[] = [...SITE_CONFIG.featuredTags]
  for (const tag of fromCourses) {
    if (!merged.includes(tag)) merged.push(tag)
  }
  return merged
})

const advancedFilterCount = computed(() => {
  let n = selectedTags.value.length
  if (selectedLevel.value !== '全部') n += 1
  if (selectedExam.value !== '全部') n += 1
  if (onlyReviewed.value) n += 1
  return n
})

function tagTone(tag: string): string {
  if (cautionSet.has(tag)) return 'is-caution'
  if (positiveSet.has(tag)) return 'is-positive'
  return ''
}

function toggleTag(tag: string) {
  const idx = selectedTags.value.indexOf(tag)
  if (idx >= 0) selectedTags.value.splice(idx, 1)
  else selectedTags.value.push(tag)
}

function resetFilters() {
  searchQuery.value = ''
  selectedCollege.value = '全部'
  selectedLevel.value = '全部'
  selectedExam.value = '全部'
  onlyReviewed.value = false
  selectedTags.value = []
  sortBy.value = 'default'
  visibleLimit.value = PAGE_SIZE
}

watch(
  [
    searchQuery,
    selectedCollege,
    selectedLevel,
    selectedExam,
    onlyReviewed,
    sortBy,
    () => selectedTags.value.length,
  ],
  () => {
    if (isHydrated.value) {
      visibleLimit.value = PAGE_SIZE
      persistFilters()
    }
  },
)

watch(visibleLimit, persistFilters)

const hasActiveFilter = computed(
  () =>
    searchQuery.value.trim().length > 0 ||
    selectedCollege.value !== '全部' ||
    advancedFilterCount.value > 0 ||
    sortBy.value !== 'default',
)

const enrichedCourses = computed<CourseItem[]>(() => {
  if (!isHydrated.value) return allCourses
  return allCourses.map((course) => {
    const merged = getMergedCourseMetrics(course)
    return {
      ...course,
      scores: merged.scores,
      reviewCount: merged.reviewCount,
      gradeDistribution: merged.gradeDistribution,
      tags: merged.tags,
    }
  })
})

const recentReviewedCourses = computed(() =>
  enrichedCourses.value
    .filter((c) => c.reviewCount > 0)
    .sort((a, b) => {
      if (b.updatedAt !== a.updatedAt) {
        return b.updatedAt.localeCompare(a.updatedAt)
      }
      return b.reviewCount - a.reviewCount
    })
    .slice(0, 4),
)

function courseHeatScore(course: CourseItem): number {
  if (course.capacity > 0) return (course.enrolled / course.capacity) * 100
  return course.enrolled > 0 ? Math.min(80, course.enrolled * 0.6) : 0
}

function formatQuickSlot(course: CourseItem): string {
  const firstCls = course.schedules?.[0]
  if (!firstCls || firstCls.sessions.length === 0) return ''
  if (course.schedules.length > 1) return `${course.schedules.length}个班次`
  return firstCls.sessions
    .map((s) => s.slot)
    .filter(Boolean)
    .slice(0, 2)
    .join(' / ')
}

function handleTogglePlan(event: MouseEvent, course: CourseItem) {
  event.preventDefault()
  event.stopPropagation()
  const res = togglePlannedCourse(course)
  plannedList.value = res.list
}

const filteredCourses = computed<CourseItem[]>(() => {
  const q = searchQuery.value.trim().toLowerCase()

  const list = enrichedCourses.value.filter((course) => {
    if (selectedCollege.value !== '全部' && course.college !== selectedCollege.value) {
      return false
    }
    if (selectedLevel.value !== '全部' && course.level !== selectedLevel.value) {
      return false
    }
    if (selectedExam.value !== '全部' && course.examMode !== selectedExam.value) {
      return false
    }
    if (onlyReviewed.value && course.reviewCount <= 0) return false
    if (selectedTags.value.length > 0) {
      if (!selectedTags.value.every((tag) => course.tags.includes(tag))) return false
    }
    if (q) {
      const haystack = [
        course.title,
        course.college,
        course.collegeShort,
        course.courseType,
        course.level,
        course.examMode,
        course.institutes.join(' '),
        course.tags.join(' '),
        course.summary,
      ]
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(q)) return false
    }
    return true
  })

  const sorted = [...list]
  const zhCompare = (a: CourseItem, b: CourseItem) =>
    a.title.localeCompare(b.title, 'zh-CN')

  if (sortBy.value === 'overall') {
    sorted.sort((a, b) => {
      const diff = (b.scores?.overall ?? -1) - (a.scores?.overall ?? -1)
      if (diff !== 0) return diff
      if (b.reviewCount !== a.reviewCount) return b.reviewCount - a.reviewCount
      return zhCompare(a, b)
    })
  } else if (sortBy.value === 'grading') {
    sorted.sort((a, b) => {
      const diff = (b.scores?.grading ?? -1) - (a.scores?.grading ?? -1)
      if (diff !== 0) return diff
      return zhCompare(a, b)
    })
  } else if (sortBy.value === 'workload') {
    sorted.sort((a, b) => {
      const diff = (b.scores?.workload ?? -1) - (a.scores?.workload ?? -1)
      if (diff !== 0) return diff
      return (a.hoursNum || 999) - (b.hoursNum || 999) || zhCompare(a, b)
    })
  } else if (sortBy.value === 'reviews') {
    sorted.sort((a, b) => b.reviewCount - a.reviewCount || zhCompare(a, b))
  } else if (sortBy.value === 'heat_desc') {
    sorted.sort((a, b) => {
      const diff = courseHeatScore(b) - courseHeatScore(a)
      if (Math.abs(diff) > 0.01) return diff
      return b.enrolled - a.enrolled || zhCompare(a, b)
    })
  } else if (sortBy.value === 'credits_desc') {
    sorted.sort((a, b) => b.creditNum - a.creditNum || zhCompare(a, b))
  } else if (sortBy.value === 'hours_asc') {
    sorted.sort((a, b) => (a.hoursNum || 999) - (b.hoursNum || 999) || zhCompare(a, b))
  } else if (sortBy.value === 'title_asc') {
    sorted.sort(zhCompare)
  } else {
    sorted.sort((a, b) => {
      if (b.reviewCount !== a.reviewCount) return b.reviewCount - a.reviewCount
      if (a.folderOrder !== b.folderOrder) {
        return a.folderOrder.localeCompare(b.folderOrder, 'zh-CN', { numeric: true })
      }
      return zhCompare(a, b)
    })
  }

  return sorted
})

const visibleCourses = computed(() =>
  filteredCourses.value.slice(0, visibleLimit.value),
)

const remainingCount = computed(() =>
  Math.max(0, filteredCourses.value.length - visibleCourses.value.length),
)

function syncPlanned() {
  plannedList.value = loadPlannedCourses()
}

onMounted(async () => {
  restoreFilters()
  syncPlanned()
  isHydrated.value = true
  stats.value = await loadCommunityOverviewStats()
  if (typeof window !== 'undefined') {
    window.addEventListener(SCHEDULE_CHANGED_EVENT, syncPlanned)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener(SCHEDULE_CHANGED_EVENT, syncPlanned)
  }
})
</script>

<template>
  <div class="plaza-shell">
    <div class="plaza-container">
      <!-- 极简顶栏 -->
      <header class="plaza-head">
        <div>
          <h1 class="plaza-title">选课大舞台</h1>
          <p class="plaza-meta">
            <span>{{ stats.courseCount }} 门课程</span>
            <span>·</span>
            <a :href="withBase('/leaderboard')">{{ stats.reviewCount }} 条评价</a>
            <span>·</span>
            <a :href="withBase('/leaderboard?tab=users')">{{ stats.userCount }} 位同学</a>
          </p>
        </div>

        <a :href="withBase('/review')" class="hias-btn hias-btn-primary head-cta">
          写评价
        </a>
      </header>

      <!-- 搜索 + 排序 + 折叠高级筛选 -->
      <div class="controls-bar">
        <div class="search-box">
          <svg
            class="search-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" stroke-linecap="round" />
          </svg>
          <input
            v-model="searchQuery"
            type="search"
            class="search-input"
            placeholder="搜课程、学院、研究所或标签"
            aria-label="搜索课程、学院、研究所或标签"
          />
          <button
            v-if="searchQuery"
            type="button"
            class="search-clear"
            aria-label="清空搜索"
            @click="searchQuery = ''"
          >
            ×
          </button>
        </div>

        <select v-model="sortBy" class="sort-select" aria-label="排序方式">
          <option value="default">默认排序</option>
          <option value="overall">综合评分</option>
          <option value="grading">给分友好</option>
          <option value="workload">任务轻松</option>
          <option value="reviews">评价最多</option>
          <option value="heat_desc">选课热度</option>
          <option value="credits_desc">学分降序</option>
          <option value="hours_asc">学时升序</option>
          <option value="title_asc">名称 A–Z</option>
        </select>

        <button
          type="button"
          class="filter-toggle-btn"
          :class="{ 'is-open': showAdvancedFilters || advancedFilterCount > 0 }"
          :aria-expanded="showAdvancedFilters"
          @click="showAdvancedFilters = !showAdvancedFilters"
        >
          <span>筛选</span>
          <span v-if="advancedFilterCount > 0" class="filter-cnt">
            {{ advancedFilterCount }}
          </span>
        </button>
      </div>

      <!-- 学院胶囊 -->
      <div class="college-tabs" role="tablist" aria-label="按学院筛选">
        <button
          type="button"
          class="college-pill"
          :class="{ 'is-active': selectedCollege === '全部' }"
          @click="selectedCollege = '全部'"
        >
          全部 <span class="pill-count">{{ allCourses.length }}</span>
        </button>
        <button
          v-for="col in SITE_CONFIG.colleges"
          :key="col.name"
          type="button"
          class="college-pill"
          :class="{ 'is-active': selectedCollege === col.name }"
          :title="col.name"
          @click="selectedCollege = col.name"
        >
          {{ col.shortName }}
          <span class="pill-count">{{ collegeCounts[col.name] || 0 }}</span>
        </button>
      </div>

      <!-- 可折叠的高级筛选抽屉（默认收起，保持首屏纯净） -->
      <div v-if="showAdvancedFilters" class="adv-panel">
        <div class="adv-row">
          <span class="adv-label">层次</span>
          <div class="adv-chips">
            <button
              v-for="lv in LEVEL_OPTIONS"
              :key="lv"
              type="button"
              class="mini-chip"
              :class="{ 'is-on': selectedLevel === lv }"
              @click="selectedLevel = lv"
            >
              {{ lv === '硕博通用课程' ? '硕博通用' : lv === '硕士课程' ? '硕士课' : lv }}
            </button>
          </div>

          <span class="adv-label">考核</span>
          <div class="adv-chips">
            <button
              v-for="ex in EXAM_OPTIONS"
              :key="ex"
              type="button"
              class="mini-chip"
              :class="{ 'is-on': selectedExam === ex }"
              @click="selectedExam = ex"
            >
              {{ ex }}
            </button>
          </div>

          <label class="only-rev">
            <input v-model="onlyReviewed" type="checkbox" />
            <span>仅看有评价</span>
          </label>
        </div>

        <div class="adv-tags">
          <button
            v-for="tag in availableTags"
            :key="tag"
            type="button"
            class="mini-chip"
            :class="[tagTone(tag), { 'is-on': selectedTags.includes(tag) }]"
            @click="toggleTag(tag)"
          >
            #{{ tag }}
          </button>
        </div>
      </div>

      <!-- 最新评价与当前筛选提示合并为极细单行 -->
      <div v-if="hasActiveFilter" class="status-line">
        <span>匹配 <strong>{{ filteredCourses.length }}</strong> 门</span>
        <button type="button" class="reset-link" @click="resetFilters">
          清除条件
        </button>
      </div>
      <div v-else-if="recentReviewedCourses.length > 0" class="status-line">
        <div class="recent-inline">
          <span class="recent-k">最新评价</span>
          <a
            v-for="rc in recentReviewedCourses"
            :key="rc.url"
            :href="withBase(rc.url)"
            class="recent-a"
          >
            {{ rc.title }}
            <span v-if="rc.scores" class="recent-s">★{{ rc.scores.overall.toFixed(1) }}</span>
          </a>
        </div>
      </div>

      <!-- 极简课程卡片网格 -->
      <div v-if="visibleCourses.length > 0" class="course-grid">
        <a
          v-for="course in visibleCourses"
          :key="course.url"
          :href="withBase(course.url)"
          class="course-card"
        >
          <div class="card-top">
            <div class="card-badges">
              <span class="badge-college">{{ course.collegeShort }}</span>
              <span class="badge-type">{{ course.courseType }}</span>
              <span
                v-if="course.capacity > 0 && course.enrolled / course.capacity >= 0.85"
                class="badge-hot"
              >
                热门
              </span>
            </div>

            <div v-if="course.scores" class="score-pill">
              ★ {{ course.scores.overall.toFixed(1) }}
            </div>
          </div>

          <h2 class="card-title">{{ course.title }}</h2>

          <p class="card-meta">
            <span v-if="course.teachers.length > 0">
              {{ course.teachers.join(' · ') }}{{ course.hasTeamTeachers ? ' 等' : '' }}
            </span>
            <span v-if="course.credits"> · {{ course.credits }}</span>
            <span v-if="formatQuickSlot(course)"> · {{ formatQuickSlot(course) }}</span>
          </p>

          <p v-if="course.institutes.length > 0" class="card-inst">
            {{ course.institutes.slice(0, 2).join(' · ') }}
          </p>

          <div v-if="course.scores" class="mini-metrics">
            <div class="m-item">
              <span>给分</span>
              <strong>{{ course.scores.grading.toFixed(1) }}</strong>
            </div>
            <div class="m-item">
              <span>轻松</span>
              <strong>{{ course.scores.workload.toFixed(1) }}</strong>
            </div>
            <div class="m-item">
              <span>收获</span>
              <strong>{{ course.scores.gain.toFixed(1) }}</strong>
            </div>
          </div>

          <div v-if="course.tags.length > 0" class="card-tags">
            <span
              v-for="tag in course.tags.slice(0, 2)"
              :key="tag"
              class="card-tag"
              :class="tagTone(tag)"
            >
              #{{ tag }}
            </span>
          </div>

          <p v-if="course.summary" class="card-quote">
            {{ course.summary }}
          </p>

          <div class="card-footer">
            <span class="review-count">
              {{ course.reviewCount > 0 ? `${course.reviewCount} 条评价` : '暂无评价' }}
            </span>
            <button
              v-if="course.schedules.length > 0"
              type="button"
              class="plan-mini-btn"
              :class="{ 'is-planned': isCoursePlanned(plannedList, course.title) }"
              @click="handleTogglePlan($event, course)"
            >
              {{ isCoursePlanned(plannedList, course.title) ? '✓ 已排课' : '+ 课表' }}
            </button>
          </div>
        </a>
      </div>

      <div v-if="remainingCount > 0" class="load-more-wrap">
        <button
          type="button"
          class="hias-btn hias-btn-secondary load-btn"
          @click="visibleLimit += PAGE_SIZE"
        >
          加载更多（余 {{ remainingCount }} 门）
        </button>
      </div>

      <div v-if="filteredCourses.length === 0" class="empty-state">
        <p class="empty-title">未找到匹配课程</p>
        <button
          v-if="hasActiveFilter"
          type="button"
          class="hias-btn hias-btn-secondary load-btn"
          @click="resetFilters"
        >
          查看全部课程
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.plaza-shell {
  background: var(--hias-bg-canvas);
  min-height: calc(100vh - var(--vp-nav-height));
  padding: 36px 20px 88px;
}

.plaza-container {
  max-width: 1080px;
  margin: 0 auto;
}

.plaza-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 22px;
}

.plaza-title {
  margin: 0;
  font-size: clamp(28px, 4.2vw, 36px);
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--hias-text-1);
  line-height: 1.15;
}

.plaza-meta {
  margin: 6px 0 0;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--hias-text-3);
}

.plaza-meta a {
  color: var(--hias-text-2);
  text-decoration: none;
}

.plaza-meta a:hover {
  color: var(--vp-c-brand-1);
}

.head-cta {
  padding: 10px 22px;
  font-size: 14.5px;
}

.controls-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.search-box {
  position: relative;
  flex: 1;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 15px;
  width: 17px;
  height: 17px;
  color: var(--hias-text-3);
  pointer-events: none;
}

.search-input {
  width: 100%;
  height: 44px;
  padding: 0 36px 0 42px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-card);
  color: var(--hias-text-1);
  font-size: 14.5px;
}

.search-input:focus {
  outline: none;
  border-color: var(--vp-c-brand-1);
  box-shadow: 0 0 0 3px var(--hias-focus-ring);
}

.search-clear {
  position: absolute;
  right: 12px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: none;
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.sort-select {
  height: 44px;
  padding: 0 14px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-card);
  color: var(--hias-text-1);
  font-size: 13.5px;
  cursor: pointer;
}

.filter-toggle-btn {
  height: 44px;
  padding: 0 16px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-card);
  color: var(--hias-text-2);
  font-size: 13.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  white-space: nowrap;
}

.filter-toggle-btn:hover,
.filter-toggle-btn.is-open {
  border-color: var(--vp-c-brand-1);
  color: var(--hias-accent-ink);
  background: var(--hias-accent-soft);
}

.filter-cnt {
  font-size: 11.5px;
  padding: 1px 6px;
  border-radius: 99px;
  background: var(--vp-c-brand-1);
  color: #ffffff;
}

.college-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 14px;
}

.college-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 13px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid transparent;
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.14s ease;
}

.college-pill:hover {
  background: var(--hias-bg-hover);
  color: var(--hias-text-1);
}

.college-pill.is-active {
  background: var(--hias-accent-bg);
  color: var(--hias-accent-fg);
}

.pill-count {
  font-size: 12px;
  opacity: 0.72;
  font-variant-numeric: tabular-nums;
}

.adv-panel {
  padding: 14px 16px;
  margin-bottom: 14px;
  border-radius: var(--hias-radius-md);
  border: 1px solid var(--hias-border);
  background: var(--hias-bg-card);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.adv-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.adv-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--hias-text-3);
}

.adv-chips,
.adv-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mini-chip {
  padding: 4px 11px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
  font-size: 12.5px;
  cursor: pointer;
}

.mini-chip:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.mini-chip.is-on {
  background: var(--hias-accent-soft);
  border-color: var(--vp-c-brand-1);
  color: var(--hias-accent-ink);
  font-weight: 600;
}

.mini-chip.is-positive.is-on {
  background: var(--hias-emerald-bg);
  border-color: var(--hias-emerald);
  color: var(--hias-emerald);
}

.mini-chip.is-caution.is-on {
  background: var(--hias-rose-bg);
  border-color: var(--hias-rose);
  color: var(--hias-rose);
}

.only-rev {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  color: var(--hias-text-2);
  cursor: pointer;
}

.only-rev input {
  accent-color: var(--vp-c-brand-1);
}

.status-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0 18px;
  font-size: 13.5px;
  color: var(--hias-text-3);
}

.recent-inline {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
}

.recent-k {
  font-size: 12px;
  font-weight: 600;
  color: var(--hias-emerald);
  background: var(--hias-emerald-bg);
  padding: 2px 8px;
  border-radius: var(--hias-radius-pill);
}

.recent-a {
  color: var(--hias-text-2);
  text-decoration: none;
  font-weight: 500;
}

.recent-a:hover {
  color: var(--vp-c-brand-1);
}

.recent-s {
  color: var(--hias-star);
  font-size: 12.5px;
  margin-left: 2px;
}

.reset-link {
  border: none;
  background: none;
  color: var(--vp-c-brand-1);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
}

/* 极简课程卡片网格 */
.course-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(305px, 1fr));
  gap: 16px;
}

.course-card {
  display: flex;
  flex-direction: column;
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-lg);
  padding: 20px;
  text-decoration: none !important;
  color: inherit;
  transition: border-color 0.16s ease, box-shadow 0.16s ease,
    transform 0.16s ease;
}

.course-card:hover {
  transform: translateY(-2px);
  border-color: var(--vp-c-brand-1);
  box-shadow: var(--hias-shadow-sm);
}

.card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.card-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.badge-college {
  font-size: 12px;
  font-weight: 600;
  padding: 2px 9px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
}

.badge-type {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-bg-surface);
  color: var(--hias-text-3);
}

.badge-hot {
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-rose-bg);
  color: var(--hias-rose);
}

.score-pill {
  font-size: 14px;
  font-weight: 700;
  color: var(--hias-star);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.card-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.38;
  color: var(--hias-text-1);
}

.card-meta {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--hias-text-3);
  line-height: 1.5;
}

.card-inst {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--hias-text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mini-metrics {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 12px;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--hias-bg-surface);
  font-size: 12.5px;
}

.m-item {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  color: var(--hias-text-3);
}

.m-item strong {
  color: var(--hias-text-1);
  font-variant-numeric: tabular-nums;
}

.card-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
}

.card-tag {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
}

.card-tag.is-positive {
  background: var(--hias-emerald-bg);
  color: var(--hias-emerald);
}

.card-tag.is-caution {
  background: var(--hias-rose-bg);
  color: var(--hias-rose);
}

.card-quote {
  margin: 12px 0 0;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--hias-text-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  flex: 1;
}

.card-footer {
  margin-top: 14px;
  padding-top: 11px;
  border-top: 1px solid var(--hias-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
}

.review-count {
  color: var(--hias-text-3);
}

.plan-mini-btn {
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: var(--hias-radius-pill);
  cursor: pointer;
}

.plan-mini-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.plan-mini-btn.is-planned {
  background: var(--hias-emerald-bg);
  border-color: var(--hias-emerald);
  color: var(--hias-emerald);
}

.load-more-wrap {
  display: flex;
  justify-content: center;
  margin-top: 26px;
}

.load-btn {
  padding: 10px 22px;
  font-size: 14px;
}

.empty-state {
  text-align: center;
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-lg);
  padding: 56px 20px;
}

.empty-title {
  margin: 0 0 16px;
  font-size: 17px;
  font-weight: 600;
  color: var(--hias-text-1);
}

@media (max-width: 640px) {
  .plaza-shell {
    padding: 24px 14px 80px;
  }

  .controls-bar {
    flex-wrap: wrap;
  }

  .search-box {
    width: 100%;
    flex-basis: 100%;
  }

  .sort-select,
  .filter-toggle-btn {
    flex: 1;
    justify-content: center;
  }

  .only-rev {
    margin-left: 0;
  }

  .course-grid {
    grid-template-columns: 1fr;
  }
}
</style>
