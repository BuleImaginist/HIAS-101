<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { withBase } from 'vitepress'
import { data as existingCourses } from '../../data/courses.data'
import { SITE_CONFIG } from '../../data/site-config'
import {
  FIELD_LIMITS,
  moderateFields,
} from '../../data/content-moderation'
import {
  buildCourseGitHubEditUrl,
  buildPrefilledGitHubIssueUrl,
  buildReviewMailtoUrl,
  formatMarkdownReview,
  formatPlainReview,
  getCourseSurveyUrl,
  getSubmissionEmail,
  isWebhookSubmissionEnabled,
  submitReviewViaWebhook,
} from '../../data/submit-adapters'
import { saveLocalReviewPreview } from '../../data/review-leaderboard-store'
import RichTextEditor from './RichTextEditor.vue'
import FormattedRichText from './FormattedRichText.vue'
import RichEmojiText from './RichEmojiText.vue'
import type { CourseScores, GradeBandKey, ReviewSubmissionPayload } from '../../data/schema'

const LEGACY_DRAFT_KEY = 'hias-course-review-draft-v4'
const DRAFT_KEY = 'hias-course-review-draft-v5'
const MAX_TAGS = 8

const guidingQuestions = [
  '这门课适合什么基础？',
  '平时每周大约投入多久？',
  '考核怎么准备？',
  '选课前你最希望知道什么？',
]

const filterCollege = ref('全部')
const courseSearch = ref('')
const activeTagCatId = ref<string>(SITE_CONFIG.tagCategories[0].id)

const emptyScores = (): CourseScores => ({ overall: 0, grading: 0, workload: 0, gain: 0 })
const reviewId = ref('')
function newReviewId() {
  return 'r-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2))
}

const form = reactive<Omit<ReviewSubmissionPayload, 'scores'> & { scores: CourseScores }>({
  mode: 'append',
  courseTitle: existingCourses[0]?.title || '',
  college: existingCourses[0]?.college || SITE_CONFIG.colleges[0].name,
  courseType: existingCourses[0]?.courseType || '专业课',
  credits: existingCourses[0]?.credits || '',
  teacher: existingCourses[0]?.teachers.join('、') || '',
  term: SITE_CONFIG.termPresets[0],
  scores: emptyScores(),
  gradeBand: '',
  tags: [],
  attendanceAndWorkload: '',
  examAndGrading: '',
  takeawaysAndTips: '',
  recommendedFor: '',
  nickname: '',
  includeInLeaderboard: false,
  honeypot: '',
})

const customTerm = ref('')
const agreed = ref(false)
const restoredLegacyDefaults = ref(false)
const showPreview = ref(false)
const previewTab = ref<'rendered' | 'plain' | 'markdown'>('rendered')
const copyStatus = ref('')
const previewSaved = ref(false)
const isSubmittingWebhook = ref(false)
const webhookResult = ref<{ ok: boolean; message: string; issueUrl?: string } | null>(null)
const suppressAutoSelect = ref(false)
const takeawaysEditorRef = ref<InstanceType<typeof RichTextEditor> | null>(null)

const hasWebhook = computed(() => isWebhookSubmissionEnabled())
const submissionEmail = computed(() => getSubmissionEmail())
const surveyUrl = computed(() => getCourseSurveyUrl())
const hasSurvey = computed(() => Boolean(surveyUrl.value))

const collegeCounts = computed(() => {
  const counts: Record<string, number> = {}
  for (const c of existingCourses) {
    counts[c.college] = (counts[c.college] || 0) + 1
  }
  return counts
})

const filteredCourses = computed(() => {
  const q = courseSearch.value.trim().toLowerCase()
  return existingCourses.filter((c) => {
    if (filterCollege.value !== '全部' && c.college !== filterCollege.value) {
      return false
    }
    if (q) {
      const target = `${c.title} ${c.college} ${c.collegeShort} ${c.courseType}`.toLowerCase()
      if (!target.includes(q)) return false
    }
    return true
  })
})

const selectedCourseObj = computed(
  () => existingCourses.find((c) => c.title === form.courseTitle) || null,
)

const activeTagCategory = computed(
  () =>
    SITE_CONFIG.tagCategories.find((c) => c.id === activeTagCatId.value) ||
    SITE_CONFIG.tagCategories[0],
)

function countSelectedInCategory(catId: string): number {
  const cat = SITE_CONFIG.tagCategories.find((c) => c.id === catId)
  if (!cat) return 0
  const all = new Set(cat.subGroups.flatMap((g) => g.tags))
  return form.tags.filter((t) => all.has(t)).length
}

const scoreDimensions: Array<{
  key: keyof CourseScores
  label: string
  hint: string
  labels: string[]
}> = [
  {
    key: 'overall',
    label: '综合推荐',
    hint: '整体体验是否值得选',
    labels: ['快逃！', '有点劝退', '中规中矩', '值得冲', '闭眼锁死'],
  },
  {
    key: 'grading',
    label: '给分友好',
    hint: '拿高分难易程度',
    labels: ['杀手出没', '严师出高徒', '正常发挥', '比较友好', '超级奶妈'],
  },
  {
    key: 'workload',
    label: '轻松程度',
    hint: '星越多代表负担越轻',
    labels: ['爆肝预警', '略微费肝', '节奏适中', '比较丝滑', '摸鱼天堂'],
  },
  {
    key: 'gain',
    label: '课程收获',
    hint: '知识与科研帮助度',
    labels: ['听了个寂寞', '浅尝辄止', '有点东西', '收获满满', '打通任督二脉'],
  },
]

