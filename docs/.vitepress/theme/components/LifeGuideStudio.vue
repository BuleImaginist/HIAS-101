<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { withBase } from 'vitepress'
import { data as existingGuides } from '../../data/life.data'
import { SITE_CONFIG } from '../../data/site-config'
import { FIELD_LIMITS, moderateFields } from '../../data/content-moderation'
import {
  buildLifeGuideMailtoUrl,
  buildLifeNewFilePrUrl,
  buildPrefilledLifeGuideIssueUrl,
  buildRepoFileEditUrl,
  formatMarkdownLifeGuide,
  formatPlainLifeGuide,
  getLifeSurveyUrl,
  getSubmissionEmail,
} from '../../data/submit-adapters'
import RichTextEditor from './RichTextEditor.vue'
import FormattedRichText from './FormattedRichText.vue'
import RichEmojiText from './RichEmojiText.vue'
import type { LifeGuideSubmissionPayload } from '../../data/schema'

const DRAFT_KEY = 'hias-life-guide-draft-v3'

const form = reactive<LifeGuideSubmissionPayload>({
  mode: 'new',
  title: '',
  logistics: '',
  details: '',
  nickname: '',
  targetRepoPath: '',
  verifiedMonth: '',
})

const agreed = ref(false)
const showPreview = ref(false)
const previewTab = ref<'rendered' | 'plain' | 'markdown'>('rendered')
const copyStatus = ref('')

const submissionEmail = computed(() => getSubmissionEmail())
const surveyUrl = computed(() => getLifeSurveyUrl())
const hasSurvey = computed(() => Boolean(surveyUrl.value))

const matchedExistingGuide = computed(
  () =>
    existingGuides.find((g) => g.title.trim() === form.title.trim()) || null,
)

function applyGuideByTitle(title: string) {
  form.title = title
  const found = existingGuides.find((g) => g.title === title)
  if (!found) {
    form.targetRepoPath = ''
    return
  }
  form.targetRepoPath = found.repoPath
  if (!form.logistics.trim() && found.logistics) {
    form.logistics = found.logistics
  }
}

function switchMode(mode: 'new' | 'update') {
  form.mode = mode
  if (mode === 'new') form.targetRepoPath = ''
}

const moderationResult = computed(() =>
  moderateFields([
    { label: '办事主题', value: form.title },
    { label: '办事地点、时间、材料', value: form.logistics },
    { label: '详细说明', value: form.details },
    { label: '署名', value: form.nickname },
  ]),
)

function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

const validationError = computed(() => {
  if (!moderationResult.value.ok) {
    return moderationResult.value.message || '内容未通过安全审核'
  }
  if (!form.title.trim()) return '请填写办事主题'
  if (form.verifiedMonth && (!/^\d{4}-(0[1-9]|1[0-2])$/.test(form.verifiedMonth) || form.verifiedMonth > currentMonth())) return '实测月份须为本月或更早的月份。'
  if (form.details.trim().length < 8) return '请在详细说明中至少填写 8 个字'
  if (!agreed.value) return '请勾选底部的社区公约确认'
  return ''
})

const plainPreview = computed(() => formatPlainLifeGuide(form))
const markdownPreview = computed(() => formatMarkdownLifeGuide(form))
const renderedPreviewText = computed(() => {
  const parts: string[] = []
  if (form.title.trim()) parts.push(`## ${form.title.trim()}`)
  if (form.logistics.trim()) parts.push(form.logistics.trim())
  if (form.details.trim()) parts.push(form.details.trim())
  return parts.join('\n\n')
})

const lifeMailtoUrl = computed(() => buildLifeGuideMailtoUrl(form))
const prefilledIssueUrl = computed(() =>
  buildPrefilledLifeGuideIssueUrl(form),
)

const directEditPrUrl = computed(() => {
  if (form.mode === 'update' && matchedExistingGuide.value) {
    return buildRepoFileEditUrl(matchedExistingGuide.value.repoPath)
  }
  return buildLifeNewFilePrUrl(form.title)
})

async function copyText(text: string, successLabel: string) {
  if (validationError.value) return
  try {
    await navigator.clipboard.writeText(text)
    copyStatus.value = successLabel
  } catch {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand('copy')
    document.body.removeChild(textarea)
    copyStatus.value = successLabel
  }
  window.setTimeout(() => {
    copyStatus.value = ''
  }, 4500)
}

async function handleCopyAndOpenSurvey() {
  if (validationError.value) return
  await copyText(plainPreview.value, '已复制卡片，正在打开腾讯文档问卷…')
  if (surveyUrl.value) {
    window.open(surveyUrl.value, '_blank', 'noopener')
  }
}

