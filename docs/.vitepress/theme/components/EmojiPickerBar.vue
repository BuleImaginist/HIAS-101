<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { SITE_CONFIG } from '../../data/site-config'
import { getCustomEmoji } from '../../data/custom-emojis'
import EmojiToken from './EmojiToken.vue'

const emit = defineEmits<{
  (e: 'pick', emoji: string): void
}>()

const wrapRef = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const activeCatId = ref<string>(SITE_CONFIG.emojiCategories[0].id)

function selectEmoji(emoji: string) {
  emit('pick', emoji)
}

function emojiLabel(token: string): string {
  return getCustomEmoji(token)?.label || token
}

function handleOutsideClick(e: MouseEvent) {
  if (!isOpen.value || !wrapRef.value) return
  if (!wrapRef.value.contains(e.target as Node)) {
    isOpen.value = false
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && isOpen.value) {
    isOpen.value = false
  }
}

onMounted(() => {
  if (typeof document !== 'undefined') {
    document.addEventListener('click', handleOutsideClick)
    document.addEventListener('keydown', handleKeydown)
  }
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', handleOutsideClick)
    document.removeEventListener('keydown', handleKeydown)
  }
})
</script>

<template>
  <div ref="wrapRef" class="emoji-picker-wrap">
    <button
      type="button"
      class="emoji-toggle-btn"
      :class="{ 'is-open': isOpen }"
      :aria-expanded="isOpen"
      aria-label="插入预置表情"
      @click.stop="isOpen = !isOpen"
    >
      <EmojiToken token="[鳄鱼]" :size="18" />
      <span>表情</span>
    </button>

    <div
      v-if="isOpen"
      class="emoji-panel"
      role="dialog"
      aria-label="校园评课表情包"
      @click.stop
    >
      <div class="emoji-cats">
        <button
          v-for="cat in SITE_CONFIG.emojiCategories"
          :key="cat.id"
          type="button"
          class="emoji-cat-btn"
          :class="{ 'is-active': activeCatId === cat.id }"
          @click="activeCatId = cat.id"
        >
          {{ cat.label }}
        </button>
      </div>

      <div
        v-for="cat in SITE_CONFIG.emojiCategories"
        v-show="activeCatId === cat.id"
        :key="cat.id"
        class="emoji-grid"
      >
        <button
          v-for="emoji in cat.emojis"
          :key="emoji"
          type="button"
          class="emoji-cell"
          :class="{ 'is-custom': Boolean(getCustomEmoji(emoji)) }"
          :title="emojiLabel(emoji)"
          :aria-label="`插入表情 ${emojiLabel(emoji)}`"
          @click="selectEmoji(emoji)"
        >
          <EmojiToken :token="emoji" :size="24" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.emoji-picker-wrap {
  position: relative;
  display: inline-block;
}

.emoji-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  border-radius: var(--hias-radius-pill);
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.14s ease;
}

.emoji-toggle-btn:hover,
.emoji-toggle-btn.is-open {
  border-color: var(--vp-c-brand-1);
  color: var(--hias-accent-ink);
  background: var(--hias-accent-soft);
}

.emoji-panel {
  position: absolute;
  left: 0;
  top: calc(100% + 8px);
  z-index: 60;
  padding: 12px;
  border-radius: var(--hias-radius-md);
  border: 1px solid var(--hias-border-strong);
  background: var(--hias-bg-card);
  box-shadow: var(--hias-shadow-md);
  width: min(340px, calc(100vw - 48px));
}

.emoji-cats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-bottom: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid var(--hias-border);
}

.emoji-cat-btn {
  border: none;
  background: var(--hias-bg-surface);
  color: var(--hias-text-2);
  font-size: 12.5px;
  font-weight: 500;
  padding: 4px 10px;
  border-radius: var(--hias-radius-pill);
  cursor: pointer;
}

.emoji-cat-btn.is-active {
  background: var(--hias-accent-bg);
  color: var(--hias-accent-fg);
}

.emoji-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 6px;
}

.emoji-cell {
  height: 38px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: var(--hias-bg-surface);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.12s ease, background-color 0.12s ease;
}

.emoji-cell:hover {
  transform: scale(1.12);
  background: var(--hias-accent-soft);
  border-color: var(--vp-c-brand-1);
}
</style>
