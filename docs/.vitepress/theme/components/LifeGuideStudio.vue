<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { currentMonth, validMonth } from '../../data/submission-fields'
import { useStudioDraft } from '../../data/studio-draft'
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
const { read, write, storageWarning, copyText: copy, manualCopy, copyStatus } = useStudioDraft()
let activeKey = ''
let restoring = false

const submissionEmail = computed(() => getSubmissionEmail())
const surveyUrl = computed(() => getLifeSurveyUrl())
const hasSurvey = computed(() => Boolean(surveyUrl.value))

const matchedExistingGuide = computed(
  () =>
    existingGuides.find((g) => g.title.trim() === form.title.trim()) || null,
)

const lastTarget = 'hias-life-guide-last-v4'
function persist() {
  write(activeKey, form)
  write(lastTarget, { mode: form.mode, title: form.title })
}

function loadGuide(mode: 'new' | 'update', title = '', clear = false) {
  restoring = true
  const guide = mode === 'update' ? existingGuides.find(g => g.title === title) : null
  activeKey = mode === 'new' ? 'hias-life-guide-draft-v4:new' : guide ? 'hias-life-guide-draft-v4:' + guide.repoPath : ''
  const draft = clear || !activeKey ? null : [read(activeKey), read(DRAFT_KEY)].find(v => v?.mode === mode &&
    (mode === 'new' || (v.title === title && (!v.targetRepoPath || v.targetRepoPath === guide?.repoPath))))
  const field = (key: string) => typeof draft?.[key] === 'string' ? draft[key] : ''
  Object.assign(form, { mode, title: mode === 'new' ? field('title') : guide?.title || '',
    targetRepoPath: guide?.repoPath || '', logistics: draft ? field('logistics') : guide?.logistics || '',
    details: field('details'), nickname: field('nickname'), verifiedMonth: field('verifiedMonth') })
  agreed.value = showPreview.value = false
  copyStatus.value = manualCopy.value = ''
  restoring = false
  if (activeKey) persist()
}

function switchMode(mode: 'new' | 'update') {
  if (mode !== form.mode) loadGuide(mode)
}

function clearDraft() {
  loadGuide(form.mode, form.title, true)
  copyStatus.value = '已清空当前草稿'
}

function syncFromUrlQuery() {
  const params = new URLSearchParams(location.search)
  const last = read(lastTarget) || read(DRAFT_KEY)
  const mode = params.get('mode') || last?.mode
  loadGuide(mode === 'update' ? 'update' : 'new', params.get('mode') ? params.get('guide') || '' : last?.title)
}

const moderationResult = computed(() =>
  moderateFields([
    { label: '办事主题', value: form.title },
    { label: '办事地点、时间、材料', value: form.logistics },
    { label: '详细说明', value: form.details },
    { label: '署名', value: form.nickname },
  ]),
)

const validationError = computed(() => {
  if (!moderationResult.value.ok) {
    return moderationResult.value.message || '内容未通过安全审核'
  }
  if (form.mode === 'update' && !matchedExistingGuide.value) return '请选择要更新的指南。'
  if (form.mode === 'new' && matchedExistingGuide.value) return '已有同名指南，请切换到更新模式。'
  if (!form.title.trim()) return '请填写办事主题'
  if (!validMonth(form.verifiedMonth || '')) return '实测月份须为本月或更早的月份。'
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
  if (validationError.value) return false
  return copy(text, successLabel)
}

async function handleCopyAndOpenSurvey() {
  if (validationError.value) return
  const copied = await copyText(plainPreview.value, '已复制卡片，正在打开腾讯文档问卷…')
  if (copied && surveyUrl.value) {
    window.open(surveyUrl.value, '_blank', 'noopener')
  }
}

onMounted(() => {
  syncFromUrlQuery()
  window.addEventListener('hias-route-changed', syncFromUrlQuery)
  window.addEventListener('popstate', syncFromUrlQuery)
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('hias-route-changed', syncFromUrlQuery)
    window.removeEventListener('popstate', syncFromUrlQuery)
  }
})

watch(form, () => {
  if (restoring || !activeKey) return
  manualCopy.value = copyStatus.value = ''
  persist()
}, { deep: true, flush: 'sync' })
</script>