function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    // ignore
  }
  form.title = ''
  form.logistics = ''
  form.details = ''
  form.verifiedMonth = ''
  form.nickname = ''
  agreed.value = false
  form.targetRepoPath = ''
  copyStatus.value = '已清空草稿'
  window.setTimeout(() => {
    copyStatus.value = ''
  }, 2000)
}

function syncFromUrlQuery() {
  if (typeof window === 'undefined') return
  const params = new URLSearchParams(window.location.search)
  const qMode = params.get('mode')
  const qGuide = params.get('guide')

  if (qMode === 'update') {
    form.mode = 'update'
    if (qGuide) applyGuideByTitle(qGuide)
  } else if (qMode === 'new') {
    form.mode = 'new'
    form.targetRepoPath = ''
  }
}

onMounted(() => {
  try {
    const saved = localStorage.getItem(DRAFT_KEY)
    if (saved) {
      const parsed = JSON.parse(saved)
      if (parsed && typeof parsed === 'object') Object.assign(form, parsed)
    }
  } catch {
    // ignore
  }

  syncFromUrlQuery()
  if (typeof window !== 'undefined') {
    window.addEventListener('hias-route-changed', syncFromUrlQuery)
    window.addEventListener('popstate', syncFromUrlQuery)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('hias-route-changed', syncFromUrlQuery)
    window.removeEventListener('popstate', syncFromUrlQuery)
  }
})

watch(
  () => ({ ...form }),
  (val) => {
    if (typeof window === 'undefined') return
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(val))
    } catch {
      // ignore
    }
  },
  { deep: true },
)
</script>

