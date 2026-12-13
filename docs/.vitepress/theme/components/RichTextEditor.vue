<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import EmojiPickerBar from './EmojiPickerBar.vue'
import FormattedRichText from './FormattedRichText.vue'

const props = withDefaults(
  defineProps<{
    modelValue: string
    id?: string
    rows?: number
    maxlength?: number
    placeholder?: string
    /** 'guide' 使用 ##/###/####；'review' 使用 ####/#####/###### 避免与 ### 评价 N 标题冲突 */
    headingMode?: 'guide' | 'review'
    showEmoji?: boolean
    compact?: boolean
  }>(),
  {
    id: undefined,
    rows: 4,
    maxlength: 2000,
    placeholder: '',
    headingMode: 'guide',
    showEmoji: false,
    compact: false,
  },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const textareaRef = ref<HTMLTextAreaElement | null>(null)
const headingMenuRef = ref<HTMLElement | null>(null)
const headingMenuOpen = ref(false)
const isPreview = ref(false)

const headingBaseLevel = computed(() => (props.headingMode === 'review' ? 4 : 2))

const headingOptions = computed(() => {
  const base = headingBaseLevel.value
  return [
    { label: '大标题', prefix: `${'#'.repeat(base)} `, tier: 'lg' },
    { label: '中标题', prefix: `${'#'.repeat(base + 1)} `, tier: 'md' },
    { label: '小标题', prefix: `${'#'.repeat(base + 2)} `, tier: 'sm' },
    { label: '正文', prefix: '', tier: 'body' },
  ]
})

function updateWithSelection(
  nextValue: string,
  selStart: number,
  selEnd: number,
) {
  const clamped =
    props.maxlength && nextValue.length > props.maxlength
      ? nextValue.slice(0, props.maxlength)
      : nextValue
  emit('update:modelValue', clamped)
  isPreview.value = false
  nextTick(() => {
    const el = textareaRef.value
    if (!el) return
    el.focus()
    const maxPos = clamped.length
    el.setSelectionRange(
      Math.min(selStart, maxPos),
      Math.min(selEnd, maxPos),
    )
  })
}

function getSelection(): { start: number; end: number; text: string } {
  const text = props.modelValue || ''
  const el = textareaRef.value
  if (!el) return { start: text.length, end: text.length, text }
  return {
    start: el.selectionStart ?? text.length,
    end: el.selectionEnd ?? text.length,
    text,
  }
}

/**
 * 行内样式包裹与切换（加粗 **、斜体 *、下划线 <u>）
 */
function applyInlineWrap(
  openTag: string,
  closeTag: string,
  placeholderText: string,
) {
  const { start, end, text } = getSelection()
  const selected = text.slice(start, end)
  const before = text.slice(0, start)
  const after = text.slice(end)

  // 若选区外侧已被相同标记包裹，则取消包裹
  const isItalic = openTag === '*' && closeTag === '*'
  const outerWrapped =
    before.endsWith(openTag) &&
    after.startsWith(closeTag) &&
    (!isItalic || (!before.endsWith('**') && !after.startsWith('**')))

  if (outerWrapped) {
    const next =
      before.slice(0, before.length - openTag.length) +
      selected +
      after.slice(closeTag.length)
    updateWithSelection(
      next,
      start - openTag.length,
      end - openTag.length,
    )
    return
  }

  // 若选区内部已首尾包裹，则取消包裹
  const innerWrapped =
    selected.length > openTag.length + closeTag.length &&
    selected.startsWith(openTag) &&
    selected.endsWith(closeTag) &&
    (!isItalic || (!selected.startsWith('**') && !selected.endsWith('**')))

  if (innerWrapped) {
    const unwrapped = selected.slice(
      openTag.length,
      selected.length - closeTag.length,
    )
    const next = before + unwrapped + after
    updateWithSelection(next, start, start + unwrapped.length)
    return
  }

  if (selected) {
    const next = before + openTag + selected + closeTag + after
    updateWithSelection(
      next,
      start + openTag.length,
      end + openTag.length,
    )
  } else {
    const next = before + openTag + placeholderText + closeTag + after
    updateWithSelection(
      next,
      start + openTag.length,
      start + openTag.length + placeholderText.length,
    )
  }
}

/**
 * 标题字号（作用于当前行或选中多行）
 */
function applyHeading(prefix: string) {
  headingMenuOpen.value = false
  const { start, end, text } = getSelection()
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const nextNl = text.indexOf('\n', end)
  const lineEnd = nextNl === -1 ? text.length : nextNl

  const block = text.slice(lineStart, lineEnd)
  const lines = block.split('\n')

  if (lines.length === 1 && !lines[0].trim() && prefix) {
    const sample = '标题文字'
    const inserted = `${prefix}${sample}`
    const next = text.slice(0, lineStart) + inserted + text.slice(lineEnd)
    updateWithSelection(
      next,
      lineStart + prefix.length,
      lineStart + inserted.length,
    )
    return
  }

  const transformed = lines
    .map((line) => {
      if (!line.trim()) return line
      const existing = line.match(/^#{1,6}\s+/)
      const stripped = existing ? line.slice(existing[0].length) : line
      // 若点击了当前相同的标题级别，则切换为正文
      if (prefix && existing && existing[0] === prefix) {
        return stripped
      }
      return `${prefix}${stripped}`
    })
    .join('\n')

  const next = text.slice(0, lineStart) + transformed + text.slice(lineEnd)
  updateWithSelection(next, lineStart, lineStart + transformed.length)
}

/**
 * 有序编号（1. 2. 3.）与无序项目符号（- ）
 */
function applyList(kind: 'ordered' | 'bullet') {
  const { start, end, text } = getSelection()
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const nextNl = text.indexOf('\n', end)
  const lineEnd = nextNl === -1 ? text.length : nextNl

  const block = text.slice(lineStart, lineEnd)
  const lines = block.split('\n')

  // 空行快捷插入：有序列表自动承接上一行序号
  if (lines.length === 1 && !lines[0].trim()) {
    let prefix = kind === 'ordered' ? '1. ' : '- '
    if (kind === 'ordered' && lineStart > 0) {
      const prevEnd = lineStart - 1
      const prevStart = text.lastIndexOf('\n', prevEnd - 1) + 1
      const prevLine = text.slice(prevStart, prevEnd).trim()
      const prevNum = prevLine.match(/^(\d+)\.\s+/)
      if (prevNum) {
        prefix = `${Number(prevNum[1]) + 1}. `
      }
    }
    const sample = '条目内容'
    const inserted = `${prefix}${sample}`
    const next = text.slice(0, lineStart) + inserted + text.slice(lineEnd)
    updateWithSelection(
      next,
      lineStart + prefix.length,
      lineStart + inserted.length,
    )
    return
  }

  const nonEmpty = lines.filter((l) => l.trim().length > 0)
  const matcher = kind === 'ordered' ? /^\d+\.\s+/ : /^[-•]\s+/
  const allMatched = nonEmpty.length > 0 && nonEmpty.every((l) => matcher.test(l.trimStart()))

  let counter = 1
  const transformed = lines
    .map((line) => {
      if (!line.trim()) return line
      const trimmed = line.replace(/^\s*(?:\d+\.\s+|[-•]\s+)/, '')
      if (allMatched) return trimmed
      if (kind === 'ordered') {
        const prefix = `${counter}. `
        counter += 1
        return `${prefix}${trimmed}`
      }
      return `- ${trimmed}`
    })
    .join('\n')

  const next = text.slice(0, lineStart) + transformed + text.slice(lineEnd)
  updateWithSelection(next, lineStart, lineStart + transformed.length)
}

function insertAtCursor(snippet: string) {
  const { start, end, text } = getSelection()
  if (props.maxlength && text.length - (end - start) + snippet.length > props.maxlength) {
    return
  }
  const next = text.slice(0, start) + snippet + text.slice(end)
  const pos = start + snippet.length
  updateWithSelection(next, pos, pos)
}

function handleKeydown(e: KeyboardEvent) {
  if (e.isComposing || !(e.ctrlKey || e.metaKey) || e.altKey) return
  const key = e.key.toLowerCase()
  if (key === 'b') {
    e.preventDefault()
    applyInlineWrap('**', '**', '加粗文字')
  } else if (key === 'i') {
    e.preventDefault()
    applyInlineWrap('*', '*', '斜体文字')
  } else if (key === 'u') {
    e.preventDefault()
    applyInlineWrap('<u>', '</u>', '下划线文字')
  }
}

function handleOutsideClick(e: MouseEvent) {
  if (
    headingMenuOpen.value &&
    headingMenuRef.value &&
    !headingMenuRef.value.contains(e.target as Node)
  ) {
    headingMenuOpen.value = false
  }
}

onMounted(() => {
  if (typeof document !== 'undefined') {
    document.addEventListener('click', handleOutsideClick)
  }
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', handleOutsideClick)
  }
})

defineExpose({
  insertAtCursor,
})
</script>

<template>
  <div class="rte-frame" :class="{ 'is-compact': compact }">
    <div class="rte-toolbar" role="toolbar" aria-label="文字格式工具栏">
      <div class="rte-tools-left">
        <!-- 标题字号菜单 -->
        <div ref="headingMenuRef" class="rte-heading-wrap">
          <button
            type="button"
            class="rte-btn rte-heading-btn"
            :class="{ 'is-open': headingMenuOpen }"
            title="标题字号"
            aria-label="设置标题字号"
            :aria-expanded="headingMenuOpen"
            @mousedown.prevent
            @click.stop="headingMenuOpen = !headingMenuOpen"
          >
            <span>{{ compact ? '字号' : '标题字号' }}</span>
            <span class="rte-caret" aria-hidden="true">▾</span>
          </button>

          <div
            v-if="headingMenuOpen"
            class="rte-heading-menu"
            role="menu"
            @click.stop
          >
            <button
              v-for="opt in headingOptions"
              :key="opt.label"
              type="button"
              class="rte-heading-opt"
              :class="`is-${opt.tier}`"
              role="menuitem"
              @mousedown.prevent
              @click="applyHeading(opt.prefix)"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <span class="rte-sep" aria-hidden="true" />

        <!-- 加粗 / 下划线 / 斜体 -->
        <button
          type="button"
          class="rte-btn rte-icon-btn"
          title="加粗（Ctrl+B）"
          aria-label="加粗"
          @mousedown.prevent
          @click="applyInlineWrap('**', '**', '加粗文字')"
        >
          <strong>B</strong>
        </button>

        <button
          type="button"
          class="rte-btn rte-icon-btn"
          title="下划线（Ctrl+U）"
          aria-label="下划线"
          @mousedown.prevent
          @click="applyInlineWrap('<u>', '</u>', '下划线文字')"
        >
          <u class="rte-u">U</u>
        </button>

        <button
          type="button"
          class="rte-btn rte-icon-btn"
          title="斜体（Ctrl+I）"
          aria-label="斜体"
          @mousedown.prevent
          @click="applyInlineWrap('*', '*', '斜体文字')"
        >
          <em>I</em>
        </button>

        <span class="rte-sep" aria-hidden="true" />

        <!-- 有序编号 / 无序列表 -->
        <button
          type="button"
          class="rte-btn rte-list-btn"
          title="数字编号列表（1. 2. 3.）"
          aria-label="1. 数字编号"
          @mousedown.prevent
          @click="applyList('ordered')"
        >
          1.
        </button>

        <button
          type="button"
          class="rte-btn rte-list-btn"
          title="项目符号列表"
          aria-label="项目符号"
          @mousedown.prevent
          @click="applyList('bullet')"
        >
          •
        </button>
      </div>

      <div class="rte-tools-right">
        <EmojiPickerBar
          v-if="showEmoji"
          class="rte-emoji-bar"
          @pick="insertAtCursor"
        />

        <button
          type="button"
          class="rte-btn rte-preview-btn"
          :class="{ 'is-active': isPreview }"
          :title="isPreview ? '返回编辑' : '预览排版效果'"
          @click="isPreview = !isPreview"
        >
          {{ isPreview ? '编辑' : '预览' }}
        </button>
      </div>
    </div>

    <textarea
      v-show="!isPreview"
      :id="id"
      ref="textareaRef"
      :value="modelValue"
      :rows="rows"
      :maxlength="maxlength"
      :placeholder="placeholder"
      class="rte-textarea"
      @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
      @keydown="handleKeydown"
    />

    <div
      v-if="isPreview"
      class="rte-preview-pane"
      :style="{ minHeight: `${rows * 24 + 22}px` }"
    >
      <FormattedRichText
        v-if="modelValue.trim()"
        :text="modelValue"
        :heading-base-level="headingBaseLevel"
        :emoji-size="20"
      />
      <span v-else class="rte-preview-empty">暂无内容</span>
    </div>
  </div>
</template>

<style scoped>
.rte-frame {
  border: 1px solid var(--hias-border-strong);
  border-radius: 10px;
  background: var(--hias-bg-surface);
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.rte-frame:focus-within {
  border-color: var(--vp-c-brand-1);
  background: var(--hias-bg-card);
}

.rte-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--hias-border);
  background: var(--hias-bg-card);
  border-radius: 9px 9px 0 0;
}

