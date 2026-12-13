import { ACTIVE_TERM, parseFirstMonday } from './academic-term'
import type { CourseItem } from './schema'
import {
  DAY_LABELS,
  assertExportable,
  resolvePlan,
  buildParsedSlotsAndConflicts,
  exportScheduleAsText,
  getSelectedClassSchedule,
  type ParsedSessionSlot,
  type PlannedCourseEntry,
} from './schedule-store'

import type { PeriodTimes } from './period-times'

export interface PositionedDaySlot {
  slot: ParsedSessionSlot
  colIndex: number
  colCount: number
}

/**
 * 为同一天存在时间重叠的课程自动分配并列子列，避免视觉互相遮挡
 */
export function layoutDaySlots(daySlots: ParsedSessionSlot[]): PositionedDaySlot[] {
  if (daySlots.length === 0) return []
  const sorted = [...daySlots].sort(
    (a, b) => a.startPeriod - b.startPeriod || b.endPeriod - a.endPeriod,
  )

  const clusters: ParsedSessionSlot[][] = []
  let currentCluster: ParsedSessionSlot[] = []
  let clusterEnd = -1

  for (const slot of sorted) {
    if (currentCluster.length === 0 || slot.startPeriod <= clusterEnd) {
      currentCluster.push(slot)
      clusterEnd = Math.max(clusterEnd, slot.endPeriod)
    } else {
      clusters.push(currentCluster)
      currentCluster = [slot]
      clusterEnd = slot.endPeriod
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster)

  const positioned: PositionedDaySlot[] = []
  for (const cluster of clusters) {
    const colEnds: number[] = []
    const assigned: Array<{ slot: ParsedSessionSlot; colIndex: number }> = []
    for (const slot of cluster) {
      let placed = -1
      for (let c = 0; c < colEnds.length; c++) {
        if (colEnds[c] < slot.startPeriod) {
          placed = c
          colEnds[c] = slot.endPeriod
          break
        }
      }
      if (placed === -1) {
        placed = colEnds.length
        colEnds.push(slot.endPeriod)
      }
      assigned.push({ slot, colIndex: placed })
    }
    const colCount = Math.max(1, colEnds.length)
    for (const item of assigned) {
      positioned.push({ ...item, colCount })
    }
  }
  return positioned
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function csvEscape(val: string | number): string {
  const s = String(val ?? '')
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

/**
 * 1. 导出 Excel / WPS 兼容的 UTF-8 BOM CSV 表格
 */
export function downloadScheduleCsv(
  planned: PlannedCourseEntry[],
  allCourses: CourseItem[],
): void {
  assertExportable(planned, allCourses)
  const courseMap = new Map(allCourses.map((c) => [c.url, c]))
  const header = [
    '课程名称',
    '开课单位',
    '课程性质',
    '学分',
    '学时',
    '班次',
    '课程编号',
    '上课时间',
    '教室',
    '考核方式',
  ]
  const rows: string[][] = [header]

  for (const entry of planned) {
    const c = courseMap.get(entry.courseUrl)
    if (!c) continue
    const cls = getSelectedClassSchedule(c, entry.classCode)
    const sessions = cls?.sessions.length ? cls.sessions : [null]
    for (const session of sessions) {
      rows.push([
        c.title, c.college, c.courseType, String(c.creditNum), String(c.hoursNum),
        cls?.className || '', cls?.code || entry.classCode,
        session ? [session.weeks, session.slot].filter(Boolean).join(' ') : '待确认',
        session?.room || '', c.examMode,
      ])
    }
  }

  const csv = '\uFEFF' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  triggerBlobDownload(blob, `HIAS-${ACTIVE_TERM.replace(/\s/g, '')}模拟课表.csv`)
}

/**
 * 2. 导出纯文本清单（.txt）
 */
export function downloadScheduleTxt(
  planned: PlannedCourseEntry[],
  allCourses: CourseItem[],
): void {
  const text = exportScheduleAsText(planned, allCourses)
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  triggerBlobDownload(blob, `HIAS-${ACTIVE_TERM.replace(/\s/g, '')}模拟课表.txt`)
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function formatIcsDateTime(d: Date, hour: number, minute: number): string {
  // 本学期的上课时间为北京时间。使用 UTC，避免导入端依赖时区数据库。
  const ms = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), hour - 8, minute)
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace('.000', '')
}

export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder()
  let bytes = 0
  let folded = ''
  for (const ch of line) {
    const size = encoder.encode(ch).length
    if (bytes + size > 75) {
      folded += '\r\n '
      bytes = 1
    }
    folded += ch
    bytes += size
  }
  return folded
}

function escapeIcsText(s: string): string {
  return (s || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

/**
 * 3. 导出标准 RFC 5545 日历文件（.ics），可导入苹果 / 谷歌 / 手机日历与 WakeUp 课程表
 */
export function buildScheduleIcs(
  planned: PlannedCourseEntry[],
  allCourses: CourseItem[],
  firstMonday: string,
  times: PeriodTimes,
): string | null {
  const termStart = parseFirstMonday(firstMonday)
  if (!termStart || resolvePlan(planned, allCourses).invalid.length) return null
  const { slots } = buildParsedSlotsAndConflicts(planned, allCourses)
  const courseMap = new Map(allCourses.map((c) => [c.url, c]))
  const now = new Date()
  const dtStamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HIAS Survival Guide//Mock Schedule//ZH',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:HIAS ${ACTIVE_TERM}模拟课表`,
    'X-WR-TIMEZONE:Asia/Shanghai',
  ]

  for (const slot of slots) {
    const course = courseMap.get(slot.courseUrl)
    const startT = times[slot.startPeriod]?.start
    const endT = times[slot.endPeriod]?.end
    if (!startT || !endT) return null
    for (const week of slot.weeks) {
      const eventDate = new Date(termStart.getTime())
      eventDate.setDate(termStart.getDate() + (week - 1) * 7 + (slot.day - 1))

      const desc = [
        `${slot.collegeShort} · ${slot.courseType}${course?.credits ? ` · ${course.credits}` : ''}`,
        `第${week}周 ${DAY_LABELS[slot.day]} 第${slot.startPeriod}-${slot.endPeriod}节`,
        slot.className ? `班次：${slot.className}` : '',
        course?.examMode ? `考核：${course.examMode}` : '',
        `第一周周一按 ${firstMonday} 推算，调停课请核对教务通知。`,
      ]
        .filter(Boolean)
        .join('\n')

      lines.push(
        'BEGIN:VEVENT',
        `UID:${encodeURIComponent(course?.term || ACTIVE_TERM)}-${encodeURIComponent(slot.classCode || slot.courseUrl)}-${week}-${slot.day}-${slot.startPeriod}-${slot.endPeriod}@hias-guide`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${formatIcsDateTime(eventDate, startT[0], startT[1])}`,
        `DTEND:${formatIcsDateTime(eventDate, endT[0], endT[1])}`,
        `SUMMARY:${escapeIcsText(slot.courseTitle)}`,
        slot.room ? `LOCATION:${escapeIcsText(slot.room)}` : '',
        `DESCRIPTION:${escapeIcsText(desc)}`,
        'END:VEVENT',
      )
    }
  }

  lines.push('END:VCALENDAR')
  if (!lines.includes('BEGIN:VEVENT')) return null
  return lines.filter(Boolean).map(foldIcsLine).join('\r\n') + '\r\n'
}

export function downloadScheduleIcs(planned: PlannedCourseEntry[], allCourses: CourseItem[],
  firstMonday: string, times: PeriodTimes) {
  const content = buildScheduleIcs(planned, allCourses, firstMonday, times)
  if (!content) return false
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' })
  triggerBlobDownload(blob, `HIAS-${ACTIVE_TERM.replace(/\s/g, '')}模拟课表.ics`)
  return true
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const lines: string[] = []
  let line = ''
  for (const ch of text) {
    const test = line + ch
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      if (lines.length >= maxLines) {
        const last = lines[maxLines - 1]
        lines[maxLines - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : `${last}…`
        return lines
      }
      line = ch
    } else {
      line = test
    }
  }
  if (line) lines.push(line)
  return lines
}

/**
 * 4. 导出 2x 高清周课表 PNG 图片（原生 Canvas 绘制，零第三方库依赖）
 */
export function downloadSchedulePng(
  planned: PlannedCourseEntry[],
  allCourses: CourseItem[],
  times: PeriodTimes,
): Promise<boolean> {
  if (resolvePlan(planned, allCourses).invalid.length) return Promise.resolve(false)
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(false)
      return
    }
    const { slots, conflicts, conflictingCourseUrls } =
      buildParsedSlotsAndConflicts(planned, allCourses)
    const courseMap = new Map(allCourses.map((c) => [c.url, c]))

    let totalCredits = 0
    let totalHours = 0
    const selectedCourses: CourseItem[] = []
    for (const p of planned) {
      const c = courseMap.get(p.courseUrl)
      if (c) {
        selectedCourses.push(c)
        totalCredits += c.creditNum || 0
        totalHours += c.hoursNum || 0
      }
    }

    const scale = 2
    const padX = 36
    const padTop = 34
    const headerH = 74
    const periodColW = 70
    const dayColW = 148
    const tableW = periodColW + dayColW * 7
    const canvasW = tableW + padX * 2
    const dayHeadH = 42
    const rowH = 54
    const tableH = dayHeadH + rowH * 13
    const conflictBarH = conflicts.length > 0 ? 36 : 0
    const footerH = 44
    const canvasH = padTop + headerH + conflictBarH + tableH + footerH + 24

    const canvas = document.createElement('canvas')
    canvas.width = canvasW * scale
    canvas.height = canvasH * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      resolve(false)
      return
    }
    ctx.scale(scale, scale)

    const fontSans =
      '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif'

    // 背景
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, canvasW, canvasH)

    // 顶部标题与汇总
    ctx.fillStyle = '#0f172a'
    ctx.font = `700 24px ${fontSans}`
    ctx.fillText(`HIAS ${ACTIVE_TERM}模拟周课表`, padX, padTop + 26)

    const creditText = totalCredits.toFixed(1).replace(/\.0$/, '')
    ctx.fillStyle = '#475569'
    ctx.font = `500 13.5px ${fontSans}`
    ctx.fillText(
      `已选 ${selectedCourses.length} 门课程 · 合计 ${creditText} 学分 / ${totalHours} 学时 · 仅供参考，以教务系统为准`,
      padX,
      padTop + 52,
    )

    // 右上角日期标记
    const today = new Date()
    const stamp = `导出日期 ${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`
    ctx.fillStyle = '#94a3b8'
    ctx.font = `500 12.5px ${fontSans}`
    const stampW = ctx.measureText(stamp).width
    ctx.fillText(stamp, canvasW - padX - stampW, padTop + 24)

    let tableTop = padTop + headerH

    // 冲突提示条
    if (conflicts.length > 0) {
      drawRoundedRect(ctx, padX, tableTop - 4, tableW, 28, 8)
      ctx.fillStyle = '#fff1f2'
      ctx.fill()
      ctx.strokeStyle = '#fecdd3'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.fillStyle = '#be123c'
      ctx.font = `600 12.5px ${fontSans}`
      ctx.fillText(
        `注意：当前课表存在 ${conflicts.length} 处上课时间重叠（红框标出），选课前请调整班次或课程。`,
        padX + 12,
        tableTop + 14,
      )
      tableTop += conflictBarH
    }

    // 课表主外框
    drawRoundedRect(ctx, padX, tableTop, tableW, tableH, 14)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.strokeStyle = '#cbd5e1'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.save()
    drawRoundedRect(ctx, padX, tableTop, tableW, tableH, 14)
    ctx.clip()

    // 表头背景
    ctx.fillStyle = '#f1f5f9'
    ctx.fillRect(padX, tableTop, tableW, dayHeadH)
    // 节次列背景
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(padX, tableTop + dayHeadH, periodColW, rowH * 13)

    // 表头文字
    ctx.fillStyle = '#334155'
    ctx.font = `700 13.5px ${fontSans}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('节次', padX + periodColW / 2, tableTop + dayHeadH / 2)
    for (let d = 1; d <= 7; d++) {
      const cx = padX + periodColW + (d - 1) * dayColW + dayColW / 2
      ctx.fillText(DAY_LABELS[d], cx, tableTop + dayHeadH / 2)
    }

    // 横向网格与节次编号/时间
    for (let p = 1; p <= 13; p++) {
      const y = tableTop + dayHeadH + (p - 1) * rowH
      ctx.strokeStyle = p === 5 || p === 10 ? '#cbd5e1' : '#e2e8f0'
      ctx.lineWidth = p === 5 || p === 10 ? 1.2 : 0.8
      ctx.beginPath()
      ctx.moveTo(padX, y)
      ctx.lineTo(padX + tableW, y)
      ctx.stroke()

      ctx.fillStyle = '#334155'
      ctx.font = `700 13px ${fontSans}`
      ctx.textAlign = 'center'
      ctx.fillText(`${p}`, padX + periodColW / 2, y + rowH / 2 - 7)

      const pt = times[p]
      if (pt) {
        ctx.fillStyle = '#94a3b8'
        ctx.font = `400 10px ${fontSans}`
        ctx.fillText(
          `${pad2(pt.start[0])}:${pad2(pt.start[1])}`,
          padX + periodColW / 2,
          y + rowH / 2 + 10,
        )
      }
    }

    // 纵向分隔线
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 1
    for (let d = 0; d < 7; d++) {
      const x = padX + periodColW + d * dayColW
      ctx.beginPath()
      ctx.moveTo(x, tableTop)
      ctx.lineTo(x, tableTop + tableH)
      ctx.stroke()
    }

    // 课程卡片绘制
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    for (let d = 1; d <= 7; d++) {
      const daySlots = slots.filter((s) => s.day === d)
      const positioned = layoutDaySlots(daySlots)
      const colLeft = padX + periodColW + (d - 1) * dayColW

      for (const item of positioned) {
        const { slot, colIndex, colCount } = item
        const innerPad = 4
        const subW = (dayColW - innerPad * 2) / colCount
        const cardX = colLeft + innerPad + colIndex * subW
        const cardW = subW - (colCount > 1 ? 2 : 0)
        const cardY = tableTop + dayHeadH + (slot.startPeriod - 1) * rowH + 3
        const cardH = (slot.endPeriod - slot.startPeriod + 1) * rowH - 6
        const isConflict = conflictingCourseUrls.has(slot.courseUrl)

        // 卡片填充
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 8)
        ctx.fillStyle = `${slot.color}1c`
        ctx.fill()
        ctx.strokeStyle = isConflict ? '#e11d48' : `${slot.color}55`
        ctx.lineWidth = isConflict ? 1.6 : 1
        ctx.stroke()

        // 左侧彩色色条
        drawRoundedRect(ctx, cardX, cardY, 4, cardH, 2)
        ctx.fillStyle = isConflict ? '#e11d48' : slot.color
        ctx.fill()

        // 文本区裁剪
        ctx.save()
        drawRoundedRect(ctx, cardX + 6, cardY + 3, cardW - 10, cardH - 6, 4)
        ctx.clip()

        const textX = cardX + 9
        const textMaxW = Math.max(24, cardW - 14)
        const maxTitleLines = cardH >= 96 ? 3 : 2
        ctx.fillStyle = '#0f172a'
        ctx.font = `700 ${colCount > 1 ? 11.5 : 12.5}px ${fontSans}`
        const titleLines = wrapText(ctx, slot.courseTitle, textMaxW, maxTitleLines)
        let curY = cardY + 6
        for (const tl of titleLines) {
          ctx.fillText(tl, textX, curY)
          curY += 16
        }

        ctx.fillStyle = '#475569'
        ctx.font = `500 ${colCount > 1 ? 10 : 11}px ${fontSans}`
        if (slot.weeksRaw && curY + 13 < cardY + cardH) {
          const wkLines = wrapText(ctx, slot.weeksRaw, textMaxW, 1)
          ctx.fillText(wkLines[0], textX, curY + 2)
          curY += 15
        }
        if (slot.room && curY + 13 < cardY + cardH) {
          const rmLines = wrapText(ctx, slot.room, textMaxW, 1)
          ctx.fillText(rmLines[0], textX, curY + 2)
        }

        ctx.restore()
      }
    }

    ctx.restore()

    // 底部水印说明
    ctx.fillStyle = '#94a3b8'
    ctx.font = `500 12px ${fontSans}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      'HIAS 模拟排课 · 时间按导出设置，调停课以教务通知为准',
      padX,
      tableTop + tableH + 24,
    )

    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (blob) {
          triggerBlobDownload(blob, `HIAS-${ACTIVE_TERM.replace(/\s/g, '')}模拟课表.png`)
          resolve(true)
        } else {
          resolve(false)
        }
      }, 'image/png')
    } else {
      const link = document.createElement('a')
      link.href = canvas.toDataURL('image/png')
      link.download = `HIAS-${ACTIVE_TERM.replace(/\s/g, '')}模拟课表.png`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      resolve(true)
    }
  })
}
