<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, withBase } from 'vitepress'
import { data as allCourses } from '../../data/courses.data'
import {
  getLocalPreviewReviewsForCourse,
  removeLocalReviewPreview,
} from '../../data/review-leaderboard-store'
import { SITE_CONFIG } from '../../data/site-config'
import ReviewCommentBox from './ReviewCommentBox.vue'
import FormattedRichText from './FormattedRichText.vue'
import type { PublishedReview } from '../../data/schema'

interface ReviewThreadMount {
  id: string
  title: string
  author: string
  el: HTMLElement
}

const route = useRoute()
const threads = shallowRef<ReviewThreadMount[]>([])
const localPreviewsAnchor = shallowRef<HTMLElement | null>(null)
const localPreviews = ref<PublishedReview[]>([])

const positiveSet = new Set<string>(SITE_CONFIG.positiveTags)
const cautionSet = new Set<string>(SITE_CONFIG.cautionTags)

function tagTone(tag: string): string {
  if (cautionSet.has(tag)) return 'is-caution'
  if (positiveSet.has(tag)) return 'is-positive'
  return ''
}

const matchedCourse = computed(() => {
  const current = decodeURIComponent(route.path).replace(/\.html$/, '')
  return (
    allCourses.find((item) => {
      const target = decodeURIComponent(withBase(item.url)).replace(/\.html$/, '')
      return (
        current === target ||
        current.endsWith(decodeURIComponent(item.url).replace(/\.html$/, ''))
      )
    }) || null
  )
})

function cleanupAnchors() {
  if (typeof document === 'undefined') return
  document.querySelectorAll('.hias-review-thread-anchor').forEach((node) => node.remove())
  document.querySelectorAll('.hias-local-preview-anchor').forEach((node) => node.remove())
  document.querySelectorAll('.hias-hidden-empty-quote').forEach((node) => {
    node.classList.remove('hias-hidden-empty-quote')
    ;(node as HTMLElement).style.display = ''
  })
  threads.value = []
  localPreviewsAnchor.value = null
}

function refreshLocalPreviews() {
  if (!matchedCourse.value) {
    localPreviews.value = []
    return
  }
  localPreviews.value = getLocalPreviewReviewsForCourse(
    matchedCourse.value.title,
    matchedCourse.value.reviewCount,
  )
}

function handleRemovePreview(previewId: string) {
  removeLocalReviewPreview(previewId)
  refreshLocalPreviews()
  scheduleMount()
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('hias-local-preview-changed'))
  }
}