const effectiveTerm = computed(() =>
  form.term === '自定义' ? customTerm.value.trim() || '2026 秋' : form.term,
)

const selectedScores = computed(() => scoreDimensions.map(({ key }) => form.scores[key]))
const completeScores = computed(() => selectedScores.value.every((v) => Number.isInteger(v) && v >= 1 && v <= 5))

const normalizedPayload = computed<ReviewSubmissionPayload>(() => ({
  ...form,
  mode: 'append',
  teacher: form.teacher.trim().toUpperCase(),
  scores: completeScores.value ? { ...form.scores } : null,
  nickname: form.includeInLeaderboard ? form.nickname.trim() : '',
  term: effectiveTerm.value,
}))

const moderationResult = computed(() =>
  moderateFields([
    { label: '课程收获与避雷建议', value: form.takeawaysAndTips },
    { label: '考勤与平时任务', value: form.attendanceAndWorkload },
    { label: '考核方式与给分体验', value: form.examAndGrading },
    { label: '推荐人群', value: form.recommendedFor },
    { label: '上榜署名昵称', value: form.includeInLeaderboard ? form.nickname : '' },
    { label: '授课教师', value: form.teacher },
  ]),
)

const validationError = computed(() => {
  if (!moderationResult.value.ok) {
    return moderationResult.value.message || '内容未通过社区安全审核，请修改后重试'
  }
  if (!form.courseTitle.trim()) return '请从 26 秋课程列表中选择要评价的课程'
  if (form.takeawaysAndTips.trim().length < 10) {
    return '请在「课程收获与避雷建议」中至少填写 10 个字'
  }
  if (!completeScores.value && selectedScores.value.some((v) => v > 0)) return '请补齐四项评分，或点「清除评分」只提交文字。'
  if (form.includeInLeaderboard && !form.nickname.trim()) {
    return '已勾选参与用户评价数排行榜，请填写一个署名昵称（或取消勾选以不署名）'
  }
  if (!agreed.value) return '请先勾选底部的社区规定确认'
  return ''
})

const plainPreview = computed(() => formatPlainReview(normalizedPayload.value))
const markdownPreview = computed(() => formatMarkdownReview(normalizedPayload.value, reviewId.value))
const reviewMailtoUrl = computed(() =>
  buildReviewMailtoUrl(normalizedPayload.value),
)
const prefilledIssueUrl = computed(() =>
  buildPrefilledGitHubIssueUrl(normalizedPayload.value),
)
const courseEditPrUrl = computed(() =>
  buildCourseGitHubEditUrl(form.college, form.courseTitle),
)

function selectExistingCourse(title: string) {
  form.courseTitle = title
  const found = existingCourses.find((c) => c.title === title)
  if (found) {
    form.college = found.college
    form.courseType = found.courseType
    form.credits = found.credits
    form.teacher = found.teachers.join('、')
  }
}

watch(filteredCourses, (list) => {
  if (suppressAutoSelect.value) return
  if (list.length > 0 && !list.some((c) => c.title === form.courseTitle)) {
    selectExistingCourse(list[0].title)
  }
})

async function handleWebhookSubmit() {
  if (validationError.value || isSubmittingWebhook.value) return
  isSubmittingWebhook.value = true
  webhookResult.value = null
  const res = await submitReviewViaWebhook(normalizedPayload.value)
  webhookResult.value = res
  isSubmittingWebhook.value = false
  if (res.ok) {
    clearDraft(true)
  }
}

function toggleTag(tag: string) {
  const idx = form.tags.indexOf(tag)
  if (idx >= 0) {
    form.tags.splice(idx, 1)
  } else if (form.tags.length < MAX_TAGS) {
    form.tags.push(tag)
  }
}

const renderedReviewPreview = computed(() => {
  const sections: string[] = []
  if (form.takeawaysAndTips.trim()) sections.push(form.takeawaysAndTips.trim())
  if (form.attendanceAndWorkload.trim()) {
    sections.push(`**考勤与平时任务**\n${form.attendanceAndWorkload.trim()}`)
  }
  if (form.examAndGrading.trim()) {
    sections.push(`**考核方式与给分体验**\n${form.examAndGrading.trim()}`)
  }
  return sections.join('\n\n')
})

function insertQuestionPrompt(question: string) {
  const snippet = `${form.takeawaysAndTips.trim() ? '\n' : ''}${question} `
  if (takeawaysEditorRef.value) {
    takeawaysEditorRef.value.insertAtCursor(snippet)
    return
  }
  if (form.takeawaysAndTips.length + snippet.length <= FIELD_LIMITS.takeawaysAndTips) {
    form.takeawaysAndTips += snippet
  }
}

function handleSaveLocalPreview() {
  if (validationError.value || !selectedCourseObj.value) return
  const saved = saveLocalReviewPreview({
    courseTitle: selectedCourseObj.value.title,
    courseUrl: selectedCourseObj.value.url,
    college: selectedCourseObj.value.college,
    collegeShort: selectedCourseObj.value.collegeShort,
    term: effectiveTerm.value,
    teacher: form.teacher.trim().toUpperCase(),
    scores: normalizedPayload.value.scores,
    gradeBand: form.gradeBand,
    tags: [...form.tags],
    attendance: form.attendanceAndWorkload,
    grading: form.examAndGrading,
    takeaways: form.takeawaysAndTips,
    recommendedFor: form.recommendedFor,
    nickname: form.nickname.trim(),
    includeInLeaderboard: form.includeInLeaderboard,
  })
  previewSaved.value = Boolean(saved)
  if (!saved) {
    copyStatus.value = '浏览器未能保存本机预览，可以复制文本卡片备份。'
    return
  }
  copyStatus.value =
    `已在本机保存效果预览（仅自己可见），正式公开收录仍请通过上方邮箱（${submissionEmail.value}）/ 腾讯文档问卷 / GitHub Issue / PR 通道提交。`
}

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
  }, 5500)
}

