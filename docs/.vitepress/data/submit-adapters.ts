import {
  SITE_CONFIG,
  getCollegeFolder,
} from './site-config'
import type {
  LifeGuideSubmissionPayload,
  ReviewSubmissionPayload,
  SubmitResult,
} from './schema'

export function isWebhookSubmissionEnabled(): boolean {
  return Boolean(SITE_CONFIG.submission.webhookUrl.trim())
}

export function getSubmissionEmail(): string {
  return SITE_CONFIG.submission.email.trim()
}

export function getCourseSurveyUrl(): string {
  return (
    SITE_CONFIG.submission.courseSurveyUrl.trim() ||
    SITE_CONFIG.submission.surveyUrl.trim()
  )
}

export function getLifeSurveyUrl(): string {
  return (
    SITE_CONFIG.submission.lifeSurveyUrl.trim() ||
    SITE_CONFIG.submission.surveyUrl.trim()
  )
}

/**
 * 生成自动预填好的「课程评价」邮件投稿链接（mailto）
 */
export function buildReviewMailtoUrl(payload: ReviewSubmissionPayload): string {
  const email = getSubmissionEmail()
  const subject = `[HIAS 课程评价投稿] ${payload.courseTitle}`
  const body = formatPlainReview(payload)
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

/**
 * 生成自动预填好的「办事指南」邮件投稿链接（mailto）
 */
export function buildLifeGuideMailtoUrl(
  payload: LifeGuideSubmissionPayload,
): string {
  const email = getSubmissionEmail()
  const prefix =
    payload.mode === 'update' ? 'HIAS 办事指南补充/纠错' : 'HIAS 办事指南投稿'
  const subject = `[${prefix}] ${payload.title.trim() || '办事主题'}`
  const body = formatPlainLifeGuide(payload)
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

function currentYearMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function formatReviewBullet(label: string, content: string): string {
  const clean = content.trim()
  if (!clean) return ''
  if (clean.includes('\n') || /^(?:#{1,6}\s|\d+\.\s|[-•]\s)/.test(clean)) {
    const indented = clean
      .split('\n')
      .map((line) => (line.trim() ? `  ${line}` : ''))
      .join('\n')
    return `- **${label}**：\n\n${indented}`
  }
  return `- **${label}**：${clean}`
}

/**
 * 生成易读的纯文本评课卡片（适合直接粘贴至匿名问卷或发送给维护者）
 */
export function formatPlainReview(payload: ReviewSubmissionPayload): string {
  const stars = (n: number) => `${'★'.repeat(n)}${'☆'.repeat(5 - n)} (${n}/5)`
  const nick = payload.nickname.trim() || '匿名同学'
  const leaderboardLine = payload.includeInLeaderboard
    ? `评价数排行榜：参与统计（署名：${nick}）`
    : '评价数排行榜：不参与统计（匿名）'


  const lines = [
    `【HIAS 生存手册 · 课程经验投稿】${payload.courseTitle}`,
    `开课单位：${payload.college}${payload.courseType ? `｜${payload.courseType}` : ''}${payload.credits ? `｜${payload.credits}` : ''}`,
    `修读信息：${payload.term}｜授课教师（首字母）：${payload.teacher || '未填写'}`,
    payload.scores ? `综合评分：${stars(payload.scores.overall)}（给分 ${payload.scores.grading} / 轻松 ${payload.scores.workload} / 收获 ${payload.scores.gain}）` : '',
    payload.tags.length > 0
      ? `课程标签：${payload.tags.map((t) => `#${t}`).join(' ')}`
      : '',
    payload.attendanceAndWorkload.trim()
      ? `\n[考勤与平时任务]\n${payload.attendanceAndWorkload.trim()}`
      : '',
    payload.examAndGrading.trim()
      ? `\n[考核与给分体验]\n${payload.examAndGrading.trim()}`
      : '',
    `\n[课程收获与避雷建议]\n${payload.takeawaysAndTips.trim()}`,
    payload.recommendedFor.trim()
      ? `\n[推荐人群]\n${payload.recommendedFor.trim()}`
      : '',
    `\n${leaderboardLine}`,
  ]
  return lines.filter(Boolean).join('\n')
}

/**
 * 生成标准 Markdown 评价片段（供 GitHub 网页直接编辑或 Fork 提 PR 使用）
 */
export function formatMarkdownReview(
  payload: ReviewSubmissionPayload,
  reviewId?: string,
): string {
  const nick = payload.nickname.trim()
  const scores = payload.scores
  const authorLine =
    payload.includeInLeaderboard && nick && nick !== '匿名同学' && nick !== '匿名'
      ? `- **评价署名**：${nick}`
      : null

  return [
    `### 评价（${payload.term}${payload.teacher ? `｜${payload.teacher}` : ''}）`,
    reviewId && /^[a-zA-Z0-9_-]+$/.test(reviewId) ? `<!-- review-id: ${reviewId} -->` : null,
    '',
    authorLine,
    scores
      ? `- **评分参考**：综合 ${scores.overall}/5｜给分 ${scores.grading}/5｜轻松度 ${scores.workload}/5｜收获 ${scores.gain}/5`
      : null,
    payload.tags.length > 0
      ? `- **印象标签**：${payload.tags.map((t) => `\`#${t}\``).join(' ')}`
      : null,
    formatReviewBullet('考勤与平时任务', payload.attendanceAndWorkload),
    formatReviewBullet('考核与给分体验', payload.examAndGrading),
    formatReviewBullet('课程收获与避雷建议', payload.takeawaysAndTips),
    formatReviewBullet('推荐人群', payload.recommendedFor),
  ]
    .filter((line) => line !== null && line !== '')
    .join('\n')
}

/**
 * 通过已部署的 Cloudflare Worker 免 GitHub 匿名一键直投课程评价
 */
export async function submitReviewViaWebhook(
  payload: ReviewSubmissionPayload,
  turnstileToken = '',
): Promise<SubmitResult> {
  const webhookUrl = SITE_CONFIG.submission.webhookUrl.trim()
  if (!webhookUrl) {
    return {
      ok: false,
      message: '站点暂未启用匿名直投接口，请使用下方 GitHub Issue / 复制卡片方式投稿。',
    }
  }

  const controller = new AbortController()
  const timer = typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 15000) : null

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        mode: payload.mode,
        courseTitle: payload.courseTitle,
        college: payload.college,
        courseType: payload.courseType,
        credits: payload.credits,
        teacher: payload.teacher,
        term: payload.term,
        scores: payload.scores,
        tags: payload.tags,
        attendanceAndWorkload: payload.attendanceAndWorkload,
        examAndGrading: payload.examAndGrading,
        takeawaysAndTips: payload.takeawaysAndTips,
        recommendedFor: payload.recommendedFor,
        nickname: payload.includeInLeaderboard ? payload.nickname : '',
        includeInLeaderboard: payload.includeInLeaderboard,
        honeypot: payload.honeypot,
        plainText: formatPlainReview(payload),
        markdown: formatMarkdownReview(payload),
        turnstileToken: turnstileToken || undefined,
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        message: data.message || `直投接口返回异常（HTTP ${res.status}），可改用下方通道投稿。`,
      }
    }
    return {
      ok: true,
      message: data.message || '提交成功！维护者核对脱敏后会尽快同步至课程大舞台。',
      issueUrl: data.issueUrl,
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError'
    return {
      ok: false,
      message: isAbort
        ? '直投请求超时，请检查网络或改用下方 GitHub Issue / 一键复制卡片投稿。'
        : '暂时无法连接匿名直投服务，请改用下方 GitHub Issue / 一键复制卡片投稿。',
    }
  } finally {
    if (timer !== null && typeof window !== 'undefined') {
      window.clearTimeout(timer)
    }
  }
}

/**
 * 生成自动预填好的「课程经历分享」GitHub Issue 网页表单链接
 */
export function buildPrefilledGitHubIssueUrl(
  payload: ReviewSubmissionPayload,
): string {
  const baseUrl = `https://github.com/${SITE_CONFIG.githubRepo}/issues/new`
  const params = new URLSearchParams()
  const nick = payload.nickname.trim() || '匿名同学'

  params.set('template', 'course-review.yml')
  params.set('title', `[课程经历分享] ${payload.courseTitle}`)
  params.set('course_name', payload.courseTitle)
  params.set(
    'college_and_type',
    [payload.college, payload.courseType, payload.credits]
      .filter(Boolean)
      .join('｜'),
  )
  params.set(
    'teacher_and_term',
    `${payload.term}｜${payload.teacher || '未填写'}`,
  )
  params.set(
    'scores_and_tags',
    [
      payload.scores ? `评分：综合 ${payload.scores.overall}/5｜给分 ${payload.scores.grading}/5｜轻松 ${payload.scores.workload}/5｜收获 ${payload.scores.gain}/5` : '',
      payload.tags.length > 0
        ? `标签：${payload.tags.map((t) => `#${t}`).join(' ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
  )
  if (payload.attendanceAndWorkload.trim()) params.set('attendance_and_workload', payload.attendanceAndWorkload.trim())
  if (payload.examAndGrading.trim()) params.set('exam_and_grading', payload.examAndGrading.trim())
  params.set(
    'takeaways_and_tips',
    [
      payload.takeawaysAndTips.trim(),
      payload.recommendedFor.trim()
        ? `\n推荐人群：${payload.recommendedFor.trim()}`
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
  )
  params.set(
    'author_and_leaderboard',
    payload.includeInLeaderboard
      ? `参与用户评价数排行榜｜署名：${nick}`
      : '不参与排行榜（文章不署名）',
  )

  return `${baseUrl}?${params.toString()}`
}

/**
 * 生成直达 GitHub 网页编辑指定课程 `.md` 文件的链接（无需本地 Git，改完点 Commit 即可发 PR）
 */
export function buildCourseGitHubEditUrl(
  college: string,
  courseTitle: string,
): string {
  const folder = getCollegeFolder(college)
  const encodedPath = ['docs', 'courses', folder, `${courseTitle}.md`]
    .map((seg) => encodeURIComponent(seg))
    .join('/')
  return `https://github.com/${SITE_CONFIG.githubRepo}/edit/main/${encodedPath}`
}

/**
 * 生成易读的纯文本「办事指南」卡片（适合直接粘贴至匿名问卷或发给维护者）
 */
export function formatPlainLifeGuide(
  payload: LifeGuideSubmissionPayload,
): string {
  const modeLabel =
    payload.mode === 'update' ? '补充／纠错' : '新写指南'
  const lines = [
    `【HIAS 办事指南｜${modeLabel}】${payload.title.trim()}`,
    payload.verifiedMonth ? `实测核验年月：${payload.verifiedMonth}` : '',
    payload.logistics.trim()
      ? `\n[办事地点、时间、材料]\n${payload.logistics.trim()}`
      : '',
    `\n[详细说明]\n${payload.details.trim()}`,
    payload.nickname.trim()
      ? `\n署名：${payload.nickname.trim()}`
      : '\n署名：匿名同学',
  ]
  return lines.filter(Boolean).join('\n')
}

/**
 * 生成标准「办事指南」Markdown 片段或完整文档（供 GitHub 网页直接编辑或提 PR）
 */
export function formatMarkdownLifeGuide(
  payload: LifeGuideSubmissionPayload,
): string {
  const title = payload.title.trim() || '办事主题'
  const logistics = payload.logistics.trim()
  const details = payload.details.trim() || '待补充详细说明。'
  const nick = payload.nickname.trim()
  const dateStamp = currentYearMonth()
  const singleLineLogistics = logistics.replace(/\s+/g, ' ').slice(0, 120)
  const summary = details.replace(/[#*_`<>]+/g, '').replace(/\s+/g, ' ').slice(0, 60)

  if (payload.mode === 'update') {
    const parts = [
      `### 补充 / 纠错（${dateStamp}${nick ? `｜${nick}` : ''}）`,
      '',
      payload.verifiedMonth ? `本次补充实测于 ${payload.verifiedMonth}。` : null,
      logistics ? `${logistics}\n` : null,
      details,
    ]
    return parts.filter((line) => line !== null).join('\n')
  }

  const lines = [
    '---',
    `title: ${JSON.stringify(title)}`,
    singleLineLogistics ? `logistics: ${JSON.stringify(singleLineLogistics)}` : null,
    payload.verifiedMonth ? `lastVerified: ${JSON.stringify(payload.verifiedMonth)}` : null,
    `summary: ${JSON.stringify(summary)}`,
    nick ? `contributors:\n  - ${JSON.stringify(nick)}` : null,
    '---',
    '',
    `# ${title}`,
    '',
    logistics ? `${logistics}\n` : null,
    details,
    nick ? `\n> 由 ${nick} 整理` : null,
  ]
  return lines.filter((line) => line !== null).join('\n')
}

/**
 * 生成完整预填好的「办事指南」GitHub Issue 网页表单链接
 */
export function buildPrefilledLifeGuideIssueUrl(
  payload: LifeGuideSubmissionPayload,
): string {
  const baseUrl = `https://github.com/${SITE_CONFIG.githubRepo}/issues/new`
  const params = new URLSearchParams()
  const isUpdate = payload.mode === 'update'

  params.set('template', 'life-guide.yml')
  params.set(
    'title',
    isUpdate
      ? `[办事指南补充/纠错] ${payload.title.trim()}`
      : `[办事指南投稿] ${payload.title.trim()}`,
  )
  params.set(
    'action_type',
    isUpdate ? '补充或纠错已有页面' : '新写一条办事指南',
  )
  params.set('guide_topic', payload.title.trim())
  if (payload.verifiedMonth) params.set('verified_month', payload.verifiedMonth)
  if (payload.logistics.trim()) {
    params.set('logistics', payload.logistics.trim())
  }
  params.set('details', payload.details.trim())
  if (payload.nickname.trim()) {
    params.set('contributor_name', payload.nickname.trim())
  }

  return `${baseUrl}?${params.toString()}`
}

/**
 * 生成 GitHub 网页新建办事指南文件的直达链接（直接位于 docs/life/ 下）
 */
export function buildLifeNewFilePrUrl(fileName = ''): string {
  const cleanName = fileName.trim().replace(/[\\/:*?"<>|]/g, '')
  const query = cleanName ? `?filename=${encodeURIComponent(`${cleanName}.md`)}` : ''
  return `https://github.com/${SITE_CONFIG.githubRepo}/new/main/docs/life${query}`
}

/**
 * 生成直达 GitHub 网页在线「改一行就能投稿」的文件编辑链接
 */
export function buildRepoFileEditUrl(repoPath: string): string {
  const encodedPath = repoPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')
  return `https://github.com/${SITE_CONFIG.githubRepo}/edit/main/${encodedPath}`
}