<template>
  <main class="studio-shell">
    <div class="studio-container">
      <div class="top-row">
        <a :href="withBase('/life/')" class="back-link">← 办事指南</a>
        <a :href="withBase('/guide/life-template')" class="back-link">模板</a>
      </div>

      <header class="studio-header">
        <h1>投稿办事指南</h1>
        <div class="mode-switch" role="group" aria-label="投稿模式">
          <button
            type="button"
            class="mode-btn"
            :class="{ 'is-active': form.mode === 'new' }"
            :aria-pressed="form.mode === 'new'"
            @click="switchMode('new')"
          >
            新写指南
          </button>
          <button
            type="button"
            class="mode-btn"
            :class="{ 'is-active': form.mode === 'update' }"
            :aria-pressed="form.mode === 'update'"
            @click="switchMode('update')"
          >
            补充 / 纠错
          </button>
        </div>
      </header>
      <p v-if="storageWarning" role="alert">{{ storageWarning }}</p>

      <!-- 1. 自由填写办事主题 / 2. 办事地点、时间、材料 / 3. 详细说明 -->
      <section class="studio-card">
        <div class="field-group">
          <div class="label-row">
            <label class="field-label" for="guide-title">办事主题 *</label>
            <span class="char-counter">{{ form.title.length }} / 40</span>
          </div>
          <select v-if="form.mode === 'update'" id="guide-title" class="field-input" :value="form.title"
            @change="loadGuide('update', ($event.target as HTMLSelectElement).value)">
            <option value="" disabled>请选择已有指南</option>
            <option v-for="guide in existingGuides" :key="guide.repoPath" :value="guide.title">{{ guide.title }}</option>
          </select>
          <input v-else
            id="guide-title"
            v-model="form.title"
            type="text"
            maxlength="40"
            class="field-input"
            placeholder="例如：在读证明打印 / 双浦班车实测 / 校园卡补办"
          />
        </div>

        <div v-if="form.mode === 'new' || matchedExistingGuide" class="field-group mt-18">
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

        <div v-if="form.mode === 'new' || matchedExistingGuide" class="field-group mt-18">
          <div class="label-row">
            <label class="field-label" for="guide-details">详细说明 *</label>
            <span class="char-counter">
              {{ form.details.length }} / {{ FIELD_LIMITS.lifeDetails }}
            </span>
          </div>
          <RichTextEditor
            id="guide-details" :disabled="form.mode === 'update' && !matchedExistingGuide"
            v-model="form.details"
            :rows="6"
            :maxlength="FIELD_LIMITS.lifeDetails"
            heading-mode="guide"
            show-emoji
            placeholder="自由填写具体流程、窗口注意事项或避坑提醒（可使用上方工具栏设置标题字号、加粗、下划线、斜体与编号）"
          />
        </div>

        <div v-if="form.mode === 'new' || matchedExistingGuide" class="field-group mt-18">
          <label class="field-label" for="guide-verified">亲自办理或核实的月份（选填）</label>
          <input id="guide-verified" v-model="form.verifiedMonth" type="month" :max="currentMonth()" class="field-input" />
        </div>

        <div class="bottom-meta-row mt-18">
          <input
            v-model="form.nickname"
            type="text"
            :maxlength="FIELD_LIMITS.nickname"
            class="field-input nick-input"
            placeholder="公开昵称（留空即匿名）"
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

        <label v-if="manualCopy" role="alert">浏览器未允许复制，请全选下方文字手动复制。
          <textarea class="field-input" readonly :value="manualCopy" rows="6" @focus="($event.target as HTMLTextAreaElement).select()" />
        </label>
        <div role="status" v-if="copyStatus" class="feedback-box is-ok">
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
            :aria-disabled="!!validationError"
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
            :aria-disabled="!!validationError"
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
              :aria-pressed="previewTab === 'rendered'"
              @click="previewTab = 'rendered'"
            >
              排版预览
            </button>
            <button
              type="button"
              class="preview-tab"
              :class="{ 'is-active': previewTab === 'plain' }"
              :aria-pressed="previewTab === 'plain'"
              @click="previewTab = 'plain'"
            >
              纯文本
            </button>
            <button
              type="button"
              class="preview-tab"
              :class="{ 'is-active': previewTab === 'markdown' }"
              :aria-pressed="previewTab === 'markdown'"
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
  </main>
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
  text-decoration: underline;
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
  color: var(--hias-text-3);
  background: var(--hias-bg-surface);
  border-style: dashed;
  opacity: 1;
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
