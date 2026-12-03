<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { data as allCourses } from '../../data/courses.data'
import {
  DAY_LABELS,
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

import { ACTIVE_TERM, REFERENCE_FIRST_MONDAY, parseFirstMonday } from '../../data/academic-term'

const firstMonday = ref(REFERENCE_FIRST_MONDAY)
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

function refresh() {
  planned.value = loadPlannedCourses()
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (exportMenuOpen.value) {
      exportMenuOpen.value = false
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
  refresh()
  if (typeof window !== 'undefined') {
    window.addEventListener(SCHEDULE_CHANGED_EVENT, refresh)
    window.addEventListener('keydown', handleKeydown)
    document.addEventListener('click', handleOutsideClick)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener(SCHEDULE_CHANGED_EVENT, refresh)
    window.removeEventListener('keydown', handleKeydown)
    document.removeEventListener('click', handleOutsideClick)
    if (hintTimer !== null) window.clearTimeout(hintTimer)
  }
})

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
  plannedDetails.value.reduce((s, d) => s + (d.course.creditNum || 0), 0),
)
const totalHours = computed(() =>
  plannedDetails.value.reduce((s, d) => s + (d.course.hoursNum || 0), 0),
)

const typeBreakdown = computed(() => {
  const map: Record<string, number> = {}
  for (const d of plannedDetails.value) {
    map[d.course.courseType] =
      (map[d.course.courseType] || 0) + (d.course.creditNum || 0)
  }
  return Object.entries(map)
})

const scheduleAnalysis = computed(() =>
  buildParsedSlotsAndConflicts(planned.value, allCourses),
)

const conflicts = computed(() => scheduleAnalysis.value.conflicts)
const conflictingUrls = computed(
  () => scheduleAnalysis.value.conflictingCourseUrls,
)

function positionedSlotsForDay(day: number): PositionedDaySlot[] {
  return layoutDaySlots(
    scheduleAnalysis.value.slots.filter((s) => s.day === day),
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
  planned.value = updatePlannedCourseClass(courseUrl, code)
}

function handleRemove(courseUrl: string) {
  planned.value = removePlannedCourse(courseUrl)
}

function handleClear() {
  exportMenuOpen.value = false
  planned.value = clearPlannedCourses()
}

async function handleExportPng() {
  exportMenuOpen.value = false
  const ok = await downloadSchedulePng(planned.value, allCourses)
  showHint(ok ? '已下载高清课表图 (.png)' : '导出图片失败，请重试')
}

function handleExportCsv() {
  exportMenuOpen.value = false
  downloadScheduleCsv(planned.value, allCourses)
  showHint('已下载表格文件 (.csv)')
}

function handleExportIcs() {
  exportMenuOpen.value = false
  const ok = downloadScheduleIcs(planned.value, allCourses, firstMonday.value)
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
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
    showHint('已复制课表清单')
  }
}

defineExpose({
  open: () => {
    isOpen.value = true
  },
})
</script>

<template>
  <!-- 右下角悬浮触发按钮 -->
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
      <strong v-if="plannedDetails.length > 0">
        {{ plannedDetails.length }}门 · {{ totalCredits.toFixed(1).replace(/\.0$/, '') }}学分
      </strong>
    </span>
    <span v-if="conflicts.length > 0" class="fab-conflict-badge">
      {{ conflicts.length }} 冲突
    </span>
  </button>

  <Teleport to="body">
    <div
      v-if="isOpen"
      class="planner-overlay"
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
              已选 <strong>{{ plannedDetails.length }}</strong> 门 ·
              合计 <strong>{{ totalCredits.toFixed(1).replace(/\.0$/, '') }}</strong> 学分 /
              <strong>{{ totalHours }}</strong> 学时
              <template v-if="typeBreakdown.length > 0">
                （{{ typeBreakdown.map(([k, v]) => `${k} ${v.toFixed(1).replace(/\.0$/, '')}学分`).join(' · ') }}）
              </template>
            </p>
          </div>

          <div class="planner-head-actions">
            <span v-if="actionHint" class="action-toast">{{ actionHint }}</span>

            <!-- 导出下载下拉菜单 -->
            <div
              v-if="plannedDetails.length > 0"
              ref="exportWrapRef"
              class="export-wrap"
            >
              <button
                type="button"
                class="hias-btn hias-btn-primary btn-sm export-trigger"
                :aria-expanded="exportMenuOpen"
                aria-haspopup="menu"
                @click.stop="exportMenuOpen = !exportMenuOpen"
              >
                <span>导出下载</span>
                <span class="caret" aria-hidden="true">▾</span>
              </button>

              <div
                v-if="exportMenuOpen"
                class="export-menu"
                role="menu"
                @click.stop
              >
                <button
                  type="button"
                  class="export-item"
                  role="menuitem"
                  @click="handleExportPng"
                >
                  <span class="export-item-title">下载高清课表图（PNG）</span>
                  <span class="export-item-sub">适合手机保存相册 / 设为壁纸</span>
                </button>
                <button
                  type="button"
                  class="export-item"
                  role="menuitem"
                  @click="handleExportCsv"
                >
                  <span class="export-item-title">下载表格（Excel / CSV）</span>
                  <span class="export-item-sub">含学分、时间、教室与考核方式</span>
                </button>
                <label class="calendar-base">
                  第一周周一（请按校历核对）
                  <input v-model="firstMonday" type="date" />
                  <span v-if="!parseFirstMonday(firstMonday)">请选择星期一</span>
                </label>
                <button
                  type="button"
                  class="export-item"
                  role="menuitem"
                  :disabled="!parseFirstMonday(firstMonday)"
                  @click="handleExportIcs"
                >
                  <span class="export-item-title">下载日历文件（.ics）</span>
                  <span class="export-item-sub">导入苹果 / 谷歌 / 手机日历</span>
                </button>
                <button
                  type="button"
                  class="export-item"
                  role="menuitem"
                  @click="handleExportTxt"
                >
                  <span class="export-item-title">下载文本清单（.txt）</span>
                  <span class="export-item-sub">纯文本备份全部选课信息</span>
                </button>
                <div class="export-divider" />
                <button
                  type="button"
                  class="export-item"
                  role="menuitem"
                  @click="handleCopyText"
                >
                  <span class="export-item-title">复制文本清单</span>
                  <span class="export-item-sub">一键复制到剪贴板</span>
                </button>
              </div>
            </div>

            <button
              v-if="plannedDetails.length > 0"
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

        <!-- 时间冲突提示条 -->
        <div v-if="conflicts.length > 0" class="conflict-alert">
          <div class="conflict-title">
            ⚠️ 检测到 {{ conflicts.length }} 处上课时间冲突（周次与节次同时重叠）：
          </div>
          <ul class="conflict-list">
            <li v-for="cf in conflicts" :key="cf.id">
              <strong>{{ DAY_LABELS[cf.day] }} 第{{ cf.overlapPeriods[0] }}-{{ cf.overlapPeriods[1] }}节</strong>
              （{{ formatWeeksCompact(cf.overlapWeeks) }}）：
              《{{ cf.courseA }}》与《{{ cf.courseB }}》冲突
            </li>
          </ul>
        </div>

        <div v-if="plannedDetails.length === 0" class="planner-empty">
          <p class="empty-h">模拟课表还是空的</p>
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
                  {{ cls.className }}
                </option>
              </select>
              <button
                type="button"
                class="chip-remove"
                aria-label="移出模拟课表"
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
                  :class="{ 'is-conflict': conflictingUrls.has(item.slot.courseUrl) }"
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
</style>
