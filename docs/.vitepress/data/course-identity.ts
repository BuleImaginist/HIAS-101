import type { CourseItem } from './schema'

import { INITIAL_TERM } from './academic-term'
import initial from './initial-courses.json'

const originalByCode = new Map(initial.flatMap(row => row.codes.map(code => [code, row] as const)))

/** Only the frozen first-term catalog can infer a course identity from a section code.
 * Later offerings explicitly name the course they belong to, even when a code is reused. */
export function identifyOffering(term: string, codes: string[], explicit?: unknown) {
  const original = term === INITIAL_TERM ? codes.map(code => originalByCode.get(code)).filter(Boolean) : []
  const courseId = String(explicit ?? original[0]?.courseId ?? '').trim()
  if (!/^[a-zA-Z0-9_-]+$/.test(courseId) || !/^\d{4} [春夏秋冬]$/.test(term)) {
    throw new Error('需指定有效的 courseId 和学期 ' + term + ' ' + codes.join(','))
  }
  if (original.some(record => record?.courseId !== courseId)) throw new Error('班次对应的课程编号不一致 ' + courseId)
  const offeringId = term + ':' + courseId
  return { courseId, offeringId, originalUrl: original[0]?.originalUrl }
}

export function validateOfferings(catalog: CourseItem[]) {
  const offerings = new Set<string>()
  const sections = new Set<string>()
  for (const c of catalog) {
    if (offerings.has(c.offeringId)) throw new Error('重复开课 ' + c.offeringId)
    offerings.add(c.offeringId)
    for (const cls of c.schedules) {
      const section = c.term + ':' + cls.code
      if (!cls.code || sections.has(section)) throw new Error('班次编码为空或冲突 ' + section)
      sections.add(section)
    }
  }
}