.rte-tools-left,
.rte-tools-right {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px;
}

.rte-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--hias-text-2);
  font-size: 13px;
  font-family: inherit;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}

.rte-btn:hover {
  background: var(--hias-bg-surface);
  color: var(--hias-text-1);
}

.rte-btn.is-open,
.rte-btn.is-active {
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
  border-color: rgba(14, 165, 233, 0.25);
}

.rte-icon-btn {
  width: 28px;
  padding: 0;
  font-size: 13.5px;
}

.rte-list-btn {
  min-width: 28px;
  padding: 0 6px;
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.rte-u {
  text-underline-offset: 2px;
}

.rte-heading-wrap {
  position: relative;
}

.rte-heading-btn {
  gap: 4px;
  font-weight: 500;
}

.rte-caret {
  font-size: 10px;
  opacity: 0.7;
}

.rte-heading-menu {
  position: absolute;
  left: 0;
  top: calc(100% + 5px);
  z-index: 50;
  min-width: 112px;
  padding: 5px;
  border-radius: 10px;
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-card);
  box-shadow: var(--hias-shadow-md);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.rte-heading-opt {
  text-align: left;
  border: none;
  background: transparent;
  color: var(--hias-text-1);
  padding: 6px 10px;
  border-radius: 7px;
  cursor: pointer;
  line-height: 1.3;
}

.rte-heading-opt:hover {
  background: var(--hias-bg-surface);
  color: var(--vp-c-brand-1);
}

.rte-heading-opt.is-lg {
  font-size: 16.5px;
  font-weight: 700;
}

.rte-heading-opt.is-md {
  font-size: 14.5px;
  font-weight: 700;
}

.rte-heading-opt.is-sm {
  font-size: 13.5px;
  font-weight: 600;
}

.rte-heading-opt.is-body {
  font-size: 13px;
  font-weight: 400;
  color: var(--hias-text-3);
  border-top: 1px solid var(--hias-border);
  margin-top: 2px;
  padding-top: 7px;
}

.rte-sep {
  width: 1px;
  height: 15px;
  background: var(--hias-border);
  margin: 0 3px;
}

.rte-preview-btn {
  font-size: 12.5px;
  padding: 0 9px;
}

.rte-emoji-bar :deep(.emoji-toggle-btn) {
  height: 28px;
  padding: 0 9px;
  border-radius: 6px;
  border-color: transparent;
  background: transparent;
  font-size: 12.5px;
}

.rte-emoji-bar :deep(.emoji-toggle-btn:hover),
.rte-emoji-bar :deep(.emoji-toggle-btn.is-open) {
  background: var(--hias-bg-surface);
  border-color: transparent;
}

.rte-emoji-bar :deep(.emoji-panel) {
  left: auto;
  right: 0;
}

.rte-textarea {
  display: block;
  width: 100%;
  border: none;
  background: transparent;
  color: var(--hias-text-1);
  font-size: 14.5px;
  line-height: 1.6;
  padding: 10px 13px;
  font-family: inherit;
  resize: vertical;
  border-radius: 0 0 9px 9px;
}

.rte-textarea:focus {
  outline: none;
}

.rte-preview-pane {
  padding: 11px 14px;
  background: var(--hias-bg-card);
  border-radius: 0 0 9px 9px;
}

.rte-preview-empty {
  font-size: 13.5px;
  color: var(--hias-text-3);
}

.rte-frame.is-compact .rte-toolbar {
  padding: 5px 6px;
  gap: 4px;
}

.rte-frame.is-compact .rte-btn {
  height: 26px;
  font-size: 12.5px;
}

.rte-frame.is-compact .rte-icon-btn {
  width: 26px;
}

.rte-frame.is-compact .rte-sep {
  margin: 0 1px;
}
</style>
