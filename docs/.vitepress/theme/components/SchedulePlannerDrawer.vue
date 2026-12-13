<script setup lang="ts">
import { computed, watch, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { data as allCourses } from '../../data/catalog.data'
import {
  DAY_LABELS, STORAGE_ERROR, STORAGE_KEY, resolvePlan, canUndoPlan, forgetUndo, undoPlan,
  SCHEDULE_CHANGED_EVENT,
  buildParsedSlotsAndConflicts,
  clearPlannedCourses,
  exportScheduleAsText,
  formatWeeksCompact,
  getSelectedClassSchedule,
  loadPlannedCourses,
  removePlannedCourse,
  updatePlannedCourseClass,
  type PlannedCourseEntry,
} from '../../data/schedule-store'
import {
  downloadScheduleCsv,
  downloadScheduleIcs,
  downloadSchedulePng,
  downloadScheduleTxt,
  layoutDaySlots,
  type PositionedDaySlot,
} from '../../data/schedule-export'

import { initialTimes, parseTimes } from '../../data/period-times'
import { ACTIVE_TERM, REFERENCE_FIRST_MONDAY, parseFirstMonday } from '../../data/academic-term'

const firstMonday = ref(REFERENCE_FIRST_MONDAY)
const periods = ref(initialTimes())
const times = computed(() => parseTimes(periods.value))
const timeKey = 'hias-periods-v1:' + ACTIVE_TERM
const calendarChanged = computed(() => firstMonday.value !== REFERENCE_FIRST_MONDAY ||
  JSON.stringify(periods.value) !== JSON.stringify(initialTimes()))
function restoreTimes() {
  firstMonday.value = REFERENCE_FIRST_MONDAY
  periods.value = initialTimes()
}
function saveTimes() {
  if (!times.value || !parseFirstMonday(firstMonday.value)) return
  try {
    localStorage.setItem(timeKey, JSON.stringify({ monday: firstMonday.value, rows: periods.value }))
    showHint('已为本学期保存作息')
  } catch {
    showHint('作息未保存，本次仍可导出')
  }
}
const isOpen = ref(false)
const exportMenuOpen = ref(false)
const exportWrapRef = ref<HTMLElement | null>(null)
const planned = ref<PlannedCourseEntry[]>([])
const actionHint = ref('')

const courseMap = new Map(allCourses.map((c) => [c.url, c]))
const PERIODS = Array.from({ length: 13 }, (_, i) => i + 1)
const DAYS = [1, 2, 3, 4, 5, 6, 7]

let hintTimer: number | null = null
function showHint(msg: string) {
  actionHint.value = msg
  if (typeof window !== 'undefined') {
    if (hintTimer !== null) window.clearTimeout(hintTimer)
    hintTimer = window.setTimeout(() => {
      actionHint.value = ''
    }, 3200)
  }
}

const dialog = ref<HTMLElement>()
const canUndo = ref(false)
const backup = ref('')
const week = ref(0)
let opener: HTMLElement | null = null
let previousOverflow = ''

function restoreFocus() {
  document.body.style.overflow = previousOverflow
  opener?.focus()
  opener = null
}

watch(isOpen, async (open) => {
  exportMenuOpen.value = false
  backup.value = ''
  if (!open) return restoreFocus()
  opener = document.activeElement as HTMLElement
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  await nextTick()
  dialog.value?.querySelector<HTMLElement>('.close-btn')?.focus()
})

function storageChanged(e: StorageEvent) {
  if (e.key && e.key !== STORAGE_KEY) return
  forgetUndo()
  window.dispatchEvent(new CustomEvent(SCHEDULE_CHANGED_EVENT))
}

function storageFailed() {
  showHint('浏览器无法保存课表，本次更改未生效。')
}

function refresh() {
  canUndo.value = canUndoPlan()
  backup.value = ''
  planned.value = loadPlannedCourses(allCourses)
}

function handleKeydown(e: KeyboardEvent) {
  if (!isOpen.value) return
  if (e.key === 'Tab' && dialog.value) {
    const items = Array.from(dialog.value.querySelectorAll<HTMLElement>('button, input, a[href], select, textarea, summary'))
      .filter(el => !el.matches(':disabled') && el.getClientRects().length)
    const first = items[0], last = items[items.length - 1]
    if (!dialog.value.contains(document.activeElement) || document.activeElement === (e.shiftKey ? first : last)) {
      e.preventDefault()
      ;(e.shiftKey ? last : first)?.focus()
    }
  }
  if (e.key === 'Escape') {
    if (exportMenuOpen.value) {
      exportMenuOpen.value = false
      exportWrapRef.value?.querySelector('button')?.focus()
    } else if (isOpen.value) {
      isOpen.value = false
    }
  }
}

function handleOutsideClick(e: MouseEvent) {
  if (
    exportMenuOpen.value &&
    exportWrapRef.value &&
    !exportWrapRef.value.contains(e.target as Node)
  ) {
    exportMenuOpen.value = false
  }
}

onMounted(() => {
  try {
    const saved = JSON.parse(localStorage.getItem(timeKey) || 'null')
    if (saved && typeof saved.monday === 'string' && parseFirstMonday(saved.monday) && parseTimes(saved.rows)) {
      firstMonday.value = saved.monday
      periods.value = saved.rows
    }
  } catch { /* 仍可手动调整。 */ }
  refresh()
  if (typeof window !== 'undefined') {
    window.addEventListener(SCHEDULE_CHANGED_EVENT, refresh)
    window.addEventListener('storage', storageChanged)
    window.addEventListener(STORAGE_ERROR, storageFailed)
    window.addEventListener('keydown', handleKeydown)
    document.addEventListener('click', handleOutsideClick)
  }
})

onBeforeUnmount(() => {
  if (isOpen.value) restoreFocus()
  if (typeof window !== 'undefined') {
    window.removeEventListener(SCHEDULE_CHANGED_EVENT, refresh)
    window.removeEventListener('storage', storageChanged)
    window.removeEventListener(STORAGE_ERROR, storageFailed)
    window.removeEventListener('keydown', handleKeydown)
    document.removeEventListener('click', handleOutsideClick)
    if (hintTimer !== null) window.clearTimeout(hintTimer)
  }
})

const resolved = computed(() => resolvePlan(planned.value, allCourses))
const invalid = computed(() => resolved.value.invalid)
const validDetails = computed(() => resolved.value.valid.map(entry => ({ course: courseMap.get(entry.courseUrl)! })))
const plannedDetails = computed(() =>
  planned.value
    .map((entry) => {
      const course = courseMap.get(entry.courseUrl)
      if (!course) return null
      const selectedClass = getSelectedClassSchedule(course, entry.classCode)
      return { entry, course, selectedClass }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null),
)

const totalCredits = computed(() =>
  validDetails.value.reduce((s, d) => s + (d.course.creditNum || 0), 0),
)
const totalHours = computed(() =>
  validDetails.value.reduce((s, d) => s + (d.course.hoursNum || 0), 0),
)

const typeBreakdown = computed(() => {
  const map: Record<string, number> = {}
  for (const d of validDetails.value) {
    map[d.course.courseType] =
      (map[d.course.courseType] || 0) + (d.course.creditNum || 0)
  }
  return Object.entries(map)
})

const scheduleAnalysis = computed(() =>
  buildParsedSlotsAndConflicts(planned.value, allCourses),
)

const weeks = computed(() => [...new Set(scheduleAnalysis.value.slots.flatMap(s => s.weeks))].sort((a, b) => a - b))
watch(weeks, list => { if (!list.includes(week.value)) week.value = 0 })
const conflicts = computed(() => scheduleAnalysis.value.conflicts.filter(c => !week.value || c.overlapWeeks.includes(week.value)))
function conflictsWithClass(url: string, code: string) {
  const test = planned.value.map(e => e.courseUrl === url ? { ...e, classCode: code } : e)
  return buildParsedSlotsAndConflicts(test, allCourses).conflictingCourseUrls.has(url)
}
function overlaps({ slot }: PositionedDaySlot) {
  return conflicts.value.some(c => c.urls.includes(slot.courseUrl) && c.day === slot.day &&
    c.overlapPeriods[0] <= slot.endPeriod && c.overlapPeriods[1] >= slot.startPeriod &&
    slot.weeks.some(w => c.overlapWeeks.includes(w) && (!week.value || w === week.value)))
}
const conflictingUrls = computed(
  () => scheduleAnalysis.value.conflictingCourseUrls,
)

function positionedSlotsForDay(day: number): PositionedDaySlot[] {
  return layoutDaySlots(
    scheduleAnalysis.value.slots.filter((s) => s.day === day && (!week.value || s.weeks.includes(week.value))),
  )
}

function slotStyle(item: PositionedDaySlot): Record<string, string> {
  const { slot, colIndex, colCount } = item
  const rowHeight = 40
  const top = (slot.startPeriod - 1) * rowHeight + 2
  const height = (slot.endPeriod - slot.startPeriod + 1) * rowHeight - 4
  const widthPct = 100 / colCount
  const leftPct = colIndex * widthPct
  return {
    top: `${top}px`,
    height: `${height}px`,
    left: `calc(${leftPct}% + 3px)`,
    width: `calc(${widthPct}% - 6px)`,
    borderLeftColor: slot.color,
    backgroundColor: `${slot.color}1a`,
  }
}

function handleClassChange(courseUrl: string, code: string) {
  planned.value = updatePlannedCourseClass(courseUrl, code, allCourses)
}

function handleRemove(courseUrl: string) {
  planned.value = removePlannedCourse(courseUrl, allCourses)
}

function handleClear() {
  exportMenuOpen.value = false
  planned.value = clearPlannedCourses()
}

async function handleExportPng() {
  exportMenuOpen.value = false
  if (!times.value) return
  const ok = await downloadSchedulePng(planned.value, allCourses, times.value)
  showHint(ok ? '已下载高清课表图 (.png)' : '导出图片失败，请重试')
}

function handleExportCsv() {
  exportMenuOpen.value = false
  downloadScheduleCsv(planned.value, allCourses)
  showHint('已下载表格文件 (.csv)')
}

function handleExportIcs() {
  exportMenuOpen.value = false
  if (!times.value) return
  const ok = downloadScheduleIcs(planned.value, allCourses, firstMonday.value, times.value)
  showHint(ok ? '已下载日历文件 (.ics)' : '没有可导出的课次，请检查所选班次和周次。')
}

function handleExportTxt() {
  exportMenuOpen.value = false
  downloadScheduleTxt(planned.value, allCourses)
  showHint('已下载文本清单 (.txt)')
}

async function handleCopyText() {
  exportMenuOpen.value = false
  const text = exportScheduleAsText(planned.value, allCourses)
  try {
    await navigator.clipboard.writeText(text)
    showHint('已复制课表清单')
  } catch {
    backup.value = text
    showHint('自动复制失败，请手动复制。')
  }
}

defineExpose({
  open: () => {
    isOpen.value = true
  },
})
</script>

<template>
  <p v-if="actionHint && !isOpen" role="status" class="storage-toast">{{ actionHint }}</p>
  <button
    type="button"
    class="planner-fab"
    :class="{ 'has-conflict': conflicts.length > 0 }"
    :aria-label="`打开我的 ${ACTIVE_TERM}模拟课表`"
    @click="isOpen = true"
  >
    <span class="fab-icon">📅</span>
    <span class="fab-label">
      模拟课表
      <strong v-if="validDetails.length > 0">
        {{ validDetails.length }}门 · {{ totalCredits.toFixed(1).replace(/\.0$/, '') }}学分
      </strong>
    </span>
    <span v-if="invalid.length">待处理 {{ invalid.length }}</span>
    <span v-if="conflicts.length > 0" class="fab-conflict-badge">
      {{ conflicts.length }} 冲突
    </span>
  </button>

  <Teleport to="body">
    <div
      v-if="isOpen"
      class="planner-overlay" ref="dialog"
      role="dialog"
      aria-modal="true"
      :aria-label="`${ACTIVE_TERM}模拟周课表与冲突检测`"
      @click.self="isOpen = false"
    >
      <div class="planner-modal">
        <header class="planner-head">
          <div>
            <h2>{{ ACTIVE_TERM }}模拟周课表 & 冲突检测</h2>
            <p class="planner-sub">
              已选 <strong>{{ validDetails.length }}</strong> 门 ·
              合计 <strong>{{ totalCredits.toFixed(1).replace(/\.0$/, '') }}</strong> 学分 /
              <strong>{{ totalHours }}</strong> 学时
              <template v-if="typeBreakdown.length > 0">
                （{{ typeBreakdown.map(([k, v]) => `${k} ${v.toFixed(1).replace(/\.0$/, '')}学分`).join(' · ') }}）
              </template>
            </p>
          </div>

          <div class="planner-head-actions">
            <span v-if="actionHint" role="status" class="action-toast">{{ actionHint }}</span>

            <button v-if="canUndo" class="clear-btn" @click="undoPlan">撤销</button>
            <label v-if="weeks.length">周视图
              <select v-model.number="week" class="class-picker">
                <option :value="0">全学期</option>
                <option v-for="n in weeks" :key="n" :value="n">第 {{ n }} 周</option>
              </select>
            </label>
            <!-- 导出下载下拉菜单 -->
            <div
              v-if="planned.length > 0"
              ref="exportWrapRef"
              class="export-wrap"
            >
              <button
                type="button"
                class="hias-btn hias-btn-primary btn-sm export-trigger"
                :disabled="!!invalid.length"
                :aria-expanded="exportMenuOpen"
                @click.stop="exportMenuOpen = !exportMenuOpen"
              >
                <span>导出下载</span>
                <span class="caret" aria-hidden="true">▾</span>
              </button>

              <div
                v-if="exportMenuOpen && !invalid.length"
                class="export-menu"
                role="group" aria-label="导出整学期课表"
                @click.stop
              >
                <div class="calendar-base">
                  <strong>导出整学期 · 北京时间</strong>
                  <small>{{ calendarChanged ? '已调整作息' : '使用参考作息，尚未核实' }}。请核对校历和节次，未含临时调停课。</small>
                  <label>第一周周一 <input v-model="firstMonday" type="date" /></label>
                  <span v-if="!parseFirstMonday(firstMonday)" role="alert">请选择有效的星期一。</span>
                  <details>
                    <summary>核对或调整 13 节时间</summary>
                    <div class="period-line" v-for="(row,i) in periods" :key="i">
                      <span>{{ i+1 }}</span>
                      <input v-model="row.start" type="time" :aria-label="'第' + (i+1) + '节开始时间'" />
                      <input v-model="row.end" type="time" :aria-label="'第' + (i+1) + '节结束时间'" />
                    </div>
                    <button type="button" class="clear-btn" @click="restoreTimes">恢复参考值</button>
                  </details>
                  <span v-if="!times" role="alert">请补齐时间，结束须晚于开始，各节不能重叠。</span>
                  <button type="button" class="clear-btn" :disabled="!times || !parseFirstMonday(firstMonday)" @click="saveTimes">本机记住本学期设置</button>
                </div>
                <button
                  type="button"
                  class="export-item"
                  :disabled="!times"
                  @click="handleExportPng"
                >
                  <span class="export-item-title">下载高清课表图（PNG）</span>
                  <span class="export-item-sub">适合手机保存相册 / 设为壁纸</span>
                </button>
                <button
                  type="button"
                  class="export-item"
                  @click="handleExportCsv"
                >
                  <span class="export-item-title">下载表格（Excel / CSV）</span>
                  <span class="export-item-sub">含学分、时间、教室与考核方式</span>
                </button>
                <button
                  type="button"
                  class="export-item"
                  :disabled="!times || !parseFirstMonday(firstMonday)"
                  @click="handleExportIcs"
                >
                  <span class="export-item-title">下载日历文件（.ics）</span>
                  <span class="export-item-sub">导入苹果 / 谷歌 / 手机日历</span>
                </button>
                <button
                  type="button"
                  class="export-item"
                  @click="handleExportTxt"
                >
                  <span class="export-item-title">下载文本清单（.txt）</span>
                  <span class="export-item-sub">纯文本备份全部选课信息</span>
                </button>
                <div class="export-divider" />
                <button
                  type="button"
                  class="export-item"
                  @click="handleCopyText"
                >
                  <span class="export-item-title">复制文本清单</span>
                  <span class="export-item-sub">一键复制到剪贴板</span>
                </button>
              </div>
            </div>

            <button
              v-if="planned.length > 0"
              type="button"
              class="clear-btn"
              @click="handleClear"
            >
              清空
            </button>
            <button
              type="button"
              class="close-btn"
              aria-label="关闭模拟课表"
              @click="isOpen = false"
            >
              ×
            </button>
          </div>
        </header>

        <textarea v-if="backup" aria-label="手动复制课表" readonly :value="backup" />
        <div v-if="invalid.length" class="conflict-alert" role="alert">
          以下课程或班次失效，未计入学分。请重选或移除后再导出。
          <div v-for="entry in invalid" :key="entry.courseUrl">
            {{ entry.courseTitle }} · {{ entry.classCode || '无班次' }}
            <button class="clear-btn" @click="handleRemove(entry.courseUrl)">移除</button>
          </div>
        </div>
        <!-- 时间冲突提示条 -->
        <details v-if="conflicts.length > 0" class="conflict-alert">
          <summary class="conflict-title">
            ⚠️ 检测到 {{ conflicts.length }} 处上课时间冲突（周次与节次同时重叠），展开查看
          </summary>
          <ul class="conflict-list">
            <li v-for="cf in conflicts" :key="cf.id">
              <strong>{{ DAY_LABELS[cf.day] }} 第{{ cf.overlapPeriods[0] }}-{{ cf.overlapPeriods[1] }}节</strong>
              （{{ formatWeeksCompact(cf.overlapWeeks) }}）：
              《{{ cf.courseA }}》与《{{ cf.courseB }}》冲突
            </li>
          </ul>
        </details>

        <div v-if="plannedDetails.length === 0" class="planner-empty">
          <p class="empty-h">{{ invalid.length ? '暂无有效课程' : '模拟课表还是空的' }}</p>
          <p class="empty-p">
            在「选课经验」的任意课程卡片或课程详情页点击
            <strong>「+ 课表」</strong>，即可自动排入周视图、检测时间冲突并一键导出下载。
          </p>
        </div>

        <div v-else class="planner-body">
          <!-- 已选课程条 + 多班次切换 -->
          <div class="selected-chips-wrap">
            <div
              v-for="item in plannedDetails"
              :key="item.entry.courseUrl"
              class="selected-course-chip"
              :class="{ 'is-conflict': conflictingUrls.has(item.course.url) }"
            >
              <a
                :href="withBase(item.course.url)"
                class="chip-title"
                @click="isOpen = false"
              >
                {{ item.course.title }}
              </a>
              <span class="chip-credit">{{ item.course.creditNum }}学分</span>
              <select
                v-if="item.course.schedules.length > 1 || (!item.selectedClass && item.course.schedules.length)"
                :value="item.selectedClass?.code || ''"
                class="class-picker"
                aria-label="切换班次"
                @change="handleClassChange(item.course.url, ($event.target as HTMLSelectElement).value)"
              >
                <option v-if="!item.selectedClass" value="" disabled>原班次已失效，请重选</option>
                <option
                  v-for="cls in item.course.schedules"
                  :key="cls.code"
                  :value="cls.code"
                >
                  {{ cls.className }} · {{ cls.code }} · {{ conflictsWithClass(item.course.url, cls.code) ? '有冲突' : '无冲突' }}
                </option>
              </select>
              <button
                type="button"
                class="chip-remove"
                :aria-label="'移出模拟课表 ' + item.course.title"
                @click="handleRemove(item.course.url)"
              >
                ×
              </button>
            </div>
          </div>

          <!-- 周一至周日 × 1-13 节可视化网格 -->
          <div class="timetable-scroll">
            <div class="timetable-grid">
              <div class="tt-corner">节次</div>
              <div v-for="d in DAYS" :key="`h-${d}`" class="tt-day-head">
                {{ DAY_LABELS[d] }}
              </div>

              <!-- 左侧 1-13 节号 -->
              <div class="tt-period-col">
                <div v-for="p in PERIODS" :key="`p-${p}`" class="tt-period-cell">
                  {{ p }}
                </div>
              </div>

              <!-- 7 天课程列 -->
              <div v-for="d in DAYS" :key="`col-${d}`" class="tt-day-col">
                <div v-for="p in PERIODS" :key="`bg-${d}-${p}`" class="tt-bg-row" />
                <a
                  v-for="(item, idx) in positionedSlotsForDay(d)"
                  :key="`${item.slot.courseTitle}-${item.slot.startPeriod}-${idx}`"
                  :href="withBase(item.slot.courseUrl)"
                  class="tt-slot-card"
                  :class="{ 'is-conflict': overlaps(item) }"
                  :style="slotStyle(item)"
                  :title="`${item.slot.courseTitle}｜${item.slot.weeksRaw} ${DAY_LABELS[item.slot.day]}(${item.slot.startPeriod}-${item.slot.endPeriod})｜${item.slot.room}`"
                  @click="isOpen = false"
                >
                  <div class="slot-name">{{ item.slot.courseTitle }}</div>
                  <div class="slot-meta">
                    {{ item.slot.weeksRaw }}
                    <span v-if="item.slot.room"> · {{ item.slot.room }}</span>
                  </div>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.calendar-base { display: grid; gap: 4px; padding: 8px 12px; font-size: 13px; }
.calendar-base input { color: var(--vp-c-text-1); color-scheme: light dark; }

.planner-fab {
  position: fixed;
  right: 22px;
  bottom: 24px;
  z-index: 90;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 12px 18px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-card);
  color: var(--hias-text-1);
  font-size: 14.5px;
  font-weight: 600;
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.16);
  cursor: pointer;
  transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
}

