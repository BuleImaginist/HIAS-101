/**
 * HIAS 生存手册免 GitHub 匿名评课直投 + 评价数排行榜 + 服务端审核与防刷（Cloudflare Workers）
 *
 * - POST /             经 IP 限流、可选 Turnstile 人机校验、字数与脏话/隐私/AI 语义审核后创建 GitHub Issue
 * - GET  /leaderboard  返回实时投稿的评价数排行榜统计（需绑定 LEADERBOARD_KV）
 *
 * 环境变量（Worker Settings -> Variables and Secrets）：
 * - GITHUB_TOKEN      (Secret, 必填): 仅授予 Issues Read & Write 的细粒度 PAT
 * - GITHUB_REPO       (Text,   可选): 默认 BuleImaginist/HIAS-101
 * - ALLOWED_ORIGIN    (Text,   可选): 默认 https://buleimaginist.github.io
 * - LEADERBOARD_KV    (KV,     可选): 用于实时排行榜计数与 IP 限流
 * - TURNSTILE_SECRET  (Secret, 可选): 配置后启用 Cloudflare Turnstile 人机验证
 * - OPENAI_API_KEY    (Secret, 可选): 配置后开启免费 omni-moderation-latest 语义安全审核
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

function checkRules(rawText) {
  const normalized = String(rawText || '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\uFEFF\u00AD]/g, '')
    .toLowerCase()
  const compactZh = normalized.replace(/[\s\-_*·•.,，。!?！？/\\|~`'"()（）【】[\]]+/g, '')
  const compactLatin = normalized.replace(/[._*·\-]+/g, '')

  for (const term of ZH_PROFANITY_TERMS) {
    if (compactZh.includes(term)) {
      return { ok: false, message: '内容包含不文明用语或疑似人身攻击表述，请修改后再提交。' }
    }
  }
  if (LATIN_PROFANITY_REGEX.test(normalized) || LATIN_PROFANITY_REGEX.test(compactLatin)) {
    return { ok: false, message: '内容包含不文明用语或敏感缩写，请保持客观理性表达。' }
  }
  if (PHONE_REGEX.test(normalized) || ID_CARD_REGEX.test(normalized)) {
    return { ok: false, message: '检测到疑似手机号或身份证号等个人隐私信息，请删除后再提交。' }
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
      body: JSON.stringify({ model: 'omni-moderation-latest', input: text }),
    })
    if (!res.ok) return { ok: true }
    const data = await res.json()
    if (data?.results?.[0]?.flagged) {
      return { ok: false, message: '内容未通过语义安全审核，请修改为客观理性的表达后重试。' }
    }
  } catch {
    // fallback safely
  }
  return { ok: true }
}

async function verifyTurnstile(token, ip, env) {
  if (!env.TURNSTILE_SECRET) return true
  if (!token) return false
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        secret: env.TURNSTILE_SECRET,
        response: token,
        remoteip: ip || '',
      }),
    })
    if (!res.ok) return false
    const data = await res.json()
    return Boolean(data?.success)
  } catch {
    return false
  }
}

async function checkSubmitRateLimit(env, ip) {
  if (!env.LEADERBOARD_KV) return true
  const bytes = new TextEncoder().encode(`hias-submit:${ip || 'unknown'}`)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const fp = Array.from(new Uint8Array(digest).slice(0, 8))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  // 每 10 分钟同一 IP 最多提交 5 篇评价
  const key = `rl:submit:${fp}:${Math.floor(Date.now() / 600000)}`
  const current = Number((await env.LEADERBOARD_KV.get(key)) || 0)
  if (current >= 5) return false
  await env.LEADERBOARD_KV.put(key, String(current + 1), { expirationTtl: 700 })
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

function jsonResponse(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...headers,
    },
  })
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
      return jsonResponse({ ok: false, message: 'Forbidden origin' }, 403, headers)
    }

    if (request.method === 'GET' && url.pathname === '/leaderboard') {
      if (!env.LEADERBOARD_KV) {
        return jsonResponse({ entries: [] }, 200, headers)
      }
      const counts = (await env.LEADERBOARD_KV.get('review:counts', 'json')) || {}
      const entries = Object.entries(counts)
        .map(([nickname, count]) => ({ nickname, count: Number(count || 0) }))
        .filter((item) => item.count > 0)
        .sort((a, b) => b.count - a.count)
      return jsonResponse({ entries }, 200, headers)
    }

    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, message: 'Method Not Allowed' }, 405, headers)
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || ''
    const rateOk = await checkSubmitRateLimit(env, clientIp)
    if (!rateOk) {
      return jsonResponse(
        { ok: false, message: '提交过于频繁，请稍后再试（每 10 分钟最多 5 篇）。' },
        429,
        headers,
      )
    }

    let payload
    try {
      payload = await request.json()
    } catch {
      return jsonResponse({ ok: false, message: '无效的 JSON 请求体' }, 400, headers)
    }

    if (payload.honeypot && String(payload.honeypot).trim().length > 0) {
      return jsonResponse({ ok: true, message: '已收到投稿' }, 200, headers)
    }

    const turnstileOk = await verifyTurnstile(payload.turnstileToken, clientIp, env)
    if (!turnstileOk) {
      return jsonResponse({ ok: false, message: '人机验证未通过，请刷新后重试。' }, 403, headers)
    }

    const courseTitle = String(payload.courseTitle || '').trim()
    const college = String(payload.college || '').trim()
    const takeaways = String(payload.takeawaysAndTips || '').trim()
    const attendance = String(payload.attendanceAndWorkload || '').trim()
    const grading = String(payload.examAndGrading || '').trim()
    const recommended = String(payload.recommendedFor || '').trim()
    const includeInLeaderboard = Boolean(payload.includeInLeaderboard)
    const nickname = String(payload.nickname || '').trim().slice(0, 16)

    if (!courseTitle || !college || takeaways.length < 10) {
      return jsonResponse(
        { ok: false, message: '请选择课程并填写至少 10 字的真实评价' },
        400,
        headers,
      )
    }

    if (
      takeaways.length > 600 ||
      attendance.length > 300 ||
      grading.length > 300 ||
      recommended.length > 80
    ) {
      return jsonResponse({ ok: false, message: '部分栏位超出字数上限，请精简后再提交' }, 400, headers)
    }

    const combinedText = [takeaways, attendance, grading, recommended, nickname].join('\n')
    const ruleCheck = checkRules(combinedText)
    if (!ruleCheck.ok) {
      return jsonResponse({ ok: false, message: ruleCheck.message }, 422, headers)
    }

    const aiCheck = await checkAiModeration(combinedText, env)
    if (!aiCheck.ok) {
      return jsonResponse({ ok: false, message: aiCheck.message }, 422, headers)
    }

    const repo = env.GITHUB_REPO || 'BuleImaginist/HIAS-101'
    const token = env.GITHUB_TOKEN

    if (!token) {
      return jsonResponse(
        { ok: false, message: '服务端尚未配置 GITHUB_TOKEN Secret' },
        500,
        headers,
      )
    }

    const issueTitle = `[课程评价] ${courseTitle}（${college}）`
    const issueBody = [
      '### 课程评价投稿（来自站内评课台）',
      '',
      '```text',
      String(payload.plainText || takeaways).slice(0, 4000),
      '```',
      '',
      '<details>',
      '<summary>点击展开自动生成的 Markdown 片段</summary>',
      '',
      '```markdown',
      String(payload.markdown || '').slice(0, 4000),
      '```',
      '',
      '</details>',
    ].join('\n')

    const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'HIAS-101-Worker',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        title: issueTitle,
        body: issueBody,
        labels: ['course-review'],
      }),
    })

    if (!ghRes.ok) {
      return jsonResponse(
        { ok: false, message: `GitHub API 返回异常（${ghRes.status}）` },
        502,
        headers,
      )
    }

    if (
      includeInLeaderboard &&
      nickname &&
      nickname !== '匿名' &&
      nickname !== '匿名同学' &&
      env.LEADERBOARD_KV
    ) {
      const counts = (await env.LEADERBOARD_KV.get('review:counts', 'json')) || {}
      counts[nickname] = Number(counts[nickname] || 0) + 1
      await env.LEADERBOARD_KV.put('review:counts', JSON.stringify(counts))
    }

    const created = await ghRes.json()
    return jsonResponse(
      {
        ok: true,
        message: '提交成功！感谢你的分享，维护者核对脱敏后会尽快同步至课程大舞台。',
        issueUrl: created.html_url,
      },
      201,
      headers,
    )
  },
}
