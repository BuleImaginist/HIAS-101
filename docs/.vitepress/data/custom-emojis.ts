export interface CustomEmojiDef {
  /** 写入纯文本 / Markdown 时的短码 */
  code: string
  /** 唯一标识 */
  id: string
  /** 中文名称与无障碍提示 */
  label: string
  /** 相对于 docs/public 的矢量高清资源路径 */
  src: string
}

/**
 * 站内自定义高清表情包注册表（支持后续无痛扩展更多校园专属表情）
 */
export const CUSTOM_EMOJIS: readonly CustomEmojiDef[] = [
  {
    code: '[鳄鱼]',
    id: 'croc',
    label: '鳄鱼',
    src: '/emojis/croc.svg',
  },
] as const

const CUSTOM_EMOJI_MAP = new Map<string, CustomEmojiDef>(
  CUSTOM_EMOJIS.map((item) => [item.code, item]),
)

export function getCustomEmoji(token: string): CustomEmojiDef | undefined {
  return CUSTOM_EMOJI_MAP.get(token)
}

export function isCustomEmoji(token: string): boolean {
  return CUSTOM_EMOJI_MAP.has(token)
}

export type RichEmojiSegment =
  | { type: 'text'; value: string }
  | { type: 'emoji'; emoji: CustomEmojiDef }

const ESCAPED_CODES = CUSTOM_EMOJIS.map((item) =>
  item.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
)
const TOKEN_REGEX =
  ESCAPED_CODES.length > 0 ? new RegExp(`(${ESCAPED_CODES.join('|')})`, 'g') : null

/**
 * 安全拆分文本中的自定义表情短码，避免使用 v-html
 */
export function tokenizeRichText(text: string): RichEmojiSegment[] {
  if (!text) return []
  if (!TOKEN_REGEX) return [{ type: 'text', value: text }]

  const segments: RichEmojiSegment[] = []
  let lastIndex = 0
  TOKEN_REGEX.lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, match.index) })
    }
    const found = CUSTOM_EMOJI_MAP.get(match[0])
    if (found) {
      segments.push({ type: 'emoji', emoji: found })
    } else {
      segments.push({ type: 'text', value: match[0] })
    }
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) })
  }
  return segments
}