.planner-fab:hover {
  transform: translateY(-2px);
  border-color: var(--vp-c-brand-1);
  box-shadow: 0 14px 34px rgba(37, 99, 235, 0.22);
}

.planner-fab.has-conflict {
  border-color: var(--hias-rose);
}

.fab-label strong {
  color: var(--vp-c-brand-1);
  margin-left: 4px;
}

.fab-conflict-badge {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-rose-bg);
  color: var(--hias-rose);
  font-weight: 700;
}

.planner-overlay {
  position: fixed;
  inset: 0;
  z-index: 210;
  background: rgba(15, 23, 42, 0.52);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px 14px;
}

.planner-modal {
  width: 100%;
  max-width: 1040px;
  max-height: calc(100vh - 40px);
  display: flex;
  flex-direction: column;
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border-strong);
  border-radius: var(--hias-radius-xl);
  box-shadow: 0 24px 64px rgba(15, 23, 42, 0.28);
  overflow: hidden;
}

.planner-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding: 20px 24px 16px;
  border-bottom: 1px solid var(--hias-border);
  background: var(--hias-bg-surface);
}

.planner-head h2 {
  margin: 0 0 4px;
  font-size: 20px;
  font-weight: 700;
  color: var(--hias-text-1);
}

.planner-sub {
  margin: 0;
  font-size: 13.5px;
  color: var(--hias-text-2);
}

