<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  deleteLocalComment,
  getSavedNickname,
  loadThreadState,
  postThreadComment,
  toggleThreadLike,
  toggleThreadReaction,
  type ReviewComment,
} from '../../data/comment-store'
import { FIELD_LIMITS, moderateFields } from '../../data/content-moderation'
import { getCustomEmoji } from '../../data/custom-emojis'
import { SITE_CONFIG } from '../../data/site-config'
import EmojiPickerBar from './EmojiPickerBar.vue'
import EmojiToken from './EmojiToken.vue'
import RichEmojiText from './RichEmojiText.vue'

const props = defineProps<{
  threadId: string
  reviewTitle: string
}>()

const comments = ref<ReviewComment[]>([])
const likes = ref(0)
const likedByMe = ref(false)
const isCloud = ref(false)
const isOpen = ref(false)
const isLoading = ref(false)
const isSubmitting = ref(false)
const errorMsg = ref('')

const reactionCounts = ref<Record<string, number>>({})
const myReactions = ref<string[]>([])

const nickname = ref('匿名同学')
const draft = ref('')

const liveModeration = computed(() =>
  moderateFields([
    { label: '笔记署名', value: nickname.value },
    { label: '评论内容', value: draft.value },
  ]),
)

function formatTime(iso: string): string {
  try {
    const date = new Date(iso)
    const diffMin = Math.floor((Date.now() - date.getTime()) / 60000)
    if (diffMin < 1) return '刚刚'
    if (diffMin < 60) return `${diffMin} 分钟前`
    const diffHour = Math.floor(diffMin / 60)
    if (diffHour < 24) return `${diffHour} 小时前`
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  } catch {
    return ''
  }
}

function avatarChar(name: string): string {
  const trimmed = name.trim()
  return trimmed ? trimmed.slice(0, 1).toUpperCase() : '匿'
}

async function refresh() {
  isLoading.value = true
  const state = await loadThreadState(props.threadId)
  comments.value = state.comments
  likes.value = state.likes
  likedByMe.value = state.likedByMe
  isCloud.value = state.isCloud
  reactionCounts.value = state.reactions
  myReactions.value = state.myReactions

  if (state.comments.length > 0) {
    isOpen.value = true
  }
  isLoading.value = false
}

async function handleLike() {
  errorMsg.value = ''
  try {
    const res = await toggleThreadLike(props.threadId, likedByMe.value)
    likes.value = res.likes
    likedByMe.value = res.likedByMe
  } catch {
    errorMsg.value = '本机保存失败，请检查浏览器存储权限。'
  }
}

async function handleReaction(emoji: string) {
  errorMsg.value = ''
  try {
    const res = await toggleThreadReaction(props.threadId, emoji)
    reactionCounts.value = res.counts
    myReactions.value = res.mine
  } catch {
    errorMsg.value = '本机保存失败，请检查浏览器存储权限。'
  }
}

function insertEmoji(emoji: string) {
  if (draft.value.length + emoji.length <= FIELD_LIMITS.comment) {
    draft.value += emoji
  }
}

async function handleSubmit() {
  errorMsg.value = ''
  if (!draft.value.trim()) {
    errorMsg.value = '请先输入内容'
    return
  }

  isSubmitting.value = true
  const res = await postThreadComment(
    props.threadId,
    nickname.value,
    draft.value,
  )
  isSubmitting.value = false

  if (!res.ok) {
    errorMsg.value = res.error || '发表失败，请稍后重试'
    return
  }

  if (res.comment) {
    comments.value = [...comments.value, res.comment]
  }
  draft.value = ''
  isOpen.value = true
}

function handleDeleteLocal(commentId: string) {
  errorMsg.value = ''
  try {
    comments.value = deleteLocalComment(props.threadId, commentId)
  } catch {
    errorMsg.value = '本机保存失败，请检查浏览器存储权限。'
  }
}

onMounted(() => {
  nickname.value = getSavedNickname()
  refresh()
})
</script>

