/**
 * HIAS 生存手册每条评价下自由评论云端接口（Cloudflare Workers + KV + 多层审核 + IP 限流与防刷）
 *
 * 接口：
 * - GET  /comments?threadId=...  获取单条评价下的评论、点赞与表情表态
 * - POST /comments               经频率限制、安全审核与字数校验后发表评论
 * - POST /likes                  基于 IP 指纹去重的点赞 / 取消点赞
 * - POST /reactions              同步快捷表情表态（防重复刷票）
 *
 * 环境变量（Worker Settings -> Variables and Secrets）：
 * - COMMENTS_KV      (KV Binding): 存储评论、点赞与表情统计
 * - ALLOWED_ORIGIN   (Text)      : 如 https://buleimaginist.github.io
 * - OPENAI_API_KEY   (Secret,可选): 配置后自动开启免费 OpenAI omni-moderation-latest 语义安全审核
 */

const ZH_PROFANITY_TERMS = [
  '傻逼', '煞笔', '沙比', '傻叉', '傻吊', '傻缺',
  '草泥马', '操你妈', '操你', '肏你', '日你妈', '妈的', '他妈的', '你妈逼', '尼玛逼',
  '狗娘养', '死全家', '去死吧', '脑残', '智障', '弱智', '贱人', '婊子', '狗东西',
  '王八蛋', '混蛋', '滚蛋', '人渣', '禽兽', '畜生', '杂种', '白痴', '蠢货',
  '垃圾老师', '垃圾教授', '恶心透顶', '变态老师', '死变态',
]

const VIOLATION_TERMS = [
  '代考', '找枪手', '论文代写', '有偿代写', '卖答案', '买答案', '售卖真题', '出售试卷',
]

const LATIN_PROFANITY_REGEX =
  /(?:^|[^a-z0-9])(sb|cnm|nmsl|tmd|nmd|rnm|mlgb|mmp|wcnm|fuck|fucking|fucker|motherfucker|shit|bullshit|bitch|asshole|bastard|retard|cunt)(?:$|[^a-z0-9])/i

const PHONE_REGEX = /(?<!\d)1[3-9]\d{9}(?!\d)/
const ID_CARD_REGEX =
  /(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)/

const ALLOWED_REACTIONS = new Set(['[鳄鱼]', '👍', '🔥', '☕', '🤯', '🙏'])

