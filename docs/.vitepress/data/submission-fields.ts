import type { CourseScores } from './schema'

export const scoreKeys = ['overall', 'grading', 'workload', 'gain'] as const

// 收稿和公开 Markdown 都允许一位小数。前端星级控件按整数输入。
export function normalizeScores(input: unknown): CourseScores | null {
  if (input != null && (typeof input !== 'object' || Array.isArray(input))) throw new Error('评分格式错误')
  const fields = (input || {}) as Record<string, unknown>
  const values = scoreKeys.map(k => String(fields[k] ?? '').trim())
  if (values.every(v => !v)) return null
  if (!values.every(v => /^[1-5](?:\.\d)?$/.test(v) && Number(v) <= 5)) {
    throw new Error('四维评分请一并填写 1–5 的数字，最多一位小数。也可全部留空。')
  }
  return Object.fromEntries(scoreKeys.map((key, i) => [key, Number(values[i])])) as unknown as CourseScores
}

export function validTeacher(value: string): boolean {
  return !value || /^[A-Z]+(?:[、,，/ ]+[A-Z]+)*$/.test(value)
}

export function validTerm(value: string): boolean {
  return Boolean(value.trim()) && !/[｜|()（）#<>{}\r\n]/.test(value)
}

export function currentMonth(now = new Date()): string {
  return new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 7)
}

export function validMonth(value: string, now = new Date()): boolean {
  return !value || (/^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value <= currentMonth(now))
}