<template>
  <div class="review-thread" :aria-label="`${reviewTitle} 笔记与表态`">
    <small v-if="!isCloud">笔记和表态仅自己在本浏览器可见。需要纠错请联系维护者。</small>
    <p v-if="errorMsg" class="composer-err" role="alert">{{ errorMsg }}</p>
    <div class="thread-bar">
      <button
        type="button"
        class="thread-action"
        :class="{ 'is-active': likedByMe }"
        :aria-pressed="likedByMe"
        @click="handleLike"
      >
        <span>👍</span>
        <span>有帮助</span>
        <span v-if="likes > 0" class="count-badge">{{ likes }}</span>
      </button>

      <button
        type="button"
        class="thread-action"
        :class="{ 'is-active': isOpen }"
        :aria-expanded="isOpen"
        @click="isOpen = !isOpen"
      >
        <span>💬</span>
        <span>{{ isCloud ? '评论' : '本机笔记' }}{{ comments.length ? ' (' + comments.length + ')' : '' }}</span>
      </button>

      <!-- 预置 Emoji 快捷表态 -->
      <div class="quick-reactions" aria-label="表情表态">
        <button
          v-for="em in SITE_CONFIG.quickReactions"
          :key="em"
          type="button"
          class="react-chip"
          :class="{ 'is-picked': myReactions.includes(em) }"
          :title="getCustomEmoji(em)?.label || em"
          :aria-label="`使用 ${getCustomEmoji(em)?.label || em} 表态`"
          @click="handleReaction(em)"
        >
          <EmojiToken :token="em" :size="18" />
          <span v-if="reactionCounts[em]" class="react-cnt">
            {{ reactionCounts[em] }}
          </span>
        </button>
      </div>
    </div>

    <div v-if="isOpen" class="thread-panel">
      <div v-if="!isCloud" class="local-mode-tip">
        清除浏览器数据会删除本机记录。请勿在公共电脑上保存私密信息。
      </div>
      <div v-if="isLoading" class="thread-empty">正在读取记录…</div>

      <ul v-else-if="comments.length > 0" class="comment-list">
        <li v-for="item in comments" :key="item.id" class="comment-item">
          <div class="comment-avatar">{{ avatarChar(item.nickname) }}</div>
          <div class="comment-body">
            <div class="comment-head">
              <span class="comment-nick">{{ item.nickname }}</span>
              <span class="comment-time">{{ formatTime(item.createdAt) }}</span>
              <button
                v-if="item.isLocalOwn && !isCloud"
                type="button"
                class="comment-del"
                @click="handleDeleteLocal(item.id)"
              >
                删除
              </button>
            </div>
            <p class="comment-text">
              <RichEmojiText :text="item.content" :emoji-size="22" />
            </p>
          </div>
        </li>
      </ul>

      <div class="composer">
        <textarea
          v-model="draft"
          rows="2"
          :maxlength="FIELD_LIMITS.comment"
          class="composer-input"
          placeholder="记下你想保留的提示，请勿填写个人隐私信息"
        />

        <div v-if="!liveModeration.ok" class="composer-err">
          {{ liveModeration.message }}
        </div>

        <div class="composer-foot">
          <div class="composer-left">
            <input
              v-model="nickname"
              type="text"
              :maxlength="FIELD_LIMITS.nickname"
              class="nick-input"
              placeholder="署名（默认匿名）"
              aria-label="笔记署名"
            />
            <EmojiPickerBar @pick="insertEmoji" />
            <span class="comment-counter">
              {{ draft.length }} / {{ FIELD_LIMITS.comment }}
            </span>
          </div>

          <button
            type="button"
            class="hias-btn hias-btn-primary send-btn"
            :disabled="isSubmitting || !draft.trim() || !liveModeration.ok"
            @click="handleSubmit"
          >
            {{ isSubmitting ? '保存中…' : isCloud ? '发表评论' : '保存本机笔记' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.review-thread {
  margin: 16px 0 28px;
  border-radius: var(--hias-radius-md);
  border: 1px solid var(--hias-border);
  background: var(--hias-bg-surface);
  overflow: visible;
}

.thread-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 14px;
}

.thread-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--hias-border);
  background: var(--hias-bg-card);
  color: var(--hias-text-2);
  font-size: 14px;
  font-weight: 500;
  padding: 6px 14px;
  border-radius: var(--hias-radius-pill);
  cursor: pointer;
  transition: all 0.15s ease;
}