<template>
  <div class="studio-shell">
    <div class="studio-container">
      <div class="top-row">
        <a :href="withBase('/life/')" class="back-link">← 办事指南</a>
        <a :href="withBase('/guide/life-template')" class="back-link">模板</a>
      </div>

      <header class="studio-header">
        <h1>投稿办事指南</h1>
        <div class="mode-switch" role="tablist" aria-label="投稿模式">
          <button
            type="button"
            class="mode-btn"
            :class="{ 'is-active': form.mode === 'new' }"
            @click="switchMode('new')"
          >
            新写指南
          </button>
          <button
            type="button"
            class="mode-btn"
            :class="{ 'is-active': form.mode === 'update' }"
            @click="switchMode('update')"
          >
            补充 / 纠错
          </button>
        </div>
      </header>

      <!-- 1. 自由填写办事主题 / 2. 办事地点、时间、材料 / 3. 详细说明 -->
      <section class="studio-card">
        <div class="field-group">
          <div class="label-row">
            <label class="field-label" for="guide-title">办事主题 *</label>
            <span class="char-counter">{{ form.title.length }} / 40</span>
          </div>
          <input
            id="guide-title"
            v-model="form.title"
            type="text"
            maxlength="40"
            class="field-input"
            placeholder="例如：在读证明打印 / 双浦班车实测 / 校园卡补办"
          />
        </div>

        <div class="field-group mt-18">
          <div class="label-row">
            <label class="field-label" for="guide-logistics">办事地点、时间、材料</label>
            <span class="char-counter">
              {{ form.logistics.length }} / {{ FIELD_LIMITS.lifeLogistics }}
            </span>
          </div>
          <RichTextEditor
            id="guide-logistics"
            v-model="form.logistics"
            :rows="3"
            :maxlength="FIELD_LIMITS.lifeLogistics"
            heading-mode="guide"
            compact
            placeholder="自由填写办理地点或线上入口、开放/亲测时间及需带材料（例如：云艺行政楼一楼自助机；工作日 8:30–17:00；带校园卡、身份证）"
          />
        </div>

        <div class="field-group mt-18">
          <div class="label-row">
            <label class="field-label" for="guide-details">详细说明 *</label>
            <span class="char-counter">
              {{ form.details.length }} / {{ FIELD_LIMITS.lifeDetails }}
            </span>
          </div>
          <RichTextEditor
            id="guide-details"
            v-model="form.details"
            :rows="6"
            :maxlength="FIELD_LIMITS.lifeDetails"
            heading-mode="guide"
            show-emoji
            placeholder="自由填写具体流程、窗口注意事项或避坑提醒（可使用上方工具栏设置标题字号、加粗、下划线、斜体与编号）"
          />
        </div>

        <div class="field-group mt-18">
          <label class="field-label" for="guide-verified">亲自办理或核实的月份（选填）</label>
          <input id="guide-verified" v-model="form.verifiedMonth" type="month" :max="currentMonth()" class="field-input" />
        </div>

        <div class="bottom-meta-row mt-18">
          <input
            v-model="form.nickname"
            type="text"
            :maxlength="FIELD_LIMITS.nickname"
            class="field-input nick-input"
            placeholder="站点署名（选填）"
            aria-label="署名昵称"
          />
          <label class="agree-row">
            <input v-model="agreed" type="checkbox" />
            <span>
              遵守<a :href="withBase('/rules')">社区公约</a>，不含隐私信息
            </span>
          </label>
        </div>
      </section>

      <!-- 4. 投稿通道（原样保留） -->
      <section class="studio-card">
        <div
          v-if="validationError"
          class="validation-hint"
          :class="{ 'is-danger': !moderationResult.ok }"
        >
          {{ validationError }}
        </div>

        <div v-if="copyStatus" class="feedback-box is-ok">
          {{ copyStatus }}
        </div>

        <p class="no-github-tip">
          邮件收件人可见发件地址，公开 Issue 和 PR 会显示 GitHub 账号。<br />
          <strong>无 GitHub 账号（推荐）</strong>：直接点击「邮件投稿」发送至
          <code>{{ submissionEmail }}</code>。
          <template v-if="hasSurvey">
            也可直接填写
            <a :href="surveyUrl" target="_blank" rel="noopener">办事指南收集表</a>。
          </template>
        </p>

        <div class="submit-actions">
          <button
            v-if="hasSurvey"
            type="button"
            class="hias-btn hias-btn-primary btn-act"
            :disabled="Boolean(validationError)"
            @click="handleCopyAndOpenSurvey"
          >
            复制并打开腾讯文档问卷 →
          </button>

          <a
            v-if="submissionEmail"
            :href="validationError ? undefined : lifeMailtoUrl"
            class="hias-btn btn-act"
            :class="[
              hasSurvey ? 'hias-btn-secondary' : 'hias-btn-primary',
              { 'is-disabled-link': Boolean(validationError) },
            ]"
          >
            邮件投稿（免 GitHub）→
          </a>

          <button
            type="button"
            class="hias-btn hias-btn-secondary btn-act"
            :disabled="Boolean(validationError)"
            @click="
              copyText(
                plainPreview,
                `已复制纯文本卡片，可直接发送至 ${submissionEmail} 或粘贴到腾讯文档问卷。`,
              )
            "
          >
            复制文本卡片
          </button>

          <a
            :href="validationError ? undefined : prefilledIssueUrl"
            target="_blank"
            rel="noopener"
            class="hias-btn hias-btn-secondary btn-act"
            :class="{ 'is-disabled-link': Boolean(validationError) }"
          >
            GitHub Issue 提交 →
          </a>

          <button
            type="button"
            class="hias-btn hias-btn-secondary btn-act"
            :disabled="Boolean(validationError)"
            @click="copyText(markdownPreview, '已复制 Markdown')"
          >
            复制 Markdown
          </button>

          <a
            :href="directEditPrUrl"
            target="_blank"
            rel="noopener"
            class="hias-btn hias-btn-secondary btn-act"
          >
            {{ form.mode === 'update' && matchedExistingGuide ? '网页改一行 PR →' : '网页新建 PR →' }}
          </a>
        </div>

        <div class="utility-row">
          <button
            type="button"
            class="text-btn"
            @click="showPreview = !showPreview"
          >
            {{ showPreview ? '收起预览' : '预览生成内容' }}
          </button>
          <button type="button" class="text-btn is-danger" @click="clearDraft">
            清空草稿
          </button>
        </div>

        <div v-if="showPreview" class="preview-box">
          <div class="preview-tabs">
            <button
              type="button"
              class="preview-tab"
              :class="{ 'is-active': previewTab === 'rendered' }"
              @click="previewTab = 'rendered'"
            >
              排版预览
            </button>
            <button
              type="button"
              class="preview-tab"
              :class="{ 'is-active': previewTab === 'plain' }"
              @click="previewTab = 'plain'"
            >
              纯文本
            </button>
            <button
              type="button"
              class="preview-tab"
              :class="{ 'is-active': previewTab === 'markdown' }"
              @click="previewTab = 'markdown'"
            >
              Markdown
            </button>
          </div>
          <div v-if="previewTab === 'rendered'" class="preview-rendered">
            <FormattedRichText
              v-if="renderedPreviewText"
              :text="renderedPreviewText"
              :heading-base-level="2"
            />
            <span v-else class="preview-empty">请先填写主题或说明</span>
          </div>
          <pre v-else-if="previewTab === 'plain'" class="preview-pre"><RichEmojiText :text="plainPreview" :emoji-size="18" /></pre>
          <pre v-else class="preview-pre">{{ markdownPreview }}</pre>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.studio-shell {
  background: var(--hias-bg-canvas);
  min-height: calc(100vh - var(--vp-nav-height));
  padding: 32px 20px 80px;
}

