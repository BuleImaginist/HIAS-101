<script setup lang="ts">
import { computed, defineComponent, h, type PropType, type VNode } from 'vue'
import { withBase } from 'vitepress'
import { tokenizeRichText, type CustomEmojiDef } from '../../data/custom-emojis'

type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'emoji'; emoji: CustomEmojiDef }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'u'; children: InlineNode[] }

type BlockNode =
  | { type: 'heading'; tier: 'lg' | 'md' | 'sm'; children: InlineNode[] }
  | { type: 'ol'; items: InlineNode[][] }
  | { type: 'ul'; items: InlineNode[][] }
  | { type: 'p'; lines: InlineNode[][] }

const props = withDefaults(
  defineProps<{
    text: string
    emojiSize?: number
    /** 对应「大标题」的 Markdown 井号数：办事指南为 2（##），课程评价为 4（####） */
    headingBaseLevel?: number
  }>(),
  {
    emojiSize: 20,
    headingBaseLevel: 2,
  },
)

function parseEmojiText(raw: string): InlineNode[] {
  if (!raw) return []
  return tokenizeRichText(raw).map((seg) =>
    seg.type === 'emoji'
      ? { type: 'emoji' as const, emoji: seg.emoji }
      : { type: 'text' as const, value: seg.value },
  )
}

/**
 * 安全的轻量行内格式解析器（零 v-html）：
 * 支持 **加粗**、<u>下划线</u>、*斜体* 及自定义表情 token，允许嵌套
 */
function parseInline(input: string, depth = 0): InlineNode[] {
  if (!input) return []
  if (depth > 5) return parseEmojiText(input)

  const nodes: InlineNode[] = []
  let i = 0
  let buf = ''

  const flush = () => {
    if (buf) {
      nodes.push(...parseEmojiText(buf))
      buf = ''
    }
  }

  while (i < input.length) {
    if (input.slice(i, i + 3).toLowerCase() === '<u>') {
      const closeIdx = input.toLowerCase().indexOf('</u>', i + 3)
      if (closeIdx > i + 3) {
        flush()
        nodes.push({
          type: 'u',
          children: parseInline(input.slice(i + 3, closeIdx), depth + 1),
        })
        i = closeIdx + 4
        continue
      }
    }

    if (input[i] === '*' && input[i + 1] === '*') {
      const closeIdx = input.indexOf('**', i + 2)
      if (closeIdx > i + 2) {
        flush()
        nodes.push({
          type: 'strong',
          children: parseInline(input.slice(i + 2, closeIdx), depth + 1),
        })
        i = closeIdx + 2
        continue
      }
    }

    if (input[i] === '*' && input[i + 1] !== '*') {
      let closeIdx = -1
      for (let j = i + 1; j < input.length; j++) {
        if (input[j] === '*' && input[j - 1] !== '*' && input[j + 1] !== '*') {
          closeIdx = j
          break
        }
      }
      if (closeIdx > i + 1) {
        flush()
        nodes.push({
          type: 'em',
          children: parseInline(input.slice(i + 1, closeIdx), depth + 1),
        })
        i = closeIdx + 1
        continue
      }
    }

    buf += input[i]
    i += 1
  }

  flush()
  return nodes
}

function renderInlineNodes(nodes: InlineNode[], emojiSize: number): Array<VNode | string> {
  return nodes.map((n, idx) => {
    if (n.type === 'text') return n.value
    if (n.type === 'emoji') {
      return h('img', {
        key: `e-${idx}`,
        src: withBase(n.emoji.src),
        alt: n.emoji.label,
        title: n.emoji.label,
        class: 'frt-emoji',
        style: { width: `${emojiSize}px`, height: `${emojiSize}px` },
        decoding: 'async',
      })
    }
    return h(n.type, { key: `${n.type}-${idx}` }, renderInlineNodes(n.children, emojiSize))
  })
}

const InlineRenderer = defineComponent({
  name: 'FormattedInlineRenderer',
  props: {
    nodes: { type: Array as PropType<InlineNode[]>, required: true },
    emojiSize: { type: Number, default: 20 },
  },
  setup(p) {
    return () => renderInlineNodes(p.nodes, p.emojiSize)
  },
})

function resolveHeadingTier(level: number, base: number): 'lg' | 'md' | 'sm' {
  if (level <= base) return 'lg'
  if (level === base + 1) return 'md'
  return 'sm'
}

