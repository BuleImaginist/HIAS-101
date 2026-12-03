import { ACTIVE_TERM } from './academic-term'
import type { CourseClassSchedule, CourseItem } from './schema'

export interface PlannedCourseEntry {
  courseUrl: string
  courseTitle: string
  classCode: string
  addedAt: string
}

export interface ParsedSessionSlot {
  courseTitle: string
  courseUrl: string
  collegeShort: string
  courseType: string
  className: string
  classCode: string
  weeksRaw: string
  weeks: number[]
  day: number // 1=周一 .. 7=周日
  startPeriod: number // 1..13
  endPeriod: number // 1..13
  room: string
  color: string
}

export interface ScheduleConflict {
  id: string
  day: number
  overlapPeriods: [number, number]
  overlapWeeks: number[]
  courseA: string
  courseB: string
}

const LEGACY_KEY = 'hias-mock-schedule-v1'
const STORAGE_KEY = `hias-mock-schedule-v2:${ACTIVE_TERM}`
export const SCHEDULE_CHANGED_EVENT = 'hias-schedule-changed'

const DAY_MAP: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  日: 7,
  天: 7,
}

export const DAY_LABELS = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日']

const PALETTE = [
  '#2563eb',
  '#0d9488',
  '#6366f1',
  '#d97706',
  '#db2777',
  '#059669',
  '#7c3aed',
  '#ea580c',
  '#0284c7',
  '#e11d48',
]

export function parseWeeksString(weeksStr: string): number[] {
  if (!weeksStr) return []
  const cleaned = weeksStr.replace(/[第周\s]/g, '')
  const set = new Set<number>()
  for (const part of cleaned.split(/[,，、;；]/)) {
    const seg = part.trim()
    if (!seg) continue
    const range = seg.match(/^(\d+)-(\d+)$/)
    if (range) {
      const a = Number(range[1])
      const b = Number(range[2])
      for (let w = Math.min(a, b); w <= Math.max(a, b); w++) {
        set.add(w)
      }
    } else if (/^\d+$/.test(seg)) {
      set.add(Number(seg))
    }
  }
  return Array.from(set).sort((a, b) => a - b)
}

export function parseTimeSlot(
  slotStr: string,
): { day: number; startPeriod: number; endPeriod: number } | null {
  if (!slotStr) return null
  const m = slotStr.match(/周([一二三四五六日天])\s*[（(](\d+)(?:-(\d+))?[）)]/)
  if (!m) return null
  const day = DAY_MAP[m[1]]
  const startPeriod = Number(m[2])
  const endPeriod = m[3] ? Number(m[3]) : startPeriod
  if (!day || Number.isNaN(startPeriod) || Number.isNaN(endPeriod)) return null
  return {
    day,
    startPeriod: Math.min(startPeriod, endPeriod),
    endPeriod: Math.max(startPeriod, endPeriod),
  }
}

