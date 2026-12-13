export type ModerationCategory = 'profanity' | 'privacy' | 'violation'

export interface ModerationResult {
  ok: boolean
  category?: ModerationCategory
  message?: string
}

/**
 * 全站统一文字长度上限配置（前端输入限制、提示计数与服务端校验保持一致）
 */
export const FIELD_LIMITS = {
  teacher: 30,
  customTerm: 20,
  takeawaysAndTips: 600,
  attendanceAndWorkload: 300,
  examAndGrading: 300,
  recommendedFor: 80,
  lifeLogistics: 300,
  lifeDetails: 2000,
  nickname: 16,
  comment: 300,
} as const

/**
 * 明确无歧义的中文脏话与人身攻击词（避开正常学术与日常词汇）
 */
const ZH_PROFANITY_TERMS = [
  '傻逼',
  '煞笔',
  '沙比',
  '傻叉',
  '傻吊',
  '傻缺',
  '草泥马',
  '操你妈',
  '操你',
  '肏你',
  '日你妈',
  '妈的',
  '他妈的',
  '你妈逼',
  '尼玛逼',
  '狗娘养',
  '死全家',
  '去死吧',
  '脑残',
  '智障',
  '弱智',
  '贱人',
  '婊子',
  '狗东西',
  '王八蛋',
  '混蛋',
  '滚蛋',
  '人渣',
  '禽兽',
  '畜生',
  '杂种',
  '白痴',
  '蠢货',
  '垃圾老师',
  '垃圾教授',
  '恶心透顶',
  '变态老师',
  '死变态',
]

/**
 * 英文及拼音缩写脏话（仅按独立词边界匹配，避免误伤 usb / class / matlab / isbn 等学术词）
 */
const LATIN_PROFANITY_REGEX =
  /(?:^|[^a-z0-9])(sb|cnm|nmsl|tmd|nmd|rnm|mlgb|mmp|wcnm|fuck|fucking|fucker|motherfucker|shit|bullshit|bitch|asshole|bastard|retard|cunt)(?:$|[^a-z0-9])/i

/**
 * 违规学术/作弊关键词
 */
const VIOLATION_TERMS = [
  '代考',
  '找枪手',
  '论文代写',
  '有偿代写',
  '卖答案',
  '买答案',
  '售卖真题',
  '出售试卷',
]

/** 手机号（中国大陆 11 位） */
const PHONE_REGEX = /(?<!\d)1[3-9]\d{9}(?!\d)/

/** 18 位公民身份号码 */
const ID_CARD_REGEX =
  /(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)/

/**
 * 文本归一化：统一全角/半角、转小写、去除零宽隐形字符
 */
function normalizeBase(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\uFEFF\u00AD]/g, '')
    .toLowerCase()
}

/**
 * 紧凑中文文本：去除插空空格与常见干扰符号（防止「傻 逼」「傻*逼」「草.泥.马」绕过）
 */
function compactForZhCheck(normalized: string): string {
  return normalized.replace(/[\s\-_*·•.,，。!?！？/\\|~`'"()（）【】[\]]+/g, '')
}

/**
 * 对单段用户输入执行多层安全审核：
 * 1. 抗变形脏话与人身攻击拦截
 * 2. 手机号 / 身份证号等隐私泄露防护
 * 3. 学术作弊与违规交易拦截
 */
export function moderateContent(rawText: string): ModerationResult {
  const text = (rawText || '').trim()
  if (!text) return { ok: true }

  const normalized = normalizeBase(text)
  const compactZh = compactForZhCheck(normalized)

  // 1. 脏话与人身攻击检查
  for (const term of ZH_PROFANITY_TERMS) {
    if (compactZh.includes(term)) {
      return {
        ok: false,
        category: 'profanity',
        message: '内容包含不文明用语或疑似人身攻击表述，请修改为客观理性的表达后再提交。',
      }
    }
  }

  // 同时对去掉中间干扰点的拉丁缩写（如 "s.b" / "c n m"）做边界检测
  const spacedLatin = normalized.replace(/[._*·\-]+/g, '')
  if (
    LATIN_PROFANITY_REGEX.test(normalized) ||
    LATIN_PROFANITY_REGEX.test(spacedLatin)
  ) {
    return {
      ok: false,
      category: 'profanity',
      message: '内容包含不文明用语或敏感缩写，请保持客观友善的交流氛围。',
    }
  }

  // 2. 隐私脱敏检查
  if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}|学号[：:\s]*[a-z0-9]{6,}|\b\d{12,18}\b/i.test(text) || PHONE_REGEX.test(normalized) || ID_CARD_REGEX.test(normalized)) {
    return {
      ok: false,
      category: 'privacy',
      message: '检测到疑似邮箱、学号、手机号或身份证号等个人隐私信息，为保护安全请删除后再提交。',
    }
  }

  // 3. 学术违规词检查
  for (const term of VIOLATION_TERMS) {
    if (compactZh.includes(term)) {
      return {
        ok: false,
        category: 'violation',
        message: '内容涉及违反社区规定与学术诚信的表述，请修改后再提交。',
      }
    }
  }

  return { ok: true }
}

/**
 * 批量校验多个表单字段，返回首个不合规字段的友好提示
 */
export function moderateFields(
  fields: Array<{ label: string; value: string }>,
): ModerationResult {
  for (const field of fields) {
    const res = moderateContent(field.value)
    if (!res.ok) {
      return {
        ...res,
        message: `「${field.label}」${res.message}`,
      }
    }
  }
  return { ok: true }
}
