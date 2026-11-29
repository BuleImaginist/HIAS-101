import { data as publishedCourses } from './courses.data'
import { SITE_CONFIG } from './site-config'
import type {
  CourseItem,
  CourseScores,
  GradeBandKey,
  PublishedReview,
} from './schema'

export interface ReviewLeaderboardEntry {
  rank: number
  nickname: string
  count: number
  lastTermOrTime: string
}

export interface ReviewLeaderboardData {
  entries: ReviewLeaderboardEntry[]
  totalOptInReviews: number
  totalContributors: number
  hasCloudSync: boolean
}

export type CourseRankDimension =
  | 'overall'
  | 'grading'
  | 'workload'
  | 'gain'
  | 'reviews'

export interface CourseLeaderboardEntry {
  rank: number
  course: CourseItem
  effectiveScores: CourseScores | null
  effectiveReviewCount: number
  /** 排序分值：评价维度为评价条数，评分维度为贝叶斯加权平滑分 */
  metricValue: number
  /** 原始算术均分（便于卡片同时展示真实均分与贝叶斯加权排序依据） */
  rawScore: number | null
}

export interface CommunityOverviewStats {
  courseCount: number
  reviewCount: number
  userCount: number
}

export interface LocalReviewPreviewRecord {
  id: string
  courseTitle: string
  courseUrl: string
  college: string
  collegeShort: string
  term: string
  teacher: string
  scores: CourseScores
  gradeBand: GradeBandKey
  tags: string[]
  attendance: string
  grading: string
  takeaways: string
  recommendedFor: string
  nickname: string
  includeInLeaderboard: boolean
  createdAt: string
}

const LOCAL_PREVIEWS_KEY = 'hias-local-review-previews-v3'
const BAYESIAN_PRIOR_WEIGHT = 3
const BAYESIAN_FALLBACK_MEAN = 3.8

function readLocalPreviews(): LocalReviewPreviewRecord[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(LOCAL_PREVIEWS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof item.courseTitle === 'string' &&
        typeof item.takeaways === 'string' &&
        item.takeaways.trim().length > 0,
    )
  } catch {
    return []
  }
}