function scanAndMountThreads() {
  if (typeof document === 'undefined') return
  cleanupAnchors()
  refreshLocalPreviews()

  const docRoot = document.querySelector('.vp-doc')
  if (!docRoot) return

  const headings = Array.from(docRoot.querySelectorAll('h3'))
  const reviewHeadings = headings.filter((h) => {
    const cleanText = (h.textContent || '').replace(/#$/g, '').trim()
    return cleanText.startsWith('评价')
  })

  const basePath = decodeURIComponent(route.path).replace(/\.html$/, '')
  const publishedReviews = matchedCourse.value?.reviews || []
  const mounted: ReviewThreadMount[] = []

  reviewHeadings.forEach((heading, idx) => {
    const cleanTitle = (heading.textContent || '').replace(/#$/g, '').trim()

    let cursor: Element | null = heading
    let lastNodeOfReview: Element = heading

    while (cursor && cursor.nextElementSibling) {
      const nextEl = cursor.nextElementSibling
      const tag = nextEl.tagName.toUpperCase()
      if (tag === 'H2' || tag === 'H3') break
      lastNodeOfReview = nextEl
      cursor = nextEl
    }

    const anchor = document.createElement('div')
    anchor.className = 'hias-review-thread-anchor'
    lastNodeOfReview.insertAdjacentElement('afterend', anchor)

    const stableThreadId =
      publishedReviews[idx]?.id || `${basePath}::review-${idx + 1}`

    mounted.push({
      id: stableThreadId,
      title: cleanTitle,
      author: publishedReviews[idx]?.author || '',
      el: anchor,
    })
  })

  threads.value = mounted

  // 若存在本机效果预览，挂载到「## 同学评价」下方，并隐藏「暂无修读评价」占位段落或引用块
  if (localPreviews.value.length > 0) {
    const h2List = Array.from(docRoot.querySelectorAll('h2'))
    const reviewSectionH2 = h2List.find((h) =>
      (h.textContent || '').includes('同学评价'),
    )
    if (reviewSectionH2) {
      let cursor: Element | null = reviewSectionH2.nextElementSibling
      let insertTarget: Element = reviewSectionH2

      while (cursor && cursor.tagName.toUpperCase() !== 'H2') {
        const txt = cursor.textContent || ''
        const tag = cursor.tagName.toUpperCase()
        if (
          (tag === 'BLOCKQUOTE' || tag === 'P') &&
          (txt.includes('暂无同学评价') || txt.includes('暂无修读评价'))
        ) {
          cursor.classList.add('hias-hidden-empty-quote')
          ;(cursor as HTMLElement).style.display = 'none'
        } else {
          insertTarget = cursor
        }
        cursor = cursor.nextElementSibling
      }

      const previewAnchor = document.createElement('div')
      previewAnchor.className = 'hias-local-preview-anchor'
      insertTarget.insertAdjacentElement('afterend', previewAnchor)
      localPreviewsAnchor.value = previewAnchor
    }
  }
}

let timerId: number | null = null

function scheduleMount() {
  if (typeof window === 'undefined') return
  if (timerId !== null) window.clearTimeout(timerId)
  nextTick(() => {
    timerId = window.setTimeout(() => {
      scanAndMountThreads()
    }, 30)
  })
}

onMounted(() => {
  scheduleMount()
})

watch(
  () => route.path,
  () => {
    scheduleMount()
  },
)

onBeforeUnmount(() => {
  if (timerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(timerId)
  }
  cleanupAnchors()
})
</script>

<template>
  <!-- 每条已收录 Markdown 评价下方的作者主页入口 + 自由评论区 -->
  <Teleport
    v-for="thread in threads"
    :key="thread.id"
    :to="thread.el"
  >
    <div v-if="thread.author" class="author-jump-bar">
      <span>本条体验由</span>
      <a
        :href="withBase(`/user?name=${encodeURIComponent(thread.author)}`)"
        class="author-jump-link"
      >
        {{ thread.author }}
      </a>
      <span>分享 · 点击昵称可查看 TA 的全部评价</span>
    </div>
    <ReviewCommentBox
      :thread-id="thread.id"
      :review-title="thread.title"
    />
  </Teleport>

  <!-- 渲染本机效果预览卡片（彻底解决「雷达图显示 1 条评价但下方看不到内容」） -->
  <Teleport
    v-if="localPreviewsAnchor && localPreviews.length > 0"
    :to="localPreviewsAnchor"
  >
    <div class="local-preview-stack">
      <article
        v-for="rev in localPreviews"
        :key="rev.id"
        class="preview-review-card"
      >
        <div class="preview-card-head">
          <div class="preview-title-wrap">
            <span class="preview-badge">本机效果预览 · 尚未正式投稿</span>
            <h3 class="preview-h3">
              {{ rev.heading }}
            </h3>
          </div>

          <button
            type="button"
            class="remove-preview-btn"
            @click="handleRemovePreview(rev.id)"
          >
            移除预览
          </button>
        </div>

        <div class="preview-meta-row">
          <a
            v-if="rev.author"
            :href="withBase(`/user?name=${encodeURIComponent(rev.author)}`)"
            class="author-jump-link"
          >
            署名：{{ rev.author }}（查看全部评价 →）
          </a>
          <span v-else class="meta-muted">署名：匿名同学</span>
          <span v-if="rev.scores" class="meta-score">
            综合 ★{{ rev.scores.overall }}｜给分 {{ rev.scores.grading }}｜轻松 {{ rev.scores.workload }}｜收获 {{ rev.scores.gain }}
          </span>
          <span v-if="rev.gradeBand" class="meta-muted">
            成绩区间：{{ rev.gradeBand }}
          </span>
        </div>

        <div v-if="rev.tags.length > 0" class="preview-tags">
          <span
            v-for="t in rev.tags"
            :key="t"
            class="preview-tag"
            :class="tagTone(t)"
          >
            #{{ t }}
          </span>
        </div>

        <div class="preview-body">
          <div v-if="rev.takeaways" class="preview-field">
            <div class="preview-field-label">课程收获与避雷建议</div>
            <FormattedRichText :text="rev.takeaways" :heading-base-level="4" :emoji-size="20" />
          </div>
          <div v-if="rev.attendance" class="preview-field">
            <div class="preview-field-label">考勤与平时任务</div>
            <FormattedRichText :text="rev.attendance" :heading-base-level="4" :emoji-size="18" />
          </div>
          <div v-if="rev.grading" class="preview-field">
            <div class="preview-field-label">考核与给分体验</div>
            <FormattedRichText :text="rev.grading" :heading-base-level="4" :emoji-size="18" />
          </div>
          <p v-if="rev.recommendedFor">
            <strong>推荐人群：</strong>{{ rev.recommendedFor }}
          </p>
        </div>

        <div class="preview-notice">
          提示：本卡片仅保存在当前浏览器供你预览排版。要让全院同学都能看到，请返回
          <a
            :href="
              withBase(
                `/review?course=${encodeURIComponent(rev.courseTitle)}&college=${encodeURIComponent(rev.college)}`,
              )
            "
          >
            投稿引导助手
          </a>
          通过邮箱 / 腾讯文档问卷 / GitHub Issue / PR 完成正式提交。
        </div>

        <ReviewCommentBox
          :thread-id="rev.id"
          :review-title="rev.heading"
        />
      </article>
    </div>
  </Teleport>
</template>

<style scoped>
.author-jump-bar {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13.5px;
  color: var(--hias-text-3);
  margin: 8px 0 4px;
}

.author-jump-link {
  font-weight: 600;
  color: var(--vp-c-brand-1);
  text-decoration: none;
}

.author-jump-link:hover {
  text-decoration: underline;
}

.local-preview-stack {
  display: flex;
  flex-direction: column;
  gap: 18px;
  margin: 18px 0 28px;
}

.preview-review-card {
  background: var(--hias-bg-card);
  border: 1.5px dashed var(--vp-c-brand-1);
  border-radius: var(--hias-radius-lg);
  padding: 20px 22px;
}

.preview-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.preview-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.preview-badge {
  display: inline-block;
  width: fit-content;
  font-size: 12.5px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-star-bg);
  color: var(--hias-star);
}

.preview-h3 {
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
  font-size: 18px !important;
  font-weight: 700;
  color: var(--hias-text-1);
}

.remove-preview-btn {
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
  font-size: 13px;
  padding: 5px 12px;
  border-radius: var(--hias-radius-pill);
  cursor: pointer;
}

.remove-preview-btn:hover {
  color: var(--hias-rose);
  border-color: var(--hias-rose);
}

.preview-meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  font-size: 14px;
  margin-bottom: 10px;
}

.meta-score {
  font-weight: 600;
  color: var(--hias-star);
}

.meta-muted {
  color: var(--hias-text-2);
}

.preview-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.preview-tag {
  font-size: 13px;
  padding: 3px 10px;
  border-radius: var(--hias-radius-pill);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
}

.preview-tag.is-positive {
  background: var(--hias-emerald-bg);
  color: var(--hias-emerald);
}

.preview-tag.is-caution {
  background: var(--hias-rose-bg);
  color: var(--hias-rose);
}

.preview-field {
  margin: 8px 0 12px;
}

.preview-field-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--hias-text-3);
  margin-bottom: 4px;
}

.preview-body p {
  margin: 6px 0 !important;
  font-size: 15.5px !important;
  line-height: 1.7 !important;
  color: var(--hias-text-1);
  white-space: pre-wrap;
}

.preview-notice {
  margin-top: 12px;
  padding: 10px 14px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-bg-surface);
  font-size: 13.5px;
  color: var(--hias-text-2);
}

.preview-notice a {
  color: var(--vp-c-brand-1);
  font-weight: 600;
}
</style>
