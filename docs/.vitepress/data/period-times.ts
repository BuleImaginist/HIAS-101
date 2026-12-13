// 旧版导出的参考作息，尚未核实本学期校区作息。
export type PeriodTimes = Record<number, { start: [number, number]; end: [number, number] }>
const reference: PeriodTimes = {
  1: { start: [8, 30], end: [9, 20] },
  2: { start: [9, 20], end: [10, 10] },
  3: { start: [10, 30], end: [11, 20] },
  4: { start: [11, 20], end: [12, 10] },
  5: { start: [13, 30], end: [14, 20] },
  6: { start: [14, 20], end: [15, 10] },
  7: { start: [15, 30], end: [16, 20] },
  8: { start: [16, 20], end: [17, 10] },
  9: { start: [17, 20], end: [18, 10] },
  10: { start: [19, 0], end: [19, 50] },
  11: { start: [19, 50], end: [20, 40] },
  12: { start: [20, 50], end: [21, 40] },
  13: { start: [21, 40], end: [22, 30] },
}

export function formatTime([h, m]: [number, number]): string {
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0')
}

export function initialTimes() {
  return Object.values(reference).map(t => ({ start: formatTime(t.start), end: formatTime(t.end) }))
}

export function parseTimes(rows: { start: string; end: string }[]): PeriodTimes | null {
  if (!Array.isArray(rows) || rows.length !== 13) return null
  const result: PeriodTimes = {}
  let lastEnd = ''
  for (const [i, row] of rows.entries()) {
    if (!row || ![row.start, row.end].every(t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return null
    if (row.start < lastEnd || row.start >= row.end) return null
    const tuple = (s: string): [number, number] => [Number(s.slice(0, 2)), Number(s.slice(3))]
    result[i+1] = { start: tuple(row.start), end: tuple(row.end) }
    lastEnd = row.end
  }
  return result
}