.planner-sub strong {
  color: var(--hias-text-1);
}

.planner-head-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.action-toast {
  font-size: 12.5px;
  font-weight: 600;
  padding: 5px 11px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-emerald-bg);
  color: var(--hias-emerald);
}

.export-wrap {
  position: relative;
}

.export-trigger {
  gap: 6px;
}

.caret {
  font-size: 11px;
  opacity: 0.85;
}

.export-menu {
  position: absolute;
  right: 0;
  top: calc(100% + 8px);
  z-index: 40;
  width: 248px;
  padding: 6px;
  border-radius: 14px;
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-card);
  box-shadow: 0 16px 40px rgba(15, 23, 42, 0.2);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.export-item {
  width: 100%;
  text-align: left;
  border: none;
  background: transparent;
  padding: 9px 12px;
  border-radius: 9px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
  transition: background-color 0.12s ease;
}

.export-item:hover {
  background: var(--hias-bg-surface);
}

.export-item-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--hias-text-1);
  line-height: 1.3;
}

.export-item:hover .export-item-title {
  color: var(--vp-c-brand-1);
}

.export-item-sub {
  font-size: 12px;
  color: var(--hias-text-3);
  line-height: 1.3;
}

.export-divider {
  height: 1px;
  background: var(--hias-border);
  margin: 4px 6px;
}

