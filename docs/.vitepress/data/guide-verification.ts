import { currentMonth } from './submission-fields'

/** 核验日期由投稿人填写，变更提示由编辑依据原文维护。 */
export function isVerificationStale(month: string, reviewNote: string, now = new Date()): boolean {
  if (reviewNote) return true
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return true
  const [year, number] = month.split('-').map(Number)
  const [y, m] = currentMonth(now).split('-').map(Number)
  const age = (y - year) * 12 + m - number
  return age < 0 || age >= 12
}

export function verificationLabel(month: string, reviewNote: string, now = new Date()): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return reviewNote ? '实测月份待核实。' + reviewNote : '实测月份待核实'
  }
  const [year, number] = month.split('-').map(Number)
  const [y, m] = currentMonth(now).split('-').map(Number)
  const age = (y - year) * 12 + m - number
  if (age < 0) return '实测月份在未来，待核实。' + reviewNote
  const status = reviewNote || (age >= 12 ? '距上次实测已满一年，待复核' : '')
  return month + ' 实测' + (status ? '。' + status : '')
}