export function saveLocalReviewPreview(params: {
  courseTitle: string
  courseUrl: string
  college: string
  collegeShort: string
  term: string
  teacher: string
  scores: CourseScores
  gradeBand: GradeBandKey
  tags: string[]
  attendance: string
  grading: string
  takeaways: string
  recommendedFor: string
  nickname: string
  includeInLeaderboard: boolean
}): LocalReviewPreviewRecord {
  const record: LocalReviewPreviewRecord = {
    id: `preview-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    courseTitle: params.courseTitle.trim(),
    courseUrl: params.courseUrl,
    college: params.college.trim(),
    collegeShort: params.collegeShort.trim(),
    term: params.term.trim() || '2026 秋',
    teacher: params.teacher.trim().toUpperCase(),
    scores: { ...params.scores },
    gradeBand: params.gradeBand || '',
    tags: [...params.tags],
    attendance: params.attendance.trim(),
    grading: params.grading.trim(),
    takeaways: params.takeaways.trim(),
    recommendedFor: params.recommendedFor.trim(),
    nickname: params.includeInLeaderboard
      ? params.nickname.trim().slice(0, 16)
      : '',
    includeInLeaderboard: Boolean(params.includeInLeaderboard),
    createdAt: new Date().toISOString(),
  }

  if (typeof window !== 'undefined') {
    try {
      const current = readLocalPreviews()
      localStorage.setItem(
        LOCAL_PREVIEWS_KEY,
        JSON.stringify([...current, record].slice(-100)),
      )
      window.dispatchEvent(new CustomEvent('hias-local-preview-changed'))
    } catch {
      // ignore storage errors
    }
  }
  return record
}

export function removeLocalReviewPreview(previewId: string): void {
  if (typeof window === 'undefined') return
  try {
    const next = readLocalPreviews().filter((r) => r.id !== previewId)
    localStorage.setItem(LOCAL_PREVIEWS_KEY, JSON.stringify(next))
  } catch {
    // ignore
  }
}

function toPublishedReview(
  rec: LocalReviewPreviewRecord,
  indexOffset: number,
): PublishedReview {
  return {
    id: rec.id,
    courseTitle: rec.courseTitle,
    courseUrl: rec.courseUrl,
    college: rec.college,
    collegeShort: rec.collegeShort,
    reviewIndex: indexOffset,
    heading: `本机预览（${rec.term}${rec.teacher ? `｜${rec.teacher}` : ''}）`,
    term: rec.term,
    teacher: rec.teacher,
    author: rec.includeInLeaderboard ? rec.nickname : '',
    scores: rec.scores,
    gradeBand: rec.gradeBand,
    tags: rec.tags,
    attendance: rec.attendance,
    grading: rec.grading,
    takeaways: rec.takeaways,
    recommendedFor: rec.recommendedFor,
    createdAt: rec.createdAt,
    isLocalPreview: true,
  }
}

export function getLocalPreviewReviewsForCourse(
  courseTitle: string,
  baseCount = 0,
): PublishedReview[] {
  return readLocalPreviews()
    .filter((r) => r.courseTitle === courseTitle)
    .map((rec, idx) => toPublishedReview(rec, baseCount + idx + 1))
}

export function getAllReviewsByUser(nickname: string): PublishedReview[] {
  const target = nickname.trim()
  if (!target) return []

  const results: PublishedReview[] = []
  for (const course of publishedCourses) {
    for (const rev of course.reviews) {
      if (rev.author.trim() === target) {
        results.push(rev)
      }
    }
  }

  for (const rec of readLocalPreviews()) {
    if (rec.includeInLeaderboard && rec.nickname.trim() === target) {
      results.push(toPublishedReview(rec, results.length + 1))
    }
  }

  return results
}

/**
 * 合并单门课程的已收录评价与本机预览数据（以真实带评分条数加权，避免无分评价拉偏均值）
 */
export function getMergedCourseMetrics(course: CourseItem): {
  scores: CourseScores | null
  reviewCount: number
  scoredCount: number
  gradeDistribution: Record<string, number>
  tags: string[]
} {
  const localForCourse = readLocalPreviews().filter(
    (r) => r.courseTitle === course.title,
  )

  const gradeDistribution: Record<string, number> = {
    ...course.gradeDistribution,
  }
  const mergedTags = [...course.tags]

  for (const r of localForCourse) {
    if (r.gradeBand) {
      gradeDistribution[r.gradeBand] =
        (gradeDistribution[r.gradeBand] || 0) + 1
    }
    for (const t of r.tags) {
      if (!mergedTags.includes(t)) mergedTags.push(t)
    }
  }

  const baseCount = course.reviewCount
  const baseScoredCount = course.scores
    ? Math.max(1, course.scoredReviewCount || 0)
    : 0
  const localCount = localForCourse.length
  const totalCount = baseCount + localCount

  if (totalCount === 0 || localCount === 0) {
    return {
      scores: course.scores,
      reviewCount: baseCount,
      scoredCount: baseScoredCount,
      gradeDistribution,
      tags: mergedTags,
    }
  }

  const totalWeight = baseScoredCount + localCount
  const sum: CourseScores = {
    overall: (course.scores?.overall ?? 0) * baseScoredCount,
    grading: (course.scores?.grading ?? 0) * baseScoredCount,
    workload: (course.scores?.workload ?? 0) * baseScoredCount,
    gain: (course.scores?.gain ?? 0) * baseScoredCount,
  }

  for (const r of localForCourse) {
    sum.overall += r.scores.overall
    sum.grading += r.scores.grading
    sum.workload += r.scores.workload
    sum.gain += r.scores.gain
  }

  return {
    scores: {
      overall: Number((sum.overall / totalWeight).toFixed(1)),
      grading: Number((sum.grading / totalWeight).toFixed(1)),
      workload: Number((sum.workload / totalWeight).toFixed(1)),
      gain: Number((sum.gain / totalWeight).toFixed(1)),
    },
    reviewCount: totalCount,
    scoredCount: totalWeight,
    gradeDistribution,
    tags: mergedTags,
  }
}

/**
 * 加载「课程排行榜」
 * - 评分维度采用贝叶斯加权平滑分 W = (v / (v + m)) * R + (m / (v + m)) * C（m = 3），防止单条极端评价霸榜
 */
export function loadCourseLeaderboard(
  dimension: CourseRankDimension = 'overall',
  collegeFilter = '全部',
): {
  ranked: CourseLeaderboardEntry[]
  totalRatedCourses: number
  bayesianPriorMean: number
} {
  const allMerged = publishedCourses.map((course) => ({
    course,
    merged: getMergedCourseMetrics(course),
  }))

  let priorMean = BAYESIAN_FALLBACK_MEAN
  if (dimension !== 'reviews') {
    let weightedSum = 0
    let totalScored = 0
    for (const item of allMerged) {
      if (item.merged.scores && item.merged.scoredCount > 0) {
        weightedSum += item.merged.scores[dimension] * item.merged.scoredCount
        totalScored += item.merged.scoredCount
      }
    }
    if (totalScored > 0) {
      priorMean = weightedSum / totalScored
    }
  }

  const candidates = allMerged
    .filter(
      ({ course }) =>
        collegeFilter === '全部' || course.college === collegeFilter,
    )
    .map(({ course, merged }) => {
      if (dimension === 'reviews') {
        return {
          course,
          effectiveScores: merged.scores,
          effectiveReviewCount: merged.reviewCount,
          metricValue: merged.reviewCount,
          rawScore: merged.scores ? merged.scores.overall : null,
        }
      }
      const raw = merged.scores ? merged.scores[dimension] : null
      const v = merged.scoredCount
      const bayesian =
        raw !== null
          ? (v / (v + BAYESIAN_PRIOR_WEIGHT)) * raw +
            (BAYESIAN_PRIOR_WEIGHT / (v + BAYESIAN_PRIOR_WEIGHT)) * priorMean
          : 0
      return {
        course,
        effectiveScores: merged.scores,
        effectiveReviewCount: merged.reviewCount,
        metricValue: Number(bayesian.toFixed(2)),
        rawScore: raw,
      }
    })

  const active = candidates.filter((c) =>
    dimension === 'reviews'
      ? c.effectiveReviewCount > 0
      : c.effectiveScores !== null,
  )

  active.sort((a, b) => {
    if (b.metricValue !== a.metricValue) return b.metricValue - a.metricValue
    if ((b.rawScore ?? 0) !== (a.rawScore ?? 0)) {
      return (b.rawScore ?? 0) - (a.rawScore ?? 0)
    }
    if (b.effectiveReviewCount !== a.effectiveReviewCount) {
      return b.effectiveReviewCount - a.effectiveReviewCount
    }
    return a.course.title.localeCompare(b.course.title, 'zh-CN')
  })

  return {
    ranked: active.map((item, index) => ({
      rank: index + 1,
      ...item,
    })),
    totalRatedCourses: active.length,
    bayesianPriorMean: Number(priorMean.toFixed(2)),
  }
}

/**
 * 加载「用户评价数排行榜」（仅统计自愿勾选参与排行榜的署名评价；可选合并 Worker 云端实时榜）
 */
export async function loadReviewLeaderboard(): Promise<ReviewLeaderboardData> {
  const agg = new Map<string, { count: number; lastLabel: string }>()
  let totalOptInReviews = 0
  let hasCloudSync = false

  const addEntry = (nickname: string, countDelta: number, label: string) => {
    const clean = nickname.trim()
    if (!clean || clean === '匿名' || clean === '匿名同学') return
    totalOptInReviews += countDelta
    const prev = agg.get(clean)
    if (!prev) {
      agg.set(clean, { count: countDelta, lastLabel: label })
    } else {
      prev.count += countDelta
      if (label) prev.lastLabel = label
    }
  }

  for (const course of publishedCourses) {
    for (const rev of course.reviews) {
      if (rev.author) {
        addEntry(rev.author, 1, rev.term ? `${rev.term} · 已收录` : '已收录评价')
      }
    }
  }

  for (const rec of readLocalPreviews()) {
    if (rec.includeInLeaderboard && rec.nickname) {
      addEntry(rec.nickname, 1, `${rec.term} · 本机预览`)
    }
  }

  const webhookBase = SITE_CONFIG.submission.webhookUrl.trim().replace(/\/+$/, '')
  if (webhookBase && typeof fetch !== 'undefined') {
    try {
      const res = await fetch(`${webhookBase}/leaderboard`, {
        headers: { Accept: 'application/json' },
      })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data?.entries)) {
          hasCloudSync = true
          for (const item of data.entries) {
            const nick = String(item?.nickname || '').trim()
            const cnt = Number(item?.count || 0)
            if (nick && cnt > 0) {
              const existing = agg.get(nick)
              if (!existing) {
                addEntry(nick, cnt, '云端已投稿')
              } else if (cnt > existing.count) {
                addEntry(nick, cnt - existing.count, '云端实时同步')
              }
            }
          }
        }
      }
    } catch {
      // 云端不可达时静默降级为本地与构建数据
    }
  }

  const entries: ReviewLeaderboardEntry[] = Array.from(agg.entries())
    .sort((a, b) => {
      if (b[1].count !== a[1].count) return b[1].count - a[1].count
      return a[0].localeCompare(b[0], 'zh-CN')
    })
    .map(([nickname, meta], index) => ({
      rank: index + 1,
      nickname,
      count: meta.count,
      lastTermOrTime: meta.lastLabel,
    }))

  return {
    entries,
    totalOptInReviews,
    totalContributors: entries.length,
    hasCloudSync,
  }
}

/**
 * 社区概览统计：严格与用户评价数排行榜口径一致（不再混入本机评论默认的「匿名同学」）
 */
export async function loadCommunityOverviewStats(): Promise<CommunityOverviewStats> {
  const courseCount = publishedCourses.length
  const publishedReviews = publishedCourses.reduce(
    (sum, item) => sum + item.reviewCount,
    0,
  )

  const leaderboard = await loadReviewLeaderboard()
  const localPreviewCount = readLocalPreviews().length

  return {
    courseCount,
    reviewCount: publishedReviews + localPreviewCount,
    userCount: leaderboard.totalContributors,
  }
}
