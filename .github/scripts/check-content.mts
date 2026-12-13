import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { createContentLoader, createMarkdownRenderer, resolveConfig } from 'vitepress'
import { buildPrefilledGitHubIssueUrl, formatMarkdownLifeGuide, formatMarkdownReview, formatPlainReview } from '../../docs/.vitepress/data/submit-adapters'
import type { CourseClassSchedule, ReviewSubmissionPayload } from '../../docs/.vitepress/data/schema'

import ICAL from 'ical.js'
import { ACTIVE_TERM, REFERENCE_FIRST_MONDAY } from '../../docs/.vitepress/data/academic-term'
import { initialTimes, parseTimes } from '../../docs/.vitepress/data/period-times'
import { identifyOffering, validateOfferings } from '../../docs/.vitepress/data/course-identity'
import { normalizeScores, validMonth, validTeacher } from '../../docs/.vitepress/data/submission-fields'
import { reconcileEntries, parseTimeSlot, parseWeeksString, resolvePlan } from '../../docs/.vitepress/data/schedule-store'
import { buildScheduleIcs, formatIcsDateTime, foldIcsLine } from '../../docs/.vitepress/data/schedule-export'
import { isVerificationStale } from '../../docs/.vitepress/data/guide-verification'
import { moderateContent } from '../../docs/.vitepress/data/content-moderation'

const config = await resolveConfig('docs', 'build', 'production')
const md = await createMarkdownRenderer(config.srcDir, config.markdown, config.site.base, config.logger)
const pages = await createContentLoader('courses/*/*.md', { includeSrc: true }).load()
const rooms = new Map<string, string>()
const key = (code: unknown, weeks: unknown, slot: unknown) => JSON.stringify([String(code), weeks, slot])

for (const page of pages) {
  assert(!/(?:成绩区间|gradeBand)\s*[*：:]/i.test(page.src || ''), page.url + ' 不应发布个人成绩区间')
  if (page.frontmatter.term !== ACTIVE_TERM) continue
  const timetable = page.frontmatter.schedules as CourseClassSchedule[] | undefined
  assert(timetable?.length, page.url + ' 未提供排课数据')
  const text = page.src?.split('\n').find((line) => line.includes('**上课时间与教室**')) || ''
  for (const group of timetable) {
    for (const { weeks, slot, room } of group.sessions) {
      assert(parseTimeSlot(slot) && parseWeeksString(weeks).length, page.url + ' 无法解析 ' + weeks + slot)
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

const { default: courseLoader, parseStructuredReviews } = await import('../../docs/.vitepress/data/courses.data')
const meta = { courseTitle: '格式检查', courseUrl: '/courses/sample', college: '', collegeShort: '' }
const review: ReviewSubmissionPayload = {
  mode: 'append', courseTitle: meta.courseTitle, college: '', courseType: '', credits: '',
  teacher: '', term: '2026 秋', scores: null, tags: [],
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

assert.throws(() => parseStructuredReviews(anonymous + '\n\n' + anonymous, meta))
assert.throws(() => parseStructuredReviews(anonymous.replace('2026 秋', '2026 秋｜中文姓名'), meta))
const legacy = { ...review, gradeBand: '95+' }
assert(![formatPlainReview(legacy), formatMarkdownReview(legacy), decodeURIComponent(buildPrefilledGitHubIssueUrl(legacy))].join('').includes('95+'))
assert.equal(parseTimeSlot('周一(1-14)'), null)
assert.deepEqual(parseWeeksString('第1-2,未知周'), [])
assert.equal(resolvePlan([{ courseUrl: '/missing', courseTitle: '', classCode: '', addedAt: '' }], []).invalid.length, 1)
assert(isVerificationStale('2099-01', ''))
assert(!moderateContent('学生邮箱 test@example.com').ok)
assert.equal(formatIcsDateTime(new Date(2026, 8, 7), 8, 30), '20260907T003000Z')
const line = 'DESCRIPTION:' + '中文🗓️'.repeat(40)
const folded = foldIcsLine(line)
assert(folded.split('\r\n').every(part => Buffer.byteLength(part) <= 75))
assert.equal(folded.replace(/\r\n /g, ''), line)

const fullCatalog = await courseLoader.load()
const current = fullCatalog.filter(c => c.term === ACTIVE_TERM)
assert(current.length > 0)
const example = current[0]
const code = example.schedules[0].code
const old = { addedAt: '', courseUrl: example.originalUrl || example.url, courseTitle: example.title, classCode: code }
const renamed = { ...example, title: '改名后的课程', url: '/renamed' }
const migrated = reconcileEntries([old], [renamed])[0]
assert.equal(migrated.courseUrl, renamed.url)
assert.equal(migrated.offeringId, example.offeringId)
assert.equal(resolvePlan([migrated], [renamed]).valid.length, 1)
assert.equal(resolvePlan([migrated], []).invalid.length, 1)
const next = { ...example, term: '2099 春', ...identifyOffering('2099 春', [code], example.courseId) }
assert.notEqual(next.offeringId, example.offeringId)
assert.equal(resolvePlan([migrated], [next]).invalid.length, 1)
assert.throws(() => identifyOffering('2099 春', [code]))
assert.throws(() => validateOfferings([example, renamed]))
validateOfferings([example, next])
assert.throws(() => normalizeScores({ overall: 4 }))
assert(!validTeacher('张同学') && !validMonth('2099-01'))
assert(validMonth('2027-01', new Date('2026-12-31T16:00:00Z')))

const defaults = initialTimes()
const times = parseTimes(defaults)!
assert(times)
assert.equal(parseTimes([{ start: '08:15', end: '23:00' }, ...defaults.slice(1)]), null)
let eventCount = 0
const uids = new Set<string>()
for (const course of current) {
  for (const cls of course.schedules) {
    const entry = { ...old, courseTitle: course.title, courseUrl: course.url, offeringId: course.offeringId, classCode: cls.code }
    const content = buildScheduleIcs([entry], [course], REFERENCE_FIRST_MONDAY, times)
    assert(content, cls.code)
    assert(content.split('\r\n').every(row => Buffer.byteLength(row) <= 75))
    const cal = new ICAL.Component(ICAL.parse(content))
    const events = cal.getAllSubcomponents('vevent').map(component => new ICAL.Event(component))
    const expected = cls.sessions.flatMap(session => {
      const slot = parseTimeSlot(session.slot)!
      return parseWeeksString(session.weeks).map(w => {
        const base = Date.parse(REFERENCE_FIRST_MONDAY + 'T00:00:00+08:00') + ((w - 1) * 7 + slot.day - 1) * 86400000
        const at = ([h, m]: number[]) => base + (h * 60 + m) * 60000
        return [at(times[slot.startPeriod].start), at(times[slot.endPeriod].end), session.room]
      })
    })
    assert.equal(events.length, expected.length)
    for (const [i, event] of events.entries()) {
      assert(!uids.has(event.uid), '日历事件编号重复 ' + event.uid)
      uids.add(event.uid)
      assert.equal(event.summary, course.title)
      assert.deepEqual([event.startDate.toJSDate().getTime(), event.endDate.toJSDate().getTime(), event.location || ''], expected[i], cls.code)
      eventCount++
    }
  }
}
console.log(current.length + ' 门课，' + current.reduce((n,c) => n + c.schedules.length, 0) + ' 个班次，' + eventCount + ' 个日历事件回读匹配')