async function handleCopyAndOpenSurvey() {
  if (validationError.value) return
  await copyText(plainPreview.value, '已复制整理好的评课卡片，正在打开腾讯文档问卷…')
  if (surveyUrl.value) {
    window.open(surveyUrl.value, '_blank', 'noopener')
  }
}

function clearDraft(resetFields = true) {
  try {
    localStorage.removeItem(DRAFT_KEY)
    localStorage.removeItem(LEGACY_DRAFT_KEY)
  } catch {
    // ignore
  }
  if (resetFields) {
    form.attendanceAndWorkload = ''
    form.examAndGrading = ''
    form.takeawaysAndTips = ''
    form.recommendedFor = ''
    form.gradeBand = ''
    form.tags = []
    form.scores = emptyScores()
    form.includeInLeaderboard = false
    form.nickname = ''
    agreed.value = false
    restoredLegacyDefaults.value = false
    reviewId.value = newReviewId()
    previewSaved.value = false
    copyStatus.value = '已清空草稿'
    window.setTimeout(() => {
      copyStatus.value = ''
    }, 2000)
  }
}

function syncFromUrlQuery() {
  if (typeof window === 'undefined') return
  const params = new URLSearchParams(window.location.search)
  const qCourse = params.get('course')
  const qCollege = params.get('college')

  suppressAutoSelect.value = true
  if (qCollege && SITE_CONFIG.colleges.some((c) => c.name === qCollege)) {
    filterCollege.value = qCollege
  }

  if (qCourse) {
    const found = existingCourses.find((c) => c.title === qCourse)
    if (found) {
      filterCollege.value = found.college
      courseSearch.value = ''
      selectExistingCourse(found.title)
    }
  }
  window.setTimeout(() => {
    suppressAutoSelect.value = false
  }, 0)
}

