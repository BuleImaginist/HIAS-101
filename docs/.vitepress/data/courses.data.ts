import { identifyOffering, validateOfferings } from './course-identity'
import { normalizeScores, validTeacher } from './submission-fields'
import { createContentLoader } from 'vitepress'
import type {
  CourseClassSchedule,
  CourseItem,
  CourseScores,
  PublishedReview,
} from './schema'
import { getCollegeShortName } from './site-config'

type FullCourse = Omit<CourseItem, 'reviews'> & { reviews: PublishedReview[] }
declare const data: FullCourse[]
export { data }

function stripNumericPrefix(segment: string): string {
  const stripped = segment.replace(/^\d+[-_.\s]+/, '').trim()
  return stripped || segment
}

/**
 * 确定性 32 位短哈希（FNV-1a），用于生成不随顺序变化的稳定评价 ID
 */
function stableShortHash(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

function parseInlineScores(line: string): CourseScores | null {
  const m = line.match(
    /综合\s*([0-5](?:\.\d)?)\s*\/5[\s｜|]+给分\s*([0-5](?:\.\d)?)\s*\/5[\s｜|]+轻松(?:度)?\s*([0-5](?:\.\d)?)\s*\/5[\s｜|]+收获\s*([0-5](?:\.\d)?)\s*\/5/,
  )
  if (!m) return null
  return normalizeScores({
    overall: Number(m[1]),
    grading: Number(m[2]),
    workload: Number(m[3]),
    gain: Number(m[4]),
  })
}

function extractH1(src: string): string {
  const match = src.match(/^#\s+(.+)$/m)
  return match ? match[1].trim() : ''
}

function extractField(block: string, labels: string[]): string {
  const lines = block.replace(/\r\n/g, '\n').split('\n')
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`^-\\s*\\*\\*${escaped}\\*\\*[：:]\\s*(.*)$`)
    for (let i = 0; i < lines.length; i++) {
      const match = lines[i].match(re)
      if (!match) continue
      const inlineVal = match[1].trim()
      if (inlineVal) return inlineVal
      // 支持缩进多行富文本内容（如带小标题或编号列表的评价）
      const extra: string[] = []
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j]
        if (/^-\s*\*\*/.test(nextLine) || /^#{1,3}\s+/.test(nextLine)) break
        if (!nextLine.trim()) {
          if (extra.length > 0) extra.push('')
          continue
        }
        if (/^\s{2,}/.test(nextLine)) {
          extra.push(nextLine.replace(/^\s{2}/, ''))
        } else {
          break
        }
      }
      const joined = extra.join('\n').trim()
      if (joined) return joined
    }
  }
  return ''
}

function cleanAuthor(rawName: string): string {
  const clean = rawName.trim()
  if (
    !clean ||
    clean === '匿名' ||
    clean === '匿名同学' ||
    clean.includes('不参与') ||
    clean.includes('不计入')
  ) {
    return ''
  }
  return clean
}

function parseSchedules(raw: unknown): CourseClassSchedule[] {
  if (!Array.isArray(raw)) return []
  const list: CourseClassSchedule[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const rawSessions = Array.isArray(rec.sessions) ? rec.sessions : []
    const sessions = rawSessions
      .filter((s) => s && typeof s === 'object')
      .map((s) => {
        const sr = s as Record<string, unknown>
        return {
          weeks: String(sr.weeks || '').trim(),
          slot: String(sr.slot || '').trim(),
          room: String(sr.room || '').trim(),
        }
      })
      .filter((s) => s.weeks || s.slot)

    list.push({
      className: String(rec.className || '主班').trim(),
      code: String(rec.code || '').trim(),
      capacity: Number(rec.capacity || 0),
      enrolled: Number(rec.enrolled || 0),
      sessions,
    })
  }
  return list
}