.btn-sm {
  padding: 8px 15px;
  font-size: 13.5px;
}

.clear-btn {
  border: none;
  background: none;
  color: var(--hias-text-3);
  font-size: 13.5px;
  cursor: pointer;
}

.clear-btn:hover {
  color: var(--hias-rose);
}

.close-btn {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-card);
  color: var(--hias-text-2);
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
}

.close-btn:hover {
  color: var(--hias-text-1);
  border-color: var(--vp-c-brand-1);
}

.conflict-alert {
  padding: 12px 24px;
  background: var(--hias-rose-bg);
  color: var(--hias-rose);
  border-bottom: 1px solid rgba(190, 18, 60, 0.2);
  font-size: 13.5px;
}

.conflict-title {
  font-weight: 700;
  margin-bottom: 4px;
}

.conflict-list {
  margin: 0;
  padding-left: 18px;
  line-height: 1.6;
}

.planner-empty {
  padding: 52px 24px;
  text-align: center;
}

.empty-h {
  margin: 0 0 8px;
  font-size: 18px;
  font-weight: 700;
  color: var(--hias-text-1);
}

.empty-p {
  margin: 0 auto;
  max-width: 460px;
  font-size: 14.5px;
  line-height: 1.7;
  color: var(--hias-text-2);
}

