export const INITIAL_TERM = '2026 秋'
export const ACTIVE_TERM: string = '2026 秋'
export const REFERENCE_FIRST_MONDAY = '2026-09-07'

export function parseFirstMonday(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getMonth() === month - 1 && date.getDate() === day && date.getDay() === 1 ? date : null
}