onMounted(() => {
  reviewId.value = newReviewId()
  try {
    const saved = localStorage.getItem(DRAFT_KEY) ?? localStorage.getItem(LEGACY_DRAFT_KEY)
    if (saved) {
      const parsed = JSON.parse(saved)
      if (parsed && typeof parsed === 'object') {
        const { draftVersion, reviewId: savedId, ...draft } = parsed
        Object.assign(form, draft)
        if (draftVersion === 2 && typeof savedId === 'string' && /^r-[a-zA-Z0-9_-]+$/.test(savedId)) reviewId.value = savedId
        if (!draft.scores || typeof draft.scores !== 'object') form.scores = emptyScores()
        if (!Array.isArray(draft.tags)) form.tags = []
        if (draftVersion !== 2) {
          restoredLegacyDefaults.value = true
          form.includeInLeaderboard = false
          if (selectedScores.value.every((v) => v === 4)) form.scores = emptyScores()
          if (form.tags.length === 1 && form.tags[0] === '给分奶妈') form.tags = []
        }
        form.mode = 'append'
        if (
          form.term !== '自定义' &&
          !(SITE_CONFIG.termPresets as readonly string[]).includes(form.term)
        ) {
          form.term = SITE_CONFIG.termPresets[0]
        }
        if (!existingCourses.some((c) => c.title === form.courseTitle) && existingCourses[0]) {
          selectExistingCourse(existingCourses[0].title)
        }
      }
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
  () => ({ ...form, scores: { ...form.scores }, tags: [...form.tags] }),
  (val) => {
    if (typeof window === 'undefined') return
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...val, draftVersion: 2, reviewId: reviewId.value }))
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
      <header class="studio-header">
        <div class="studio-top-nav">
          <a :href="withBase('/courses/')" class="back-link">← 选课经验</a>
          <a :href="withBase('/guide/contribute')" class="back-link">投稿说明</a>
        </div>
        <h1>写课程评价</h1>
      </header>

      <!-- Step 1 -->
      <section class="studio-card">
        <div class="step-heading">
          <span class="step-badge">01</span>
          <h2>选择课程</h2>
        </div>

        <div class="grid-2">
          <div class="field-group">
            <label class="field-label" for="college-filter">按开课单位筛选</label>
            <select
              id="college-filter"
              v-model="filterCollege"
              class="field-input"
            >
              <option value="全部">
                全部单位（{{ existingCourses.length }} 门）
              </option>
              <option
                v-for="col in SITE_CONFIG.colleges"
                :key="col.name"
                :value="col.name"
              >
                {{ col.name }}（{{ collegeCounts[col.name] || 0 }} 门）
              </option>
            </select>
          </div>

          <div class="field-group">
            <label class="field-label" for="course-search">快速定位课程名</label>
            <input
              id="course-search"
              v-model="courseSearch"
              type="search"
              maxlength="40"
              class="field-input"
              placeholder="输入关键词筛选，如：深度学习 / 量子力学"
            />
          </div>
        </div>

        <div class="field-group mt-16">
          <label class="field-label" for="existing-course">
            选择课程 *
            <span class="label-note">（当前可选 {{ filteredCourses.length }} 门）</span>
          </label>
          <select
            id="existing-course"
            :value="form.courseTitle"
            class="field-input"
            :disabled="filteredCourses.length === 0"
            @change="selectExistingCourse(($event.target as HTMLSelectElement).value)"
          >
            <option v-if="filteredCourses.length === 0" value="">
              未找到匹配课程，请清空上方筛选词
            </option>
            <option
              v-for="item in filteredCourses"
              :key="item.url"
              :value="item.title"
            >
              [{{ item.collegeShort }}] {{ item.title }}
            </option>
          </select>
        </div>

        <div v-if="selectedCourseObj" class="selected-meta">
          <span>{{ selectedCourseObj.college }}</span>
          <span>·</span>
          <span>{{ selectedCourseObj.courseType }}</span>
          <span v-if="selectedCourseObj.credits">· {{ selectedCourseObj.credits }}</span>
        </div>

        <div class="grid-2 mt-18">
          <div class="field-group">
            <div class="label-row">
              <label class="field-label" for="teacher-input">授课教师（首字母大写）</label>
              <span class="char-counter">
                {{ form.teacher.length }} / {{ FIELD_LIMITS.teacher }}
              </span>
            </div>
            <input
              id="teacher-input"
              v-model="form.teacher"
              type="text"
              :maxlength="FIELD_LIMITS.teacher"
              class="field-input"
              placeholder="如：ZS（拼音首字母大写）"
            />
          </div>

          <div class="field-group">
            <label class="field-label">修读学期（2026 秋起）</label>
            <div class="chip-row">
              <button
                v-for="t in SITE_CONFIG.termPresets"
                :key="t"
                type="button"
                class="choice-chip"
                :class="{ 'is-selected': form.term === t }"
                @click="form.term = t"
              >
                {{ t }}
              </button>
              <button
                type="button"
                class="choice-chip"
                :class="{ 'is-selected': form.term === '自定义' }"
                @click="form.term = '自定义'"
              >
                自定义
              </button>
            </div>
            <input
              v-if="form.term === '自定义'"
              v-model="customTerm"
              type="text"
              :maxlength="FIELD_LIMITS.customTerm"
              class="field-input mt-10"
              placeholder="例如：2029 春"
            />
          </div>
        </div>
      </section>

      <!-- Step 2: 评分 + 匿名成绩区间 + 8 大类全面标签 -->
      <section class="studio-card">
        <div class="step-heading">
          <span class="step-badge">02</span>
          <h2>评分、成绩区间与标签（选填）</h2>
        </div>

        <p v-if="restoredLegacyDefaults" class="rating-hint">已恢复旧草稿的文字。与旧版预填相同的评分和标签，请按你的体验重新选择。</p>
        <div class="rating-list">
          <div
            v-for="dim in scoreDimensions"
            :key="dim.key"
            class="rating-row"
          >
            <div class="rating-info">
              <span class="rating-name">{{ dim.label }}</span>
              <span class="rating-hint">{{ dim.hint }}</span>
            </div>
            <div class="star-picker">
              <button
                v-for="n in 5"
                :key="n"
                type="button"
                class="star-btn"
                :class="{ 'is-on': n <= form.scores[dim.key] }"
                :aria-label="`${dim.label} ${n} 分`"
                :aria-pressed="form.scores[dim.key] === n"
                @click="form.scores[dim.key] = n"
              >
                ★
              </button>
              <span class="star-desc">
                {{ dim.labels[form.scores[dim.key] - 1] || '未评分' }}
              </span>
            </div>
          </div>
        </div>

        <button v-if="selectedScores.some(v => v > 0)" type="button" class="back-link" @click="form.scores = emptyScores()">清除评分</button>

        <div class="grade-section">
          <div class="tag-group-label">
            匿名成绩区间（选填，聚合展示避免少量评价偏差）
          </div>
          <div class="chip-row">
            <button
              type="button"
              class="choice-chip"
              :class="{ 'is-selected': form.gradeBand === '' }"
              @click="form.gradeBand = ''"
            >
              暂不透露
            </button>
            <button
              v-for="g in SITE_CONFIG.gradeBands"
              :key="g.key"
              type="button"
              class="choice-chip"
              :class="{ 'is-selected': form.gradeBand === g.key }"
              @click="form.gradeBand = g.key as GradeBandKey"
            >
              {{ g.label }}
            </button>
          </div>
        </div>

        <div class="tag-studio">
          <div class="label-row">
            <div class="tag-group-label">
              选择课程标签（覆盖 8 大维度，最多选 {{ MAX_TAGS }} 个）
            </div>
            <span class="char-counter">{{ form.tags.length }} / {{ MAX_TAGS }}</span>
          </div>

          <div v-if="form.tags.length > 0" class="selected-tags-bar">
            <button
              v-for="t in form.tags"
              :key="t"
              type="button"
              class="selected-tag-pill"
              @click="toggleTag(t)"
            >
              #{{ t }} ×
            </button>
          </div>

          <div class="tag-cat-tabs" role="tablist" aria-label="标签分类">
            <button
              v-for="cat in SITE_CONFIG.tagCategories"
              :key="cat.id"
              type="button"
              class="cat-tab-btn"
              :class="{ 'is-active': activeTagCatId === cat.id }"
              @click="activeTagCatId = cat.id"
            >
              <span>{{ cat.shortName }}</span>
              <span
                v-if="countSelectedInCategory(cat.id) > 0"
                class="cat-tab-cnt"
              >
                {{ countSelectedInCategory(cat.id) }}
              </span>
            </button>
          </div>

          <div class="tag-cat-body">
            <div
              v-for="sub in activeTagCategory.subGroups"
              :key="sub.label"
              class="sub-tag-group"
            >
              <div class="sub-group-title">{{ sub.label }}</div>
              <div class="chip-row">
                <button
                  v-for="tag in sub.tags"
                  :key="tag"
                  type="button"
                  class="choice-chip"
                  :class="{ 'is-selected': form.tags.includes(tag) }"
                  :disabled="!form.tags.includes(tag) && form.tags.length >= MAX_TAGS"
                  @click="toggleTag(tag)"
                >
                  #{{ tag }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Step 3 -->
      <section class="studio-card">
        <div class="step-heading">
          <span class="step-badge">03</span>
          <h2>真实体验与榜单设置</h2>
        </div>

        <input
          v-model="form.honeypot"
          type="text"
          tabindex="-1"
          autocomplete="off"
          class="honeypot-field"
          aria-hidden="true"
        />

        <div class="question-prompts">
          <div class="qp-label">最值得回答的 4 个问题（点击可快速插入提问句）：</div>
          <div class="qp-chips">
            <button
              v-for="q in guidingQuestions"
              :key="q"
              type="button"
              class="qp-chip"
              @click="insertQuestionPrompt(q)"
            >
              + {{ q }}
            </button>
          </div>
        </div>

        <div class="field-group">
          <div class="label-row">
            <label class="field-label" for="takeaways">
              课程收获与避雷建议 * <span class="label-note">（10–{{ FIELD_LIMITS.takeawaysAndTips }} 字）</span>
            </label>
            <span
              class="char-counter"
              :class="{ 'is-near': form.takeawaysAndTips.length >= FIELD_LIMITS.takeawaysAndTips - 40 }"
            >
              {{ form.takeawaysAndTips.length }} / {{ FIELD_LIMITS.takeawaysAndTips }}
            </span>
          </div>
          <RichTextEditor
            id="takeaways"
            ref="takeawaysEditorRef"
            v-model="form.takeawaysAndTips"
            :rows="5"
            :maxlength="FIELD_LIMITS.takeawaysAndTips"
            heading-mode="review"
            show-emoji
            placeholder="例如：内容体系清晰，对写论文/做实验帮助挺大；第 13 周大作业和期末撞期，建议提前组队..."
          />
        </div>

        <div class="grid-2 mt-18">
          <div class="field-group">
            <div class="label-row">
              <label class="field-label" for="attendance">考勤与平时任务（选填）</label>
              <span class="char-counter">
                {{ form.attendanceAndWorkload.length }} / {{ FIELD_LIMITS.attendanceAndWorkload }}
              </span>
            </div>
            <RichTextEditor
              id="attendance"
              v-model="form.attendanceAndWorkload"
              :rows="3"
              :maxlength="FIELD_LIMITS.attendanceAndWorkload"
              heading-mode="review"
              compact
              placeholder="例如：随机点名 2 次，共 3 次作业，整体负担适中"
            />
          </div>

          <div class="field-group">
            <div class="label-row">
              <label class="field-label" for="grading">考核方式与给分体验（选填）</label>
              <span class="char-counter">
                {{ form.examAndGrading.length }} / {{ FIELD_LIMITS.examAndGrading }}
              </span>
            </div>
            <RichTextEditor
              id="grading"
              v-model="form.examAndGrading"
              :rows="3"
              :maxlength="FIELD_LIMITS.examAndGrading"
              heading-mode="review"
              compact
              placeholder="例如：平时 40% + 期末论文 60%，认真写拿到 90+ 难度不大"
            />
          </div>
        </div>

        <div class="field-group mt-18">
          <div class="label-row">
            <label class="field-label" for="recommended">推荐人群（选填）</label>
            <span class="char-counter">
              {{ form.recommendedFor.length }} / {{ FIELD_LIMITS.recommendedFor }}
            </span>
          </div>
          <input
            id="recommended"
            v-model="form.recommendedFor"
            type="text"
            :maxlength="FIELD_LIMITS.recommendedFor"
            class="field-input"
            placeholder="例如：研一新生 / 想夯实基础的同学"
          />
        </div>

        <div class="leaderboard-opt-box">
          <label class="lb-switch-row">
            <input v-model="form.includeInLeaderboard" type="checkbox" />
            <div>
              <div class="lb-switch-title">参与「用户评价数排行榜」统计</div>
              <div class="lb-switch-desc">
                勾选后，本站展示昵称并计入贡献榜。留空可不署名。公开 Issue 和 PR 会显示 GitHub 账号，邮件收件人可见发件地址。
              </div>
            </div>
          </label>

          <div v-if="form.includeInLeaderboard" class="field-group mt-12">
            <div class="label-row">
              <label class="field-label" for="nickname">上榜署名昵称 *</label>
              <span class="char-counter">
                {{ form.nickname.length }} / {{ FIELD_LIMITS.nickname }}
              </span>
            </div>
            <input
              id="nickname"
              v-model="form.nickname"
              type="text"
              :maxlength="FIELD_LIMITS.nickname"
              class="field-input"
              placeholder="填一个代号或昵称（如：选课课代表，请勿填真实姓名或学号）"
            />
          </div>
        </div>

        <label class="agree-row">
          <input v-model="agreed" type="checkbox" />
          <span>
            我已阅读<a :href="withBase('/rules')">社区规定</a>，确认内容客观真实，不含脏话与人身攻击、未脱敏隐私或受版权保护的历年试卷原题。
          </span>
        </label>
      </section>

      <!-- Step 4: 极简提交区 -->
      <section class="studio-card">
        <div class="step-heading">
          <span class="step-badge">04</span>
          <h2>提交评价</h2>
        </div>

        <div
          v-if="validationError"
          class="validation-hint"
          :class="{ 'is-danger': !moderationResult.ok }"
        >
          {{ validationError }}
        </div>

        <div v-if="copyStatus" class="feedback-box is-ok">
          <div>{{ copyStatus }}</div>
          <div v-if="previewSaved && selectedCourseObj" class="feedback-links-row">
            <a :href="withBase(selectedCourseObj.url)" class="feedback-link">
              去课程页查看本机预览 →
            </a>
          </div>
        </div>

        <div
          v-if="webhookResult"
          class="feedback-box"
          :class="webhookResult.ok ? 'is-ok' : 'is-err'"
        >
          <div>{{ webhookResult.message }}</div>
          <div v-if="webhookResult.issueUrl" class="feedback-links-row">
            <a
              :href="webhookResult.issueUrl"
              target="_blank"
              rel="noopener"
              class="feedback-link"
            >
              查看投稿记录 →
            </a>
          </div>
        </div>

        <p class="no-github-tip">
          <strong>无 GitHub 账号（推荐）</strong>：直接点击「邮件投稿」发送至
          <code>{{ submissionEmail }}</code>。
          <template v-if="hasSurvey">
            也可直接填写
            <a :href="surveyUrl" target="_blank" rel="noopener">课程评价收集表</a>。
          </template>
        </p>

        <div class="channel-btn-row">
          <button
            v-if="hasWebhook"
            type="button"
            class="hias-btn hias-btn-primary channel-btn"
            :disabled="Boolean(validationError) || isSubmittingWebhook"
            @click="handleWebhookSubmit"
          >
            {{ isSubmittingWebhook ? '提交中…' : '一键匿名直投 →' }}
          </button>

          <button
            v-if="hasSurvey"
            type="button"
            class="hias-btn channel-btn"
            :class="hasWebhook ? 'hias-btn-secondary' : 'hias-btn-primary'"
            :disabled="Boolean(validationError)"
            @click="handleCopyAndOpenSurvey"
          >
            复制并打开腾讯文档问卷 →
          </button>

          <a
            v-if="submissionEmail"
            :href="validationError ? undefined : reviewMailtoUrl"
            class="hias-btn channel-btn"
            :class="[
              hasWebhook || hasSurvey ? 'hias-btn-secondary' : 'hias-btn-primary',
              { 'is-disabled-link': Boolean(validationError) },
            ]"
          >
            邮件投稿（免 GitHub）→
          </a>

          <button
            type="button"
            class="hias-btn hias-btn-secondary channel-btn"
            :disabled="Boolean(validationError)"
            @click="
              copyText(
                plainPreview,
                `已复制评课卡片，可直接发送至 ${submissionEmail} 或粘贴到腾讯文档问卷。`,
              )
            "
          >
            复制文本卡片
          </button>

          <a
            :href="validationError ? undefined : prefilledIssueUrl"
            target="_blank"
            rel="noopener"
            class="hias-btn hias-btn-secondary channel-btn"
            :class="{ 'is-disabled-link': Boolean(validationError) }"
          >
            GitHub Issue 提交 →
          </a>

          <button
            type="button"
            class="hias-btn hias-btn-secondary channel-btn"
            :disabled="Boolean(validationError)"
            @click="
              copyText(
                markdownPreview,
                '已复制 Markdown 片段。',
              )
            "
          >
            复制 Markdown
          </button>

          <a
            :href="courseEditPrUrl"
            target="_blank"
            rel="noopener"
            class="hias-btn hias-btn-secondary channel-btn"
          >
            网页提 PR →
          </a>
        </div>

        <!-- 辅助工具行 -->
        <div class="utility-actions">
          <button
            type="button"
            class="hias-btn hias-btn-secondary util-btn"
            @click="showPreview = !showPreview"
          >
            {{ showPreview ? '收起预览' : '预览文本' }}
          </button>

          <button
            type="button"
            class="hias-btn hias-btn-secondary util-btn"
            :disabled="Boolean(validationError)"
            @click="handleSaveLocalPreview"
          >
            本机效果预览
          </button>

          <button
            type="button"
            class="clear-draft-btn"
            @click="clearDraft(true)"
          >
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
              易读卡片文本（问卷用）
            </button>
            <button
              type="button"
              class="preview-tab"
              :class="{ 'is-active': previewTab === 'markdown' }"
              @click="previewTab = 'markdown'"
            >
              标准 Markdown（PR 用）
            </button>
          </div>
          <div v-if="previewTab === 'rendered'" class="preview-rendered">
            <FormattedRichText
              v-if="renderedReviewPreview"
              :text="renderedReviewPreview"
              :heading-base-level="4"
            />
            <span v-else class="preview-empty">请先填写课程评价内容</span>
          </div>
          <pre v-else-if="previewTab === 'plain'" class="preview-pre"><RichEmojiText :text="plainPreview" :emoji-size="20" /></pre>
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
  padding: 40px 16px 80px;
}