.studio-container {
  max-width: 740px;
  margin: 0 auto;
}

.top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.back-link {
  font-size: 14px;
  color: var(--hias-text-3);
  text-decoration: none;
}

.back-link:hover {
  color: var(--vp-c-brand-1);
}

.studio-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
  margin-bottom: 20px;
}

.studio-header h1 {
  margin: 0;
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.025em;
  color: var(--hias-text-1);
}

.mode-switch {
  display: inline-flex;
  padding: 3px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-bg-surface);
  border: 1px solid var(--hias-border);
  gap: 3px;
}

.mode-btn {
  border: none;
  background: transparent;
  color: var(--hias-text-2);
  font-size: 13.5px;
  font-weight: 600;
  padding: 7px 15px;
  border-radius: var(--hias-radius-pill);
  cursor: pointer;
}

.mode-btn.is-active {
  background: var(--hias-bg-card);
  color: var(--vp-c-brand-1);
  box-shadow: var(--hias-shadow-xs);
}

.studio-card {
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-lg);
  padding: 24px;
  margin-bottom: 16px;
}

.mt-18 {
  margin-top: 18px;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.field-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--hias-text-1);
}

.char-counter {
  font-size: 12.5px;
  color: var(--hias-text-3);
  font-variant-numeric: tabular-nums;
}

.field-input {
  width: 100%;
  border-radius: 10px;
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-surface);
  color: var(--hias-text-1);
  font-size: 14.5px;
  line-height: 1.55;
  padding: 9px 13px;
  font-family: inherit;
}

.field-input:focus {
  outline: none;
  border-color: var(--vp-c-brand-1);
  background: var(--hias-bg-card);
}

.bottom-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.nick-input {
  max-width: 240px;
}

.agree-row {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13.5px;
  color: var(--hias-text-2);
  cursor: pointer;
}

.agree-row input {
  accent-color: var(--vp-c-brand-1);
}

.agree-row a {
  color: var(--vp-c-brand-1);
  text-decoration: none;
}

.validation-hint {
  margin-bottom: 14px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--hias-star-bg);
  color: var(--hias-star);
  font-size: 13.5px;
}

.validation-hint.is-danger {
  background: var(--hias-rose-bg);
  color: var(--hias-rose);
}

.feedback-box.is-ok {
  margin-bottom: 14px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--hias-emerald-bg);
  color: var(--hias-emerald);
  font-size: 13.5px;
}

.no-github-tip {
  margin: 0 0 14px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--hias-bg-surface);
  border: 1px solid var(--hias-border);
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--hias-text-2);
}

.no-github-tip code {
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  color: var(--vp-c-brand-1);
}

.no-github-tip a {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
}

.submit-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.btn-act {
  padding: 10px 16px;
  font-size: 14px;
}

.is-disabled-link {
  pointer-events: none;
  opacity: 0.42;
}

.utility-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--hias-border);
}

.text-btn {
  border: none;
  background: transparent;
  color: var(--hias-text-2);
  font-size: 13.5px;
  cursor: pointer;
  padding: 4px 0;
}

.text-btn:hover {
  color: var(--vp-c-brand-1);
}

.text-btn.is-danger:hover {
  color: var(--hias-rose);
}

.preview-box {
  margin-top: 14px;
  border-radius: 10px;
  border: 1px solid var(--hias-border);
  background: var(--hias-bg-surface);
  overflow: hidden;
}

.preview-tabs {
  display: flex;
  gap: 4px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--hias-border);
  background: var(--hias-bg-card);
}

.preview-tab {
  border: none;
  background: transparent;
  color: var(--hias-text-3);
  font-size: 13px;
  font-weight: 500;
  padding: 5px 10px;
  border-radius: 6px;
  cursor: pointer;
}

.preview-tab.is-active {
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
  font-weight: 600;
}

.preview-rendered {
  padding: 16px;
  background: var(--hias-bg-card);
}

.preview-empty {
  font-size: 13.5px;
  color: var(--hias-text-3);
}

.preview-pre {
  margin: 0;
  padding: 14px 16px;
  font-size: 13px;
  line-height: 1.65;
  color: var(--hias-text-1);
  white-space: pre-wrap;
  word-break: break-word;
  font-family: var(--vp-font-family-mono);
}

@media (max-width: 640px) {
  .studio-card {
    padding: 18px;
  }

  .nick-input {
    max-width: 100%;
  }
}
</style>