function checkRules(rawText) {
  const normalized = String(rawText || '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\uFEFF\u00AD]/g, '')
    .toLowerCase()
  const compactZh = normalized.replace(/[\s\-_*·•.,，。!?！？/\\|~`'"()（）【】[\]]+/g, '')
  const compactLatin = normalized.replace(/[._*·\-]+/g, '')

  for (const term of ZH_PROFANITY_TERMS) {
    if (compactZh.includes(term)) {
      return { ok: false, message: '内容包含不文明用语或疑似人身攻击表述，请修改后再发表。' }
    }
  }
  if (LATIN_PROFANITY_REGEX.test(normalized) || LATIN_PROFANITY_REGEX.test(compactLatin)) {
    return { ok: false, message: '内容包含不文明用语或敏感缩写，请保持友善客观交流。' }
  }
  if (PHONE_REGEX.test(normalized) || ID_CARD_REGEX.test(normalized)) {
    return { ok: false, message: '检测到疑似手机号或身份证号等个人隐私信息，请删除后再发表。' }
  }
  for (const term of VIOLATION_TERMS) {
    if (compactZh.includes(term)) {
      return { ok: false, message: '内容涉及违反社区规定与学术诚信的表述，已被拦截。' }
    }
  }
  return { ok: true }
}

async function checkAiModeration(text, env) {
  if (!env.OPENAI_API_KEY) return { ok: true }
  try {
    const res = await fetch('https://api.openai.com/v1/moderations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'omni-moderation-latest',
        input: text,
      }),
    })
    if (!res.ok) return { ok: true }
    const data = await res.json()
    if (data?.results?.[0]?.flagged) {
      return {
        ok: false,
        message: '内容未通过语义安全审核（可能包含攻击性或不当表述），请调整语气后重试。',
      }
    }
  } catch {
    // 外部接口超时不阻断正常使用
  }
  return { ok: true }
}

async function hashClientFingerprint(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  const bytes = new TextEncoder().encode(`hias-fp:${ip}`)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest).slice(0, 8))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * 简易每分钟 IP 限流（基于 KV TTL 窗口）
 */
async function checkRateLimit(env, fp, bucket, maxPerMinute) {
  const key = `rl:${bucket}:${fp}:${Math.floor(Date.now() / 60000)}`
  const current = Number((await env.COMMENTS_KV.get(key)) || 0)
  if (current >= maxPerMinute) {
    return false
  }
  await env.COMMENTS_KV.put(key, String(current + 1), { expirationTtl: 120 })
  return true
}

function corsHeaders(origin, allowedOrigin) {
  const allow =
    !allowedOrigin || allowedOrigin === '*'
      ? origin || '*'
      : origin === allowedOrigin
        ? origin
        : allowedOrigin

  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
  }
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...headers,
    },
  })
}

function sanitizePublicState(raw) {
  const comments = Array.isArray(raw?.comments) ? raw.comments : []
  const likes = Number(raw?.likes || 0)
  const reactions =
    raw?.reactions && typeof raw.reactions === 'object' ? raw.reactions : {}
  return { comments, likes, reactions }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const origin = request.headers.get('Origin') || ''
    const allowedOrigin = env.ALLOWED_ORIGIN || 'https://buleimaginist.github.io'
    const headers = corsHeaders(origin, allowedOrigin)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers })
    }

    if (allowedOrigin !== '*' && origin && origin !== allowedOrigin) {
      return json({ ok: false, message: 'Forbidden origin' }, 403, headers)
    }

    if (!env.COMMENTS_KV) {
      return json({ ok: false, message: '未绑定 COMMENTS_KV 命名空间' }, 500, headers)
    }

    if (request.method === 'GET' && url.pathname === '/comments') {
      const threadId = (url.searchParams.get('threadId') || '').trim().slice(0, 200)
      if (!threadId) return json({ ok: false, message: '缺少 threadId' }, 400, headers)
      const raw = await env.COMMENTS_KV.get(`thread:${threadId}`, 'json')
      return json(sanitizePublicState(raw), 200, headers)
    }

    const fp = await hashClientFingerprint(request)

    if (request.method === 'POST' && url.pathname === '/comments') {
      const allowed = await checkRateLimit(env, fp, 'comment', 6)
      if (!allowed) {
        return json({ ok: false, message: '发表过于频繁，请 1 分钟后再试' }, 429, headers)
      }

      const body = await request.json().catch(() => null)
      const threadId = String(body?.threadId || '').trim().slice(0, 200)
      const nickname =
        String(body?.nickname || '匿名同学').trim().slice(0, 16) || '匿名同学'
      const content = String(body?.content || '').trim()

      if (!threadId || !content) {
        return json({ ok: false, message: '请填写完整的评论内容' }, 400, headers)
      }
      if (content.length > 300) {
        return json({ ok: false, message: '单条评论请控制在 300 字以内' }, 400, headers)
      }

      const combined = `${nickname}\n${content}`
      const ruleCheck = checkRules(combined)
      if (!ruleCheck.ok) {
        return json({ ok: false, message: ruleCheck.message }, 422, headers)
      }

      const aiCheck = await checkAiModeration(combined, env)
      if (!aiCheck.ok) {
        return json({ ok: false, message: aiCheck.message }, 422, headers)
      }

      const key = `thread:${threadId}`
      const state = (await env.COMMENTS_KV.get(key, 'json')) || {
        comments: [],
        likes: 0,
        likedFps: [],
        reactions: {},
        reactionFps: {},
      }

      const comment = {
        id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        threadId,
        nickname,
        content,
        createdAt: new Date().toISOString(),
      }

      state.comments = [...(state.comments || []), comment].slice(-200)
      await env.COMMENTS_KV.put(key, JSON.stringify(state))

      return json({ ok: true, comment }, 201, headers)
    }

    if (request.method === 'POST' && url.pathname === '/likes') {
      const allowed = await checkRateLimit(env, fp, 'like', 20)
      if (!allowed) {
        return json({ ok: false, message: '操作过于频繁，请稍后再试' }, 429, headers)
      }

      const body = await request.json().catch(() => null)
      const threadId = String(body?.threadId || '').trim().slice(0, 200)
      const wantLike = Number(body?.delta) > 0
      if (!threadId) return json({ ok: false, message: '缺少 threadId' }, 400, headers)

      const key = `thread:${threadId}`
      const state = (await env.COMMENTS_KV.get(key, 'json')) || {
        comments: [],
        likes: 0,
        likedFps: [],
        reactions: {},
        reactionFps: {},
      }

      const likedSet = new Set(Array.isArray(state.likedFps) ? state.likedFps : [])
      if (wantLike && !likedSet.has(fp)) {
        likedSet.add(fp)
        state.likes = Number(state.likes || 0) + 1
      } else if (!wantLike && likedSet.has(fp)) {
        likedSet.delete(fp)
        state.likes = Math.max(0, Number(state.likes || 0) - 1)
      }
      state.likedFps = Array.from(likedSet).slice(-500)
      await env.COMMENTS_KV.put(key, JSON.stringify(state))

      return json({ ok: true, likes: state.likes }, 200, headers)
    }

    if (request.method === 'POST' && url.pathname === '/reactions') {
      const allowed = await checkRateLimit(env, fp, 'react', 30)
      if (!allowed) {
        return json({ ok: false, message: '操作过于频繁，请稍后再试' }, 429, headers)
      }

      const body = await request.json().catch(() => null)
      const threadId = String(body?.threadId || '').trim().slice(0, 200)
      const emoji = String(body?.emoji || '').trim()
      const wantAdd = Number(body?.delta) > 0
      if (!threadId || !ALLOWED_REACTIONS.has(emoji)) {
        return json({ ok: false, message: '无效的表情表态参数' }, 400, headers)
      }

      const key = `thread:${threadId}`
      const state = (await env.COMMENTS_KV.get(key, 'json')) || {
        comments: [],
        likes: 0,
        likedFps: [],
        reactions: {},
        reactionFps: {},
      }

      state.reactions = state.reactions && typeof state.reactions === 'object' ? state.reactions : {}
      state.reactionFps =
        state.reactionFps && typeof state.reactionFps === 'object' ? state.reactionFps : {}

      const fpSet = new Set(Array.isArray(state.reactionFps[emoji]) ? state.reactionFps[emoji] : [])
      if (wantAdd && !fpSet.has(fp)) {
        fpSet.add(fp)
        state.reactions[emoji] = Number(state.reactions[emoji] || 0) + 1
      } else if (!wantAdd && fpSet.has(fp)) {
        fpSet.delete(fp)
        const nextVal = Math.max(0, Number(state.reactions[emoji] || 1) - 1)
        if (nextVal === 0) delete state.reactions[emoji]
        else state.reactions[emoji] = nextVal
      }
      state.reactionFps[emoji] = Array.from(fpSet).slice(-500)
      await env.COMMENTS_KV.put(key, JSON.stringify(state))

      return json({ ok: true, reactions: state.reactions }, 200, headers)
    }

    return json({ ok: false, message: 'Not Found' }, 404, headers)
  },
}