.planner-body {
  padding: 16px 24px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.selected-chips-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.selected-course-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px 5px 12px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-surface);
  font-size: 13px;
}

.selected-course-chip.is-conflict {
  border-color: var(--hias-rose);
  background: var(--hias-rose-bg);
}

.chip-title {
  color: var(--hias-text-1);
  font-weight: 600;
  text-decoration: none;
}

.chip-title:hover {
  color: var(--vp-c-brand-1);
}

.chip-credit {
  color: var(--hias-text-3);
  font-size: 12px;
}

.class-picker {
  border: 1px solid var(--hias-border-strong);
  border-radius: 6px;
  background: var(--hias-bg-card);
  color: var(--hias-text-1);
  font-size: 12px;
  padding: 1px 4px;
}

.chip-remove {
  border: none;
  background: none;
  color: var(--hias-text-3);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
}

.chip-remove:hover {
  color: var(--hias-rose);
}

.timetable-scroll {
  overflow-x: auto;
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-md);
}

.timetable-grid {
  display: grid;
  grid-template-columns: 44px repeat(7, minmax(112px, 1fr));
  min-width: 830px;
}

.tt-corner,
.tt-day-head {
  padding: 9px 6px;
  text-align: center;
  font-size: 13px;
  font-weight: 700;
  color: var(--hias-text-2);
  background: var(--hias-bg-surface);
  border-bottom: 1px solid var(--hias-border);
  border-right: 1px solid var(--hias-border);
}