.studio-container {
  max-width: 820px;
  margin: 0 auto;
}

.studio-header {
  margin-bottom: 22px;
}

.studio-top-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.studio-top-nav .back-link {
  font-size: 14px;
  color: var(--hias-text-3);
  text-decoration: none;
}

.studio-top-nav .back-link:hover {
  color: var(--vp-c-brand-1);
}

.studio-header h1 {
  margin: 0;
  font-size: clamp(26px, 4vw, 32px);
  font-weight: 700;
  letter-spacing: -0.025em;
  color: var(--hias-text-1);
}

.studio-header p {
  margin: 0;
  font-size: 16.5px;
  line-height: 1.65;
  color: var(--hias-text-2);
}

.studio-card {
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-lg);
  padding: 28px;
  margin-bottom: 20px;
  box-shadow: var(--hias-shadow-xs);
}

.step-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
}

.step-badge {
  font-size: 13.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--hias-accent-ink);
  background: var(--hias-accent-soft);
  padding: 4px 10px;
  border-radius: 8px;
}

.step-heading h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--hias-text-1);
}

.grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.mt-18 {
  margin-top: 18px;
}

.mt-16 {
  margin-top: 16px;
}

.mt-12 {
  margin-top: 12px;
}

.mt-10 {
  margin-top: 10px;
}