export function parseStructuredReviews(
  src: string,
  meta: {
    courseTitle: string
    courseUrl: string
    reviewNamespace?: string
    college: string
    collegeShort: string
  },
): PublishedReview[] {
  const withoutFm = src.replace(/^---[\s\S]*?---\s*/, '')
  const headingRegex = /^###[ \t]+(评价[ \t]*(?:(?:\d+|N)\b[^\n]*|[（(][^\n]*))$/gm
  const matches = Array.from(withoutFm.matchAll(headingRegex))
  if (matches.length === 0) return []

  const results: PublishedReview[] = []
  const usedIds = new Set<string>()
  const normalizedCourseUrl = decodeURIComponent(meta.reviewNamespace || meta.courseUrl).replace(/\.html$/, '')

  for (let i = 0; i < matches.length; i++) {
    const curr = matches[i]
    const heading = curr[1].trim()
    const startIdx = (curr.index ?? 0) + curr[0].length
    const nextHeadingIdx =
      i + 1 < matches.length ? (matches[i + 1].index ?? withoutFm.length) : withoutFm.length
    let slice = withoutFm.slice(startIdx, nextHeadingIdx)
    const nextH2 = slice.search(/^##\s+/m)
    if (nextH2 >= 0) {
      slice = slice.slice(0, nextH2)
    }

    const paren = heading.match(/[（(]([^）)]+)[）)]/)
    let term = ''
    let teacher = ''
    if (paren) {
      const parts = paren[1].split(/[｜|]/).map((s) => s.trim())
      term = parts[0] || ''
      teacher = parts[1] || ''
      if (parts.length > 2 || !validTeacher(teacher)) {
        throw new Error('授课教师请仅填写大写拼音首字母 ' + meta.courseUrl)
      }
    }

    const explicitIdMatch = slice.match(/<!--\s*review-id:\s*([a-zA-Z0-9_-]+)\s*-->/)
    const explicitIdField = extractField(slice, ['评价编号', 'reviewId'])
    const author = cleanAuthor(extractField(slice, ['评价署名', '署名']))
    const scoreLine = extractField(slice, ['评分参考', '评分'])
    const scores = scoreLine ? parseInlineScores(scoreLine) : null
    if (scoreLine && !scores) throw new Error('评分格式不完整 ' + meta.courseUrl)
    const tagsRaw = extractField(slice, ['印象标签', '课程标签', '标签'])
    const tags = tagsRaw
      ? Array.from(tagsRaw.matchAll(/#([^\s`#]+)/g)).map((m) => m[1].trim())
      : []

    const attendance = extractField(slice, ['考勤与平时任务', '考勤方式'])
    const grading = extractField(slice, ['考核与给分体验', '考核方式', '给分体验'])
    const takeaways = extractField(slice, ['课程收获与避雷建议', '课程收获与建议'])
    const recommendedFor = extractField(slice, ['推荐人群'])

    const fingerprintSeed = [
      term,
      teacher,
      author,
      takeaways.slice(0, 48),
      grading.slice(0, 24),
    ].join('|')
    const baseKey =
      explicitIdMatch?.[1] ||
      explicitIdField ||
      `r-${stableShortHash(fingerprintSeed || `idx-${i + 1}`)}`

    const stableId = `${normalizedCourseUrl}::${baseKey}`
    if (usedIds.has(stableId)) throw new Error('评价编号重复，请分配唯一 review-id ' + stableId)
    usedIds.add(stableId)

    results.push({
      id: stableId,
      courseTitle: meta.courseTitle,
      courseUrl: meta.courseUrl,
      college: meta.college,
      collegeShort: meta.collegeShort,
      reviewIndex: i + 1,
      heading,
      term,
      teacher,
      author,
      scores,
      tags,
      attendance,
      grading,
      takeaways,
      recommendedFor,
    })
  }

  return results
}

function aggregateScores(
  reviews: PublishedReview[],
): { scores: CourseScores | null; scoredCount: number } {
  const withScores = reviews.filter((r) => r.scores !== null)
  if (withScores.length === 0) {
    return { scores: null, scoredCount: 0 }
  }
  const sum = { overall: 0, grading: 0, workload: 0, gain: 0 }
  for (const r of withScores) {
    sum.overall += r.scores!.overall
    sum.grading += r.scores!.grading
    sum.workload += r.scores!.workload
    sum.gain += r.scores!.gain
  }
  const n = withScores.length
  return {
    scores: {
      overall: Number((sum.overall / n).toFixed(1)),
      grading: Number((sum.grading / n).toFixed(1)),
      workload: Number((sum.workload / n).toFixed(1)),
      gain: Number((sum.gain / n).toFixed(1)),
    },
    scoredCount: n,
  }
}

function extractFallbackSummary(src: string): string {
  const withoutFrontmatter = src.replace(/^---[\s\S]*?---\s*/, '')
  const lines = withoutFrontmatter
    .split('\n')
    .map((line) => line.trim())
    .filter(
      (line) =>
        line &&
        !line.startsWith('#') &&
        !line.startsWith('>') &&
        !line.startsWith(':::') &&
        !line.startsWith('<!--') &&
        !line.startsWith('- **'),
    )
  return (lines[0] || '').slice(0, 72)
}

export default createContentLoader('courses/**/*.md', {
  includeSrc: true,
  transform(rawData): FullCourse[] {
    const items: FullCourse[] = []

    for (const page of rawData) {
      const normalizedUrl = decodeURIComponent(page.url)
      const segments = normalizedUrl.split('/').filter(Boolean)
      const fileSegment = segments[segments.length - 1] || ''
      const lowerFile = fileSegment.toLowerCase()

      if (
        lowerFile === 'readme' ||
        lowerFile === 'readme.html' ||
        lowerFile === 'index' ||
        lowerFile === 'index.html' ||
        normalizedUrl.endsWith('/') ||
        page.frontmatter?.isCourse === false
      ) {
        continue
      }

      const folderSegment = segments[1] || ''
      const orderMatch = folderSegment.match(/^(\d+)/)
      const folderOrder = orderMatch ? orderMatch[1] : '99'
      const inferredCollege = stripNumericPrefix(folderSegment)
      const src = page.src || ''

      const college = String(page.frontmatter?.college || inferredCollege)
      const collegeShort = getCollegeShortName(college)
      const title = String(
        page.frontmatter?.title ||
          extractH1(src) ||
          fileSegment.replace(/\.html$/i, ''),
      )

      const rawTeachers = page.frontmatter?.teachers
      const teachers = Array.isArray(rawTeachers)
        ? rawTeachers.map((t) => String(t).trim()).filter(Boolean)
        : typeof rawTeachers === 'string'
          ? rawTeachers
              .split(/[、,，/]/)
              .map((t) => t.trim())
              .filter(Boolean)
          : []

      if (teachers.some(name => !/^[A-Z]+$/.test(name))) {
        throw new Error('请核对课程页教师代号 ' + page.url)
      }
      const rawInstitutes = page.frontmatter?.institutes
      const institutes = Array.isArray(rawInstitutes)
        ? rawInstitutes.map((inst) => String(inst).trim()).filter(Boolean)
        : []

      const schedules = parseSchedules(page.frontmatter?.schedules)

      const term = String(page.frontmatter.term || '').trim()
      const identity = identifyOffering(term, schedules.map(s => s.code), page.frontmatter.courseId)
      const reviews = parseStructuredReviews(src, {
        reviewNamespace: identity.originalUrl || identity.offeringId,
        courseTitle: title,
        courseUrl: page.url,
        college,
        collegeShort,
      })

      const studentTags = [...new Set(reviews.flatMap((review) => review.tags))]

      const reviewCount = reviews.length

      const reviewAuthors = reviews
        .map((r) => r.author)
        .filter((a): a is string => Boolean(a))

      const { scores, scoredCount } = aggregateScores(
        reviews,
      )

      items.push({
        ...identity,
        url: page.url,
        title,
        college,
        collegeShort,
        courseType: String(page.frontmatter?.courseType || '选修课程'),
        level: String(page.frontmatter?.level || '硕博通用课程'),
        credits: String(page.frontmatter?.credits || ''),
        creditNum: Number(page.frontmatter?.creditNum || 0),
        hoursNum: Number(page.frontmatter?.hoursNum || 0),
        teachMode: String(page.frontmatter?.teachMode || '课堂讲授'),
        examMode: String(page.frontmatter?.examMode || '见教学大纲'),
        term,
        capacity: Number(page.frontmatter?.capacity || 0),
        enrolled: Number(page.frontmatter?.enrolled || 0),
        hasTeamTeachers: Boolean(page.frontmatter?.hasTeamTeachers),
        teachers,
        institutes,
        schedules,
        scores,
        tags: studentTags,
        summary: String(
          page.frontmatter?.summary || extractFallbackSummary(src),
        ),
        reviewCount,
        scoredReviewCount: scoredCount,
        latestReviewDate: [...src.matchAll(/<!--\s*accepted-on:\s*(\d{4}-\d{2}-\d{2})\s*-->/g)]
          .map(m => m[1]).sort().at(-1) || '',
        reviewAuthors,
        reviews,
        folderOrder,
        updatedAt: String(page.frontmatter?.updatedAt || '2026-11-28'),
      })
    }

    validateOfferings(items)
    return items.sort((a, b) => {
      if (a.folderOrder !== b.folderOrder) {
        return a.folderOrder.localeCompare(b.folderOrder, 'zh-CN', {
          numeric: true,
        })
      }
      if (b.reviewCount !== a.reviewCount) {
        return b.reviewCount - a.reviewCount
      }
      return a.title.localeCompare(b.title, 'zh-CN')
    })
  },
})