.thread-action:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.thread-action.is-active {
  background: var(--hias-accent-soft);
  border-color: var(--vp-c-brand-1);
  color: var(--hias-accent-ink);
  font-weight: 600;
}

.count-badge {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.quick-reactions {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-left: auto;
}

.react-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border);
  background: var(--hias-bg-card);
  font-size: 14px;
  cursor: pointer;
  transition: all 0.14s ease;
}

.react-chip:hover {
  border-color: var(--vp-c-brand-1);
  transform: translateY(-1px);
}

.react-chip.is-picked {
  background: var(--hias-accent-soft);
  border-color: var(--vp-c-brand-1);
}

.react-cnt {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--hias-accent-ink);
  font-variant-numeric: tabular-nums;
}

.thread-panel {
  border-top: 1px solid var(--hias-border);
  padding: 16px;
  background: var(--hias-bg-card);
  border-bottom-left-radius: var(--hias-radius-md);
  border-bottom-right-radius: var(--hias-radius-md);
}

.local-mode-tip {
  margin-bottom: 12px;
  padding: 7px 11px;
  border-radius: 8px;
  background: var(--hias-bg-surface);
  color: var(--hias-text-3);
  font-size: 12.5px;
  line-height: 1.5;
}

.thread-empty {
  font-size: 14.5px;
  color: var(--hias-text-3);
  margin-bottom: 12px;
}

.comment-list {
  list-style: none !important;
  margin: 0 0 16px !important;
  padding: 0 !important;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.comment-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin: 0 !important;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--hias-bg-surface);
}

.comment-avatar {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--hias-accent-soft);
  color: var(--hias-accent-ink);
  font-size: 14px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.comment-body {
  flex: 1;
  min-width: 0;
}

.comment-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 4px;
}

.comment-nick {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--hias-text-1);
}

.comment-time {
  font-size: 13px;
  color: var(--hias-text-3);
}

.comment-del {
  margin-left: auto;
  border: none;
  background: none;
  color: var(--hias-text-3);
  font-size: 13px;
  cursor: pointer;
}

.comment-del:hover {
  color: var(--hias-rose);
}

.comment-text {
  margin: 0 !important;
  font-size: 15px !important;
  line-height: 1.65 !important;
  color: var(--hias-text-1);
  white-space: pre-wrap;
  word-break: break-word;
}

.composer {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.composer-input {
  width: 100%;
  border-radius: 12px;
  border: 1.5px solid var(--hias-border-strong);
  background: var(--hias-bg-surface);
  color: var(--hias-text-1);
  font-size: 15px;
  line-height: 1.6;
  padding: 11px 14px;
  resize: vertical;
  font-family: inherit;
}

.composer-input:focus {
  outline: none;
  border-color: var(--vp-c-brand-1);
  background: var(--hias-bg-card);
  box-shadow: 0 0 0 3px var(--hias-focus-ring);
}

.composer-err {
  font-size: 14px;
  color: var(--hias-rose);
}

.composer-foot {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.composer-left {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 10px;
}

.nick-input {
  width: 156px;
  border-radius: 10px;
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-surface);
  color: var(--hias-text-1);
  font-size: 14px;
  padding: 7px 11px;
}

.nick-input:focus {
  outline: none;
  border-color: var(--vp-c-brand-1);
}

.comment-counter {
  font-size: 13px;
  color: var(--hias-text-3);
  font-variant-numeric: tabular-nums;
  padding-top: 8px;
}

.send-btn {
  padding: 10px 20px;
  font-size: 14.5px;
}
</style>