.selected-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
  font-size: 14px;
  color: var(--hias-text-3);
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.label-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.field-label {
  font-size: 15px;
  font-weight: 600;
  color: var(--hias-text-1);
}

.label-note {
  font-weight: 400;
  color: var(--hias-text-3);
}

.char-counter {
  font-size: 13px;
  color: var(--hias-text-3);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.char-counter.is-near {
  color: var(--hias-star);
  font-weight: 600;
}

.field-input,
.field-textarea {
  width: 100%;
  border-radius: 12px;
  border: 1.5px solid var(--hias-border-strong);
  background: var(--hias-bg-surface);
  color: var(--hias-text-1);
  font-size: 15.5px;
  padding: 11px 14px;
  transition: border-color 0.16s ease, box-shadow 0.16s ease,
    background-color 0.16s ease;
  font-family: inherit;
}

.field-input:focus,
.field-textarea:focus {
  outline: none;
  border-color: var(--vp-c-brand-1);
  background: var(--hias-bg-card);
  box-shadow: 0 0 0 4px var(--hias-focus-ring);
}

.field-textarea {
  resize: vertical;
  line-height: 1.65;
}

.emoji-row {
  margin-top: 2px;
}

.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.choice-chip {
  padding: 7px 14px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
  font-size: 14px;
  cursor: pointer;
  transition: all 0.14s ease;
}

.choice-chip:hover:not(:disabled) {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.choice-chip.is-selected {
  background: var(--hias-accent-soft);
  border-color: var(--vp-c-brand-1);
  color: var(--hias-accent-ink);
  font-weight: 600;
}

.choice-chip:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.rating-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 22px;
}

.rating-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 16px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-bg-surface);
}