.tt-day-head:last-of-type {
  border-right: none;
}

.tt-period-col {
  background: var(--hias-bg-surface);
  border-right: 1px solid var(--hias-border);
}

.tt-period-cell {
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  color: var(--hias-text-3);
  border-bottom: 1px dashed var(--hias-border);
}

.tt-day-col {
  position: relative;
  border-right: 1px solid var(--hias-border);
  background: var(--hias-bg-card);
}

.tt-day-col:last-child {
  border-right: none;
}

.tt-bg-row {
  height: 40px;
  border-bottom: 1px dashed var(--hias-border);
}

.tt-slot-card {
  position: absolute;
  border-radius: 8px;
  border-left: 3.5px solid var(--vp-c-brand-1);
  padding: 4px 6px;
  text-decoration: none;
  color: var(--hias-text-1);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 2px;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

.tt-slot-card:hover {
  z-index: 4;
  transform: scale(1.02);
  box-shadow: var(--hias-shadow-sm);
}

.tt-slot-card.is-conflict {
  outline: 1.5px solid var(--hias-rose);
}

.slot-name {
  font-size: 12px;
  font-weight: 700;
  line-height: 1.25;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.slot-meta {
  font-size: 11px;
  color: var(--hias-text-2);
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 640px) {
  .planner-overlay {
    padding: 10px 8px;
  }

  .planner-modal {
    max-height: calc(100vh - 20px);
    border-radius: 16px;
  }

  .planner-fab {
    right: 14px;
    bottom: 16px;
    padding: 10px 14px;
    font-size: 13.5px;
  }

  .planner-head,
  .planner-body {
    padding-left: 16px;
    padding-right: 16px;
  }

  .export-menu {
    right: auto;
    left: 0;
  }
}
.storage-toast { position: fixed; bottom: 90px; right: 10px; padding: 10px; z-index: 99; background: var(--hias-bg-card); }
.conflict-alert { flex-shrink: 0; max-height: 20dvh; overflow: auto; }
.conflict-title { cursor: pointer; }
.planner-head-actions { flex-wrap: wrap; }
.selected-course-chip { flex-wrap: wrap; max-width: 100%; border-radius: 12px; }
.class-picker { max-width: 100%; min-width: 0; }
.selected-chips-wrap { flex-shrink: 0; }
.planner-modal { overflow-y: auto; max-height: calc(100dvh - 24px); }
.planner-body { min-height: 180px; }
.export-menu { width: min(340px, 90vw); max-height: 50dvh; overflow-y: auto; }
.export-menu > * { flex-shrink: 0; }
.calendar-base summary { cursor: pointer; color: var(--vp-c-brand-1); }
.period-line { display: grid; grid-template-columns: 20px 1fr 1fr; gap: 6px; padding: 3px 0; }
.period-line input { min-width: 0; width: 100%; border: 1px solid var(--hias-border-strong); border-radius: 5px; }
.calendar-base [role="alert"] { color: var(--hias-rose); }
.export-trigger:disabled { opacity: .6; cursor: not-allowed; }
@media (max-width: 700px) {
  .planner-fab { bottom: 0; left: 0; right: 0; width: 100%; justify-content: center; border-radius: 0; padding-bottom: calc(12px + env(safe-area-inset-bottom)); }
  :global(body:has(.planner-fab)) { padding-bottom: calc(62px + env(safe-area-inset-bottom)); }
  :global(html:has(.planner-fab)) { scroll-padding-bottom: 68px; }
  .planner-head { padding: 12px; gap: 8px; }
  .planner-head h2 { font-size: 16px; }
  .export-menu { position: fixed; inset: 24dvh 5vw auto; width: auto; max-height: 68dvh; }
}
</style>
