<script setup lang="ts">
import { computed } from 'vue'
import { withBase } from 'vitepress'
import { tokenizeRichText } from '../../data/custom-emojis'

const props = withDefaults(
  defineProps<{
    text: string
    emojiSize?: number
  }>(),
  {
    emojiSize: 22,
  },
)

const segments = computed(() => tokenizeRichText(props.text))
</script>

<template>
  <template v-for="(seg, idx) in segments" :key="idx">
    <img
      v-if="seg.type === 'emoji'"
      :src="withBase(seg.emoji.src)"
      :alt="seg.emoji.label"
      :title="seg.emoji.label"
      class="hias-inline-emoji"
      :style="{ width: `${emojiSize}px`, height: `${emojiSize}px` }"
      decoding="async"
    />
    <template v-else>{{ seg.value }}</template>
  </template>
</template>

<style scoped>
.hias-inline-emoji {
  display: inline-block;
  vertical-align: -0.22em;
  margin: 0 2px;
  object-fit: contain;
}
</style>