.rating-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.rating-name {
  font-size: 15.5px;
  font-weight: 600;
  color: var(--hias-text-1);
}

.rating-hint {
  font-size: 13.5px;
  color: var(--hias-text-3);
}

.star-picker {
  display: flex;
  align-items: center;
  gap: 5px;
}

.star-btn {
  border: none;
  background: none;
  font-size: 26px;
  line-height: 1;
  padding: 2px;
  cursor: pointer;
  color: var(--hias-border-strong);
  transition: transform 0.12s ease, color 0.12s ease;
}

.star-btn:hover {
  transform: scale(1.12);
}

.star-btn.is-on {
  color: var(--hias-star);
}

.star-desc {
  min-width: 96px;
  text-align: right;
  font-size: 14px;
  font-weight: 600;
  color: var(--hias-star);
  margin-left: 8px;
  white-space: nowrap;
}

.grade-section {
  padding: 16px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-bg-surface);
  margin-bottom: 20px;
}

.tag-group-label {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--hias-text-1);
  margin-bottom: 10px;
}

.tag-studio {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.selected-tags-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-accent-soft);
}

.selected-tag-pill {
  border: none;
  background: var(--hias-bg-card);
  color: var(--hias-accent-ink);
  font-size: 13.5px;
  font-weight: 600;
  padding: 4px 12px;
  border-radius: var(--hias-radius-pill);
  cursor: pointer;
}

.tag-cat-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.cat-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.14s ease;
}

.cat-tab-btn.is-active {
  background: var(--hias-accent-bg);
  border-color: var(--hias-accent-bg);
  color: var(--hias-accent-fg);
}

.cat-tab-cnt {
  font-size: 12px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.25);
}

.cat-tab-btn:not(.is-active) .cat-tab-cnt {
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
}

.tag-cat-body {
  padding: 16px;
  border-radius: var(--hias-radius-md);
  border: 1px solid var(--hias-border);
  background: var(--hias-bg-surface);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sub-group-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--hias-text-3);
  margin-bottom: 8px;
}

.honeypot-field {
  position: absolute;
  left: -9999px;
  opacity: 0;
  pointer-events: none;
}

.leaderboard-opt-box {
  margin-top: 20px;
  padding: 16px 18px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-accent-soft);
  border: 1px solid rgba(37, 99, 235, 0.18);
}

.lb-switch-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  cursor: pointer;
}

.lb-switch-row input {
  width: 18px;
  height: 18px;
  margin-top: 3px;
  accent-color: var(--vp-c-brand-1);
  flex-shrink: 0;
}

.lb-switch-title {
  font-size: 15.5px;
  font-weight: 600;
  color: var(--hias-text-1);
}

.lb-switch-desc {
  margin-top: 3px;
  font-size: 14px;
  line-height: 1.55;
  color: var(--hias-text-2);
}

.agree-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 18px;
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--hias-text-2);
  cursor: pointer;
}

.agree-row input {
  width: 17px;
  height: 17px;
  margin-top: 4px;
  accent-color: var(--vp-c-brand-1);
}

.agree-row a {
  color: var(--vp-c-brand-1);
  font-weight: 600;
  text-decoration: none;
}