export function formatWeeksCompact(weeks: number[]): string {
  if (weeks.length === 0) return ''
  const sorted = [...weeks].sort((a, b) => a - b)
  const ranges: string[] = []
  let start = sorted[0]
  let prev = sorted[0]
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i]
    } else {
      ranges.push(start === prev ? `${start}` : `${start}-${prev}`)
      start = sorted[i]
      prev = sorted[i]
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`)
  return `第${ranges.join(',')}周`
}

export function loadPlannedCourses(): PlannedCourseEntry[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? (ACTIVE_TERM === '2026 秋' ? localStorage.getItem(LEGACY_KEY) : null)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (x) => x && typeof x.courseTitle === 'string' && typeof x.courseUrl === 'string',
    )
  } catch {
    return []
  }
}

function savePlannedCourses(list: PlannedCourseEntry[]): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
    window.dispatchEvent(new CustomEvent(SCHEDULE_CHANGED_EVENT))
  } catch {
    // ignore storage errors
  }
}

export function isCoursePlanned(
  list: PlannedCourseEntry[],
  courseUrl: string,
): boolean {
  return list.some((item) => item.courseUrl === courseUrl)
}

export function togglePlannedCourse(
  course: CourseItem,
  preferredClassCode?: string,
): { added: boolean; list: PlannedCourseEntry[] } {
  const current = loadPlannedCourses()
  const idx = current.findIndex((c) => c.courseUrl === course.url)
  if (idx >= 0) {
    const next = current.filter((_, i) => i !== idx)
    savePlannedCourses(next)
    return { added: false, list: next }
  }
  const defaultCode =
    preferredClassCode || course.schedules[0]?.code || course.title
  const next: PlannedCourseEntry[] = [
    ...current,
    {
      courseUrl: course.url,
      courseTitle: course.title,
      classCode: defaultCode,
      addedAt: new Date().toISOString(),
    },
  ]
  savePlannedCourses(next)
  return { added: true, list: next }
}

export function updatePlannedCourseClass(
  courseUrl: string,
  classCode: string,
): PlannedCourseEntry[] {
  const next = loadPlannedCourses().map((item) =>
    item.courseUrl === courseUrl ? { ...item, classCode } : item,
  )
  savePlannedCourses(next)
  return next
}

export function removePlannedCourse(courseUrl: string): PlannedCourseEntry[] {
  const next = loadPlannedCourses().filter((item) => item.courseUrl !== courseUrl)
  savePlannedCourses(next)
  return next
}

export function clearPlannedCourses(): PlannedCourseEntry[] {
  savePlannedCourses([])
  return []
}

export function getSelectedClassSchedule(
  course: CourseItem,
  classCode: string,
): CourseClassSchedule | null {
  return course.schedules.find((c) => c.code === classCode) || null
}

export function buildParsedSlotsAndConflicts(
  planned: PlannedCourseEntry[],
  allCourses: CourseItem[],
): {
  slots: ParsedSessionSlot[]
  conflicts: ScheduleConflict[]
  conflictingCourseUrls: Set<string>
} {
  const courseMap = new Map(allCourses.map((c) => [c.url, c]))
  const slots: ParsedSessionSlot[] = []

  planned.forEach((entry, idx) => {
    const course = courseMap.get(entry.courseUrl)
    if (!course) return
    const cls = getSelectedClassSchedule(course, entry.classCode)
    if (!cls) return
    const color = PALETTE[idx % PALETTE.length]

    for (const sess of cls.sessions) {
      const parsedSlot = parseTimeSlot(sess.slot)
      if (!parsedSlot) continue
      const weeks = parseWeeksString(sess.weeks)
      slots.push({
        courseTitle: course.title,
        courseUrl: course.url,
        collegeShort: course.collegeShort,
        courseType: course.courseType,
        className: cls.className,
        classCode: cls.code,
        weeksRaw: sess.weeks,
        weeks,
        day: parsedSlot.day,
        startPeriod: parsedSlot.startPeriod,
        endPeriod: parsedSlot.endPeriod,
        room: sess.room,
        color,
      })
    }
  })

  const conflicts: ScheduleConflict[] = []
  const conflictingCourseUrls = new Set<string>()
  const conflictsByKey = new Map<string, ScheduleConflict>()

  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i]
      const b = slots[j]
      if (a.courseUrl === b.courseUrl) continue
      if (a.day !== b.day) continue

      const overlapStart = Math.max(a.startPeriod, b.startPeriod)
      const overlapEnd = Math.min(a.endPeriod, b.endPeriod)
      if (overlapStart > overlapEnd) continue

      const weeksB = new Set(b.weeks)
      const overlapWeeks = a.weeks.filter((w) => weeksB.has(w))
      if (overlapWeeks.length === 0 && a.weeks.length > 0 && b.weeks.length > 0) {
        continue
      }

      const pairKey = [a.courseUrl, b.courseUrl].sort().join('::') + `::${a.day}:${overlapStart}-${overlapEnd}`
      const previous = conflictsByKey.get(pairKey)
      if (previous) {
        previous.overlapWeeks = [...new Set([...previous.overlapWeeks, ...overlapWeeks])].sort((x, y) => x - y)
        continue
      }

      conflictingCourseUrls.add(a.courseUrl)
      conflictingCourseUrls.add(b.courseUrl)
      const conflict = {
        id: pairKey,
        day: a.day,
        overlapPeriods: [overlapStart, overlapEnd] as [number, number],
        overlapWeeks,
        courseA: a.courseTitle,
        courseB: b.courseTitle,
      }
      conflicts.push(conflict)
      conflictsByKey.set(pairKey, conflict)
    }
  }

  return { slots, conflicts, conflictingCourseUrls }
}

/**
 * 导出纯文本课表清单（方便粘贴到笔记/微信核对）
 */
export function exportScheduleAsText(
  planned: PlannedCourseEntry[],
  allCourses: CourseItem[],
): string {
  const courseMap = new Map(allCourses.map((c) => [c.url, c]))
  const lines = [`【HIAS ${ACTIVE_TERM}模拟课表清单】`, '']
  let totalCredits = 0
  let totalHours = 0

  planned.forEach((entry, idx) => {
    const c = courseMap.get(entry.courseUrl)
    if (!c) return
    totalCredits += c.creditNum || 0
    totalHours += c.hoursNum || 0
    const cls = getSelectedClassSchedule(c, entry.classCode)
    const schedText = cls
      ? cls.sessions
          .map((s) => `${s.weeks} ${s.slot}${s.room ? `（${s.room}）` : ''}`)
          .join('；')
      : '待确认时间'
    lines.push(
      `${idx + 1}. ${c.title} [${c.collegeShort} · ${c.courseType} · ${c.credits}]`,
    )
    if (cls && c.schedules.length > 1) {
      lines.push(`   班次：${cls.className}（${cls.code}）`)
    }
    lines.push(`   时间与教室：${schedText}`)
    lines.push(`   考核方式：${c.examMode}`)
  })

  lines.push('')
  lines.push(
    `合计：${planned.length} 门课程 · ${totalCredits.toFixed(1).replace(/\.0$/, '')} 学分 · ${totalHours} 学时`,
  )
  return lines.join('\n')
}