const blocks = computed<BlockNode[]>(() => {
  const normalized = (props.text || '').replace(/\r\n/g, '\n')
  if (!normalized.trim()) return []

  const lines = normalized.split('\n')
  const out: BlockNode[] = []
  let idx = 0

  while (idx < lines.length) {
    const trimmed = lines[idx].trim()
    if (!trimmed) {
      idx += 1
      continue
    }

    const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/)
    if (hMatch) {
      out.push({
        type: 'heading',
        tier: resolveHeadingTier(hMatch[1].length, props.headingBaseLevel),
        children: parseInline(hMatch[2].trim()),
      })
      idx += 1
      continue
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: InlineNode[][] = []
      while (idx < lines.length) {
        const m = lines[idx].trim().match(/^\d+\.\s+(.*)$/)
        if (!m) break
        items.push(parseInline(m[1]))
        idx += 1
      }
      out.push({ type: 'ol', items })
      continue
    }

    if (/^[-•]\s+/.test(trimmed)) {
      const items: InlineNode[][] = []
      while (idx < lines.length) {
        const m = lines[idx].trim().match(/^[-•]\s+(.*)$/)
        if (!m) break
        items.push(parseInline(m[1]))
        idx += 1
      }
      out.push({ type: 'ul', items })
      continue
    }

    const paraLines: InlineNode[][] = []
    while (idx < lines.length) {
      const t = lines[idx].trim()
      if (!t || /^(#{1,6}\s+|\d+\.\s+|[-•]\s+)/.test(t)) break
      paraLines.push(parseInline(lines[idx]))
      idx += 1
    }
    if (paraLines.length > 0) {
      out.push({ type: 'p', lines: paraLines })
    }
  }

  return out
})
</script>

<template>
  <div class="frt-root">
    <template v-for="(block, bi) in blocks" :key="bi">
      <div
        v-if="block.type === 'heading'"
        class="frt-heading"
        :class="`is-${block.tier}`"
      >
        <InlineRenderer :nodes="block.children" :emoji-size="emojiSize" />
      </div>

      <ol v-else-if="block.type === 'ol'" class="frt-ol">
        <li v-for="(item, ii) in block.items" :key="ii">
          <InlineRenderer :nodes="item" :emoji-size="emojiSize" />
        </li>
      </ol>

      <ul v-else-if="block.type === 'ul'" class="frt-ul">
        <li v-for="(item, ii) in block.items" :key="ii">
          <InlineRenderer :nodes="item" :emoji-size="emojiSize" />
        </li>
      </ul>

      <p v-else class="frt-p">
        <template v-for="(line, li) in block.lines" :key="li">
          <br v-if="li > 0" />
          <InlineRenderer :nodes="line" :emoji-size="emojiSize" />
        </template>
      </p>
    </template>
  </div>
</template>

<style scoped>
.frt-root {
  color: var(--hias-text-1);
  font-size: 14.5px;
  line-height: 1.7;
  word-break: break-word;
}

.frt-heading {
  font-weight: 700;
  color: var(--hias-text-1);
  line-height: 1.35;
  margin: 10px 0 6px;
}

.frt-heading:first-child {
  margin-top: 0;
}

.frt-heading.is-lg {
  font-size: 18.5px;
  letter-spacing: -0.015em;
}

.frt-heading.is-md {
  font-size: 16.5px;
}

.frt-heading.is-sm {
  font-size: 15px;
  font-weight: 600;
}

.frt-p {
  margin: 0 0 8px;
}

.frt-p:last-child {
  margin-bottom: 0;
}

.frt-ol,
.frt-ul {
  margin: 4px 0 8px;
  padding-left: 22px;
}

.frt-ol {
  list-style: decimal;
}

.frt-ul {
  list-style: disc;
}

.frt-ol:last-child,
.frt-ul:last-child {
  margin-bottom: 0;
}

.frt-ol li,
.frt-ul li {
  margin: 3px 0;
}

.frt-root :deep(strong) {
  font-weight: 700;
}

.frt-root :deep(u) {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.frt-root :deep(em) {
  font-style: italic;
}

.frt-root :deep(.frt-emoji) {
  display: inline-block;
  vertical-align: -0.22em;
  margin: 0 2px;
  object-fit: contain;
}
</style>