.validation-hint {
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--hias-star-bg);
  color: var(--hias-star);
  font-size: 14.5px;
  font-weight: 500;
  margin-bottom: 16px;
}

.validation-hint.is-danger {
  background: var(--hias-rose-bg);
  color: var(--hias-rose);
}

.feedback-box {
  padding: 14px 16px;
  border-radius: 12px;
  font-size: 15px;
  font-weight: 500;
  margin-bottom: 16px;
}

.feedback-box.is-ok {
  background: var(--hias-emerald-bg);
  color: var(--hias-emerald);
}

.feedback-box.is-err {
  background: var(--hias-rose-bg);
  color: var(--hias-rose);
}

.feedback-link {
  display: inline-block;
  margin-top: 6px;
  font-weight: 700;
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.primary-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.clear-draft-btn {
  margin-left: auto;
  border: none;
  background: none;
  color: var(--hias-text-3);
  font-size: 14px;
  cursor: pointer;
  padding: 6px;
}

.clear-draft-btn:hover {
  color: var(--hias-rose);
}

.preview-box {
  margin-top: 18px;
  border: 1px solid var(--hias-border);
  border-radius: var(--hias-radius-md);
  overflow: hidden;
  background: var(--hias-bg-surface);
}

.preview-tabs {
  display: flex;
  border-bottom: 1px solid var(--hias-border);
  background: var(--hias-bg-card);
}

.preview-tab {
  border: none;
  background: transparent;
  padding: 10px 16px;
  font-size: 14px;
  font-weight: 500;
  color: var(--hias-text-2);
  cursor: pointer;
}

.preview-tab.is-active {
  color: var(--vp-c-brand-1);
  font-weight: 600;
  box-shadow: inset 0 -2px 0 var(--vp-c-brand-1);
}

.preview-pre {
  margin: 0;
  padding: 16px;
  font-size: 14px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--hias-text-1);
  max-height: 360px;
  overflow-y: auto;
}

.github-advanced {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--hias-border);
  font-size: 14px;
  color: var(--hias-text-3);
}

.github-advanced summary {
  cursor: pointer;
}

.advanced-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 14px;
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

.is-disabled-link {
  pointer-events: none;
  opacity: 0.4;
}

.emoji-row {
  margin-top: 8px;
}

.emoji-live-preview {
  margin-top: 8px;
  padding: 10px 14px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-bg-surface);
  font-size: 14.5px;
  line-height: 1.65;
  color: var(--hias-text-1);
  word-break: break-word;
  white-space: pre-wrap;
}

.emoji-live-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--hias-text-3);
  margin-right: 4px;
}

.header-guide-link {
  color: var(--vp-c-brand-1);
  font-weight: 600;
  text-decoration: none;
  margin-left: 6px;
}

.header-guide-link:hover {
  text-decoration: underline;
}

.question-prompts {
  padding: 14px 16px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-accent-soft);
  margin-bottom: 18px;
}

.qp-label {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--hias-accent-ink);
  margin-bottom: 10px;
}

.qp-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.qp-chip {
  border: 1px solid rgba(37, 99, 235, 0.24);
  background: var(--hias-bg-card);
  color: var(--hias-text-1);
  font-size: 13.5px;
  font-weight: 500;
  padding: 6px 12px;
  border-radius: var(--hias-radius-pill);
  cursor: pointer;
  transition: all 0.14s ease;
}

.qp-chip:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  transform: translateY(-1px);
}

.channel-intro {
  margin: 0 0 18px;
  font-size: 15px;
  line-height: 1.7;
  color: var(--hias-text-2);
}

.feedback-links-row {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-top: 8px;
}

.channel-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 14px;
  margin-bottom: 18px;
}

.channel-card {
  border: 1px solid var(--hias-border-strong);
  border-radius: var(--hias-radius-md);
  padding: 18px 20px;
  background: var(--hias-bg-surface);
}

.channel-card.is-recommended {
  border-color: rgba(37, 99, 235, 0.35);
  background: var(--hias-bg-card);
  box-shadow: var(--hias-shadow-xs);
}

.channel-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 8px;
}

.channel-head h3 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: var(--hias-text-1);
}

.channel-tag {
  font-size: 12.5px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border);
  color: var(--hias-text-2);
}

.channel-tag.is-blue {
  background: var(--hias-accent-soft);
  border-color: transparent;
  color: var(--hias-accent-ink);
}

.channel-tag.is-teal {
  background: rgba(13, 148, 136, 0.12);
  border-color: transparent;
  color: var(--hias-bar-2);
}

.channel-desc {
  margin: 0 0 10px;
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--hias-text-2);
}

.channel-steps {
  margin: 0 0 14px;
  padding-left: 20px;
  font-size: 14px;
  line-height: 1.75;
  color: var(--hias-text-2);
}

.channel-btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.channel-btn {
  padding: 10px 18px;
  font-size: 14.5px;
}

.utility-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--hias-border);
}

.util-btn {
  padding: 9px 16px;
  font-size: 14px;
}

.preview-rendered {
  padding: 16px;
  background: var(--hias-bg-card);
}

.preview-empty {
  font-size: 13.5px;
  color: var(--hias-text-3);
}

@media (max-width: 640px) {
  .studio-card {
    padding: 20px 16px;
  }

  .grid-2 {
    grid-template-columns: 1fr;
  }

  .rating-row {
    flex-direction: column;
    align-items: flex-start;
  }

  .star-desc {
    text-align: left;
  }

  .primary-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .clear-draft-btn {
    margin-left: 0;
    align-self: center;
  }
}
</style>
