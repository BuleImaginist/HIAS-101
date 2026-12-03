import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { createContentLoader, createMarkdownRenderer, resolveConfig } from 'vitepress'
import { formatMarkdownLifeGuide, formatMarkdownReview, formatPlainReview } from '../../docs/.vitepress/data/submit-adapters'
import type { CourseClassSchedule, ReviewSubmissionPayload } from '../../docs/.vitepress/data/schema'

const config = await resolveConfig('docs', 'build', 'production')
const md = await createMarkdownRenderer(config.srcDir, config.markdown, config.site.base, config.logger)
const pages = await createContentLoader('courses/*/*.md', { includeSrc: true }).load()
const rooms = new Map<string, string>()
const key = (code: unknown, weeks: unknown, slot: unknown) => JSON.stringify([String(code), weeks, slot])

for (const page of pages) {
  const timetable = page.frontmatter.schedules as CourseClassSchedule[] | undefined
  if (!timetable?.length) continue
  const text = page.src?.split('\n').find((line) => line.includes('**上课时间与教室**')) || ''
  for (const group of timetable) {
    for (const { weeks, slot, room } of group.sessions) {
      const id = key(group.code, weeks, slot)
      assert(!rooms.has(id), page.url + ' 课次重复 ' + id)
      const time = weeks + ' ' + slot
      assert(text.includes(time + '（' + room + '）') || text.includes(time + '@' + room),
        page.url + ' 正文与排课资料的时间或教室不一致 ' + time + ' ' + room)
      rooms.set(id, room)
    }
  }
}
assert(rooms.size > 0, '未读取到排课')

const sourceDir = process.argv[2]
if (sourceDir) {
  // 原表只在维护者本机读取。CI 使用仓库里的公开课程文件。
  const { default: readWorkbook } = await import('read-excel-file/node')
  const seen = new Set<string>()
  const files = (await readdir(sourceDir)).filter((name) => name.endsWith('.xlsx') && !name.startsWith('~$'))
  for (const file of files) {
    for (const sheet of await readWorkbook(path.join(sourceDir, file))) {
      for (const [index, row] of sheet.data.slice(1).entries()) {
        const id = key(row[2], row[11], row[12])
        const location = file + ' / ' + sheet.sheet + ' 第 ' + (index + 2) + ' 行'
        assert(!seen.has(id), location + ' 包含重复课次 ' + id)
        assert.equal(rooms.get(id), row[13], location + ' 教室不同 ' + id)
        seen.add(id)
      }
    }
  }
  assert.equal(seen.size, rooms.size, '原表与网页的课次数不同')
  console.log(files.length + ' 份原表与 ' + seen.size + ' 条网页排课一致')
}

const { parseStructuredReviews } = await import('../../docs/.vitepress/data/courses.data')
const meta = { courseTitle: '格式检查', courseUrl: '/courses/sample', college: '', collegeShort: '' }
const review: ReviewSubmissionPayload = {
  mode: 'append', courseTitle: meta.courseTitle, college: '', courseType: '', credits: '',
  teacher: '', term: '2026 秋', scores: null, gradeBand: '', tags: [],
  attendanceAndWorkload: '', examAndGrading: '', takeawaysAndTips: '这是一段用于格式检查的文字。',
  recommendedFor: '', nickname: '测试署名', includeInLeaderboard: false,
}
const anonymous = formatMarkdownReview(review, 'r-check-anon')
const scores = { overall: 4, grading: 3, workload: 2, gain: 5 }
const signed = formatMarkdownReview({ ...review, scores, includeInLeaderboard: true }, 'r-check-signed')
const reviews = parseStructuredReviews(anonymous + '\n\n' + signed, meta)
assert.equal(reviews.length, 2)
assert.deepEqual(reviews.map((r) => [r.author, r.scores]), [['', null], ['测试署名', scores]])
assert.equal(reviews[0].id, meta.courseUrl + '::r-check-anon')
assert(!formatPlainReview(review).includes(review.nickname))
const renderSearch = config.site.themeConfig.search.options._render
const searchFields = await renderSearch(
  '---\ntitle: 检索检查\ncollege: 学院字段\nsummary: SummaryPrivate\nteachers: [TeacherPrivate]\n---\n# 检索检查\n\n### 评价 1\n\nBodyPrivate',
  { relativePath: 'courses/sample/检索检查.md' }, md,
)
assert(searchFields.includes('检索检查') && searchFields.includes('学院字段'))
assert(!/SummaryPrivate|TeacherPrivate|BodyPrivate/.test(searchFields), '课程检索收录了自由文本或教师字段')

const guide = { mode: 'new' as const, title: '测试: 办理流程', logistics: '#窗口', details: '办理前请先确认材料。', nickname: '署名: 示例' }
for (const month of ['', '2026-10']) {
  const env: { frontmatter?: Record<string, unknown> } = {}
  md.render(formatMarkdownLifeGuide({ ...guide, verifiedMonth: month }), env)
  assert.equal(env.frontmatter?.title, guide.title)
  assert.equal(env.frontmatter?.lastVerified, month || undefined)
  assert.deepEqual(env.frontmatter?.contributors, [guide.nickname])
}
console.log(rooms.size + ' 条排课与正文相符，署名和不署名评价、指南日期与格式检查通过')
