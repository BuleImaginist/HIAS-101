<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useSidebarAccessibility } from './sidebar-accessibility'
import DefaultTheme from 'vitepress/theme'
import { useRoute, useData } from 'vitepress'
import CommunityRulesModal from './components/CommunityRulesModal.vue'

const CourseDetailBanner = defineAsyncComponent(() => import('./components/CourseDetailBanner.vue'))
const CourseReviewThreads = defineAsyncComponent(() => import('./components/CourseReviewThreads.vue'))
const LifeGuideBanner = defineAsyncComponent(() => import('./components/LifeGuideBanner.vue'))
const ReviewCommentBox = defineAsyncComponent(() => import('./components/ReviewCommentBox.vue'))
const CommentSlot = defineAsyncComponent(() => import('./components/CommentSlot.vue'))
const SchedulePlannerDrawer = defineAsyncComponent(() => import('./components/SchedulePlannerDrawer.vue'))

useSidebarAccessibility()
const { Layout } = DefaultTheme
const route = useRoute()
const { frontmatter } = useData()

const isCourseDetailPage = computed(() => {
  const path = decodeURIComponent(route.path)
  if (!path.includes('/courses/')) return false
  const lower = path.toLowerCase()
  if (
    lower.endsWith('/readme') ||
    lower.endsWith('/readme.html') ||
    lower.endsWith('/index') ||
    lower.endsWith('/index.html') ||
    lower.endsWith('/') ||
    frontmatter.value.isCourse === false
  ) {
    return false
  }
  return true
})

const isLifeDetailPage = computed(() => {
  const path = decodeURIComponent(route.path)
  if (!path.includes('/life/')) return false
  const lower = path.toLowerCase()
  if (
    lower.endsWith('/life') ||
    lower.endsWith('/life/') ||
    lower.endsWith('/index') ||
    lower.endsWith('/index.html') ||
    lower.endsWith('/readme') ||
    lower.endsWith('/readme.html') ||
    frontmatter.value.isLifeGuide === false
  ) {
    return false
  }
  return true
})

const lifeThreadId = computed(() => {
  const normalized = decodeURIComponent(route.path).replace(/\.html$/, '')
  return `${normalized}::life-updates`
})

const showScheduleFab = computed(() => {
  const path = decodeURIComponent(route.path)
  return (
    path.endsWith('/courses') ||
    path.endsWith('/courses/') ||
    path.endsWith('/courses/index.html') ||
    isCourseDetailPage.value
  )
})
</script>

<template>
  <Layout>
    <template #doc-before>
      <CourseDetailBanner v-if="isCourseDetailPage" />
      <LifeGuideBanner v-if="isLifeDetailPage" />
    </template>
    <template #doc-after>
      <CourseReviewThreads v-if="isCourseDetailPage" />
      <p v-if="isCourseDetailPage || isLifeDetailPage">
        <a href="mailto:blueartistf@gmail.com">私下纠错或申请撤稿</a> · 请附页面链接和段落位置，无需提供证件。
      </p>
      <CommentSlot v-if="isCourseDetailPage" />
      <section v-if="isLifeDetailPage" class="life-feedback-slot">
        <h3 class="life-feedback-heading">我的办事笔记</h3>
        <ReviewCommentBox
          :key="lifeThreadId"
          :thread-id="lifeThreadId"
          review-title="办事指南实测反馈"
        />
      </section>
    </template>
    <template #layout-bottom>
      <SchedulePlannerDrawer v-if="showScheduleFab" />
      <CommunityRulesModal />
    </template>
  </Layout>
</template>

<style scoped>
.life-feedback-slot {
  margin-top: 32px;
  padding-top: 20px;
  border-top: 1px solid var(--hias-border);
}

.life-feedback-heading {
  margin: 0 0 10px !important;
  padding: 0 !important;
  border: none !important;
  font-size: 17px !important;
  font-weight: 700;
  color: var(--hias-text-1);
}
</style>
