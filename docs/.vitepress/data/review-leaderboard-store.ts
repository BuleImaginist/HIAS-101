import { data as publishedCourses } from './courses.data'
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
  scores: CourseScores | null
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
  scores: CourseScores | null
  gradeBand: GradeBandKey
  tags: string[]
  attendance: string
  grading: string
  takeaways: string
  recommendedFor: string
  nickname: string
  includeInLeaderboard: boolean
}): LocalReviewPreviewRecord | null {
  const record: LocalReviewPreviewRecord = {
    id: `preview-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    courseTitle: params.courseTitle.trim(),
    courseUrl: params.courseUrl,
    college: params.college.trim(),
    collegeShort: params.collegeShort.trim(),
    term: params.term.trim() || '2026 秋',
    teacher: params.teacher.trim().toUpperCase(),
    scores: params.scores ? { ...params.scores } : null,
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

  if (typeof window === 'undefined') return null
  try {
    const current = readLocalPreviews()
    localStorage.setItem(LOCAL_PREVIEWS_KEY, JSON.stringify([...current, record].slice(-100)))
    window.dispatchEvent(new CustomEvent('hias-local-preview-changed'))
    return record
  } catch {
    return null
  }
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
  courseUrl: string,
  baseCount = 0,
): PublishedReview[] {
  return readLocalPreviews()
    .filter((r) => r.courseUrl === courseUrl)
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

  return results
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
  let priorMean = BAYESIAN_FALLBACK_MEAN
  if (dimension !== 'reviews') {
    let weightedSum = 0
    let totalScored = 0
    for (const course of publishedCourses) {
      if (course.scores && course.scoredReviewCount > 0) {
        weightedSum += course.scores[dimension] * course.scoredReviewCount
        totalScored += course.scoredReviewCount
      }
    }
    if (totalScored > 0) {
      priorMean = weightedSum / totalScored
    }
  }

  const candidates = publishedCourses
    .filter(
      (course) =>
        collegeFilter === '全部' || course.college === collegeFilter,
    )
    .map((course) => {
      if (dimension === 'reviews') {
        return {
          course,
          effectiveScores: course.scores,
          effectiveReviewCount: course.reviewCount,
          metricValue: course.reviewCount,
          rawScore: course.scores ? course.scores.overall : null,
        }
      }
      const raw = course.scores ? course.scores[dimension] : null
      const v = course.scoredReviewCount
      const bayesian =
        raw !== null
          ? (v / (v + BAYESIAN_PRIOR_WEIGHT)) * raw +
            (BAYESIAN_PRIOR_WEIGHT / (v + BAYESIAN_PRIOR_WEIGHT)) * priorMean
          : 0
      return {
        course,
        effectiveScores: course.scores,
        effectiveReviewCount: course.reviewCount,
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
 * 加载「用户评价数排行榜」（仅统计自愿勾选参与排行榜的署名评价）
 */
export async function loadReviewLeaderboard(): Promise<ReviewLeaderboardData> {
  const agg = new Map<string, { count: number; lastLabel: string }>()
  let totalOptInReviews = 0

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
  }
}

export function loadCommunityOverviewStats(): CommunityOverviewStats {
  const courseCount = publishedCourses.length
  return {
    courseCount,
    reviewCount: publishedCourses.reduce((sum, course) => sum + course.reviewCount, 0),
    userCount: new Set(publishedCourses.flatMap((course) => course.reviewAuthors)).size,
  }
}
