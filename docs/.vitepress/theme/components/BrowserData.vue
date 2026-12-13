<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { forgetUndo, SCHEDULE_CHANGED_EVENT } from '../../data/schedule-store'

// Only remove these application keys. Other pages on this origin can share localStorage.
const groups = [
  { title: '投稿草稿和上次选择', match: /^hias-(course-review|life-guide)-(draft|last)-v\d+(:.*)?$/ },
  { title: '本机评价预览', match: /^hias-local-review-previews-v\d+$/ },
  { title: '笔记、昵称、点赞和表情', match: /^hias-(review-(comments|likes|liked-flags|reactions|my-reactions)|comment-nickname)-v\d+$/ },
  { title: '各学期模拟课表与作息', match: /^hias-(mock-schedule|periods)-v\d+(:.*)?$/ },
]
const counts = ref<number[]>([])
const confirmIndex = ref(-1)
const message = ref('')
function keys(i: number) {
  return Object.keys(localStorage).filter(k => groups[i].match.test(k))
}
function refresh() {
  confirmIndex.value = -1
  try { counts.value = groups.map((_, i) => keys(i).length) }
  catch { message.value = '浏览器禁止读取存储，请通过浏览器的站点数据设置管理。' }
}
function clearGroup(i: number) {
  if (confirmIndex.value !== i) return
  try {
    for (const key of keys(i)) localStorage.removeItem(key)
    if (i === 3) {
      forgetUndo()
      window.dispatchEvent(new CustomEvent(SCHEDULE_CHANGED_EVENT))
    }
    message.value = '已清除' + groups[i].title
  } catch {
    message.value = '部分内容未能清除，请检查浏览器存储权限。'
  }
  refresh()
}
onMounted(() => {
  refresh()
  window.addEventListener('storage', refresh)
})
onBeforeUnmount(() => window.removeEventListener('storage', refresh))
</script>

<template>
  <section class="browser-data" aria-label="管理本机数据">
    <div v-for="(group,i) in groups" :key="group.title" class="data-row">
      <span>{{ group.title }}</span>
      <span v-if="!counts[i]">{{ counts.length ? '没有记录' : '—' }}</span>
      <button v-else-if="confirmIndex !== i" type="button" :aria-label="'清除' + group.title"
        @click="confirmIndex = i; message = ''">清除</button>
      <div v-else>
        <span>删除后无法恢复。</span>
        <button type="button" @click="confirmIndex = -1">取消</button>
        <button type="button" @click="clearGroup(i)">确认删除</button>
      </div>
    </div>
    <p role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
.data-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 12px 0; border-bottom: 1px solid var(--hias-border); }
button { color: var(--hias-accent-ink); padding: 6px 10px; background: var(--hias-accent-soft); border-radius: 8px; margin-left: 6px; }
</style>
