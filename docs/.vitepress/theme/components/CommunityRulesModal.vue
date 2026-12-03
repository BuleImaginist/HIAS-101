<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, withBase } from 'vitepress'

const SEEN_KEY = 'hias-community-intro-v1'
let previouslyFocused: HTMLElement | null = null

const route = useRoute()
const visible = ref(false)
const step = ref<1 | 2>(1)
const modalRef = ref<HTMLElement | null>(null)
const nextBtnRef = ref<HTMLButtonElement | null>(null)
const confirmBtnRef = ref<HTMLButtonElement | null>(null)

const introItems = [
  {
    q: '这是什么？',
    a: '这里是HIAS生存手册。主要面向HIAS学生，分享HIAS选课经验、生活教程。',
  },
  {
    q: '从哪里来？',
    a: '来自于一段痛苦经历的茫然和几个有趣想法的碰撞hhh',
  },
  {
    q: '到哪里去？',
    a: '笔者期望将该项目作为长期维护的目标（后续会继续扩展），为hias的学生社区生态助一份力',
  },
]

const rules = [
  {
    num: '01',
    title: '客观理性',
    desc: '聚焦课程内容、作业量、考核与办事流程，严禁人身攻击；全站不支持按教师姓名检索。',
  },
  {
    num: '02',
    title: '隐私脱敏',
    desc: '教师统一用拼音首字母大写，勿包含自己或他人的真实姓名、学号、联系方式或课题组信息。',
  },
  {
    num: '03',
    title: '版权底线',
    desc: '严禁上传、粘贴或索要受版权保护的历年试卷原题、未公开课件或内部题库。',
  },
  {
    num: '04',
    title: '理性参考',
    desc: '所有内容均为同学个人主观体验，不代表官方立场，请结合教务系统及学校最新通知判断。',
  },
]

function setBodyScrollLock(locked: boolean) {
  if (typeof document === 'undefined') return
  document.body.style.overflow = locked ? 'hidden' : ''
}

function goToStep(target: 1 | 2) {
  step.value = target
  nextTick(() => {
    modalRef.value?.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    if (target === 1) {
      nextBtnRef.value?.focus()
    } else {
      confirmBtnRef.value?.focus()
    }
  })
}

function closeIntro() {
  try { sessionStorage.setItem(SEEN_KEY, '1') } catch { /* 私密浏览仍可关闭 */ }
  visible.value = false
  setBodyScrollLock(false)
  nextTick(() => {
    if (previouslyFocused && previouslyFocused !== document.body && previouslyFocused.isConnected) {
      previouslyFocused.focus()
      return
    }
    const target = document.querySelector<HTMLElement>('main h1, .vp-doc h1, .VPContent')
    target?.setAttribute('tabindex', '-1')
    target?.focus({ preventScroll: true })
  })
}

function handleKeydown(e: KeyboardEvent) {
  if (!visible.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    closeIntro()
    return
  }
  if (e.key !== 'Tab' || !modalRef.value) return
  const focusable = modalRef.value.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')
  const first = focusable[0], last = focusable[focusable.length - 1]
  const outside = !modalRef.value.contains(document.activeElement)
  if (outside || (e.shiftKey ? document.activeElement === first : document.activeElement === last)) {
    e.preventDefault()
    ;(e.shiftKey ? last : first)?.focus()
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleKeydown)
  }
  const path = decodeURIComponent(route.path)
  if (path.endsWith('/rules') || path.endsWith('/rules.html')) {
    return
  }
  try { if (sessionStorage.getItem(SEEN_KEY)) return } catch { /* 使用当前页面会话 */ }
  previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null

  step.value = 1
  visible.value = true
  setBodyScrollLock(true)
  nextTick(() => nextBtnRef.value?.focus())
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeydown)
  }
  setBodyScrollLock(false)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="rules-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hias-welcome-title"
    >
      <div ref="modalRef" class="rules-modal">
        <!-- 顶部徽标 + 2 页进度指示 -->
        <div class="modal-top-bar">
          <div class="rules-badge">
            {{ step === 1 ? 'HIAS 生存手册 · 欢迎' : 'HIAS 生存手册 · 社区公约' }}
          </div>
          <div class="step-indicator" role="tablist" aria-label="弹窗页码">
            <button
              type="button"
              class="step-dot"
              :class="{ 'is-active': step === 1 }"
              aria-label="第 1 页：简介"
              :aria-selected="step === 1"
              @click="goToStep(1)"
            />
            <button
              type="button"
              class="step-dot"
              :class="{ 'is-active': step === 2 }"
              aria-label="第 2 页：社区公约"
              :aria-selected="step === 2"
              @click="goToStep(2)"
            />
            <span class="step-fraction">{{ step }} / 2</span>
          </div>
        </div>

        <!-- 第 1 页：开场白与项目初衷 -->
        <template v-if="step === 1">
          <h2 id="hias-welcome-title" class="rules-title">
            哈喽，大家好！
          </h2>

          <div class="intro-list">
            <div v-for="item in introItems" :key="item.q" class="intro-item">
              <div class="intro-q">{{ item.q }}</div>
              <p class="intro-a">{{ item.a }}</p>
            </div>
          </div>

          <div class="rules-actions">
            <button type="button" class="rules-detail-link" @click="closeIntro">跳过，进入网站</button>
            <button
              ref="nextBtnRef"
              type="button"
              class="hias-btn hias-btn-primary rules-confirm-btn"
              @click="goToStep(2)"
            >
              下一页：社区公约 →
            </button>
          </div>
        </template>

        <!-- 第 2 页：原社区公约 -->
        <template v-else>
          <h2 id="hias-welcome-title" class="rules-title">
            进入前，请了解社区公约
          </h2>

          <ul class="rules-list">
            <li v-for="rule in rules" :key="rule.num" class="rule-item">
              <span class="rule-num">{{ rule.num }}</span>
              <div>
                <div class="rule-heading">{{ rule.title }}</div>
                <p class="rule-desc">{{ rule.desc }}</p>
              </div>
            </li>
          </ul>

          <div class="rules-actions">
            <div class="page2-btn-row">
              <button
                type="button"
                class="hias-btn hias-btn-secondary back-step-btn"
                @click="goToStep(1)"
              >
                ← 上一页
              </button>
              <button
                ref="confirmBtnRef"
                type="button"
                class="hias-btn hias-btn-primary rules-confirm-btn"
                @click="closeIntro"
              >
                我已阅读并遵守社区公约，进入网站
              </button>
            </div>
            <a
              :href="withBase('/rules')"
              class="rules-detail-link"
              @click="closeIntro"
            >
              查看完整社区公约
            </a>
          </div>
        </template>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.rules-overlay {
  position: fixed;
  inset: 0;
  z-index: 200;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px 14px;
  overflow-y: auto;
}

