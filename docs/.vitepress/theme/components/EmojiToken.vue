<script setup lang="ts">
import { computed } from 'vue'
import { withBase } from 'vitepress'
import { getCustomEmoji } from '../../data/custom-emojis'

const props = withDefaults(
  defineProps<{
    token: string
    size?: number
  }>(),
  {
    size: 22,
  },
)

const customEmoji = computed(() => getCustomEmoji(props.token))
</script>

<template>
  <img
    v-if="customEmoji"
    :src="withBase(customEmoji.src)"
    :alt="customEmoji.label"
    :title="customEmoji.label"
    class="hias-custom-emoji"
    :style="{ width: `${size}px`, height: `${size}px` }"
    decoding="async"
  />
  <span v-else class="hias-unicode-emoji">{{ token }}</span>
</template>

<style scoped>
.hias-custom-emoji {
  display: inline-block;
  vertical-align: -0.18em;
  object-fit: contain;
  user-select: none;
  flex-shrink: 0;
}

.hias-unicode-emoji {
  display: inline-block;
  line-height: 1;
}
</style>