.rules-modal {
  width: 100%;
  max-width: 580px;
  max-height: calc(100svh - 36px);
  overflow-y: auto;
  background: var(--hias-bg-card);
  border: 1px solid var(--hias-border-strong);
  border-radius: var(--hias-radius-xl);
  padding: 30px 28px 26px;
  box-shadow: 0 24px 64px rgba(15, 23, 42, 0.24);
  animation: modal-pop 0.28s cubic-bezier(0.16, 1, 0.3, 1) both;
}

@keyframes modal-pop {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.modal-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.rules-badge {
  display: inline-block;
  font-size: 13px;
  font-weight: 600;
  color: var(--hias-accent-ink);
  background: var(--hias-accent-soft);
  padding: 4px 12px;
  border-radius: var(--hias-radius-pill);
}

.step-indicator {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.step-dot {
  width: 8px;
  height: 8px;
  padding: 0;
  border-radius: 999px;
  border: none;
  background: var(--hias-border-strong);
  cursor: pointer;
  transition: width 0.2s ease, background-color 0.2s ease;
}

.step-dot.is-active {
  width: 22px;
  background: var(--vp-c-brand-1);
}

.step-fraction {
  margin-left: 4px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--hias-text-3);
  font-variant-numeric: tabular-nums;
}

.rules-title {
  margin: 0 0 20px;
  font-size: 27px;
  font-weight: 700;
  letter-spacing: -0.025em;
  color: var(--hias-text-1);
  line-height: 1.3;
}

.intro-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 24px;
}

.intro-item {
  padding: 15px 18px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-bg-surface);
  border: 1px solid var(--hias-border);
}

.intro-q {
  font-size: 15.5px;
  font-weight: 700;
  color: var(--vp-c-brand-1);
  margin-bottom: 5px;
}

.intro-a {
  margin: 0;
  font-size: 15px;
  line-height: 1.7;
  color: var(--hias-text-1);
}

.rules-list {
  list-style: none;
  margin: 0 0 24px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rule-item {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 13px 16px;
  border-radius: var(--hias-radius-md);
  background: var(--hias-bg-surface);
}

.rule-num {
  font-size: 13.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--vp-c-brand-1);
  padding-top: 2px;
  flex-shrink: 0;
}

.rule-heading {
  font-size: 15.5px;
  font-weight: 600;
  color: var(--hias-text-1);
  margin-bottom: 3px;
}

.rule-desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.65;
  color: var(--hias-text-2);
}

.rules-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.page2-btn-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}

.back-step-btn {
  padding: 14px 18px;
  font-size: 14.5px;
  flex-shrink: 0;
}

.rules-confirm-btn {
  width: 100%;
  flex: 1;
  padding: 14px 20px;
  font-size: 15.5px;
  white-space: normal;
  text-align: center;
  line-height: 1.3;
}

.rules-confirm-btn:focus:not(:focus-visible),
.back-step-btn:focus:not(:focus-visible),
.step-dot:focus:not(:focus-visible) {
  outline: none;
}

.rules-detail-link {
  font-size: 13.5px;
  color: var(--hias-text-3);
  text-decoration: none;
}

.rules-detail-link:hover {
  color: var(--vp-c-brand-1);
}

@media (max-width: 540px) {
  .rules-modal {
    padding: 22px 18px 20px;
  }

  .rules-title {
    font-size: 22px;
    margin-bottom: 16px;
  }

  .intro-item {
    padding: 13px 14px;
  }

  .intro-q {
    font-size: 14.5px;
  }

  .intro-a {
    font-size: 14px;
  }

  .page2-btn-row {
    flex-direction: column-reverse;
  }

  .back-step-btn {
    width: 100%;
    padding: 11px 16px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .rules-modal { animation: none; }
  .step-dot { transition: none; }
}
</style>
