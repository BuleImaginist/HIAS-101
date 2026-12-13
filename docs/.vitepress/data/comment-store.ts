import { SITE_CONFIG } from './site-config'
import { FIELD_LIMITS, moderateFields } from './content-moderation'

export interface ReviewComment {
  id: string
  threadId: string
  nickname: string
  content: string
  createdAt: string
  isLocalOwn?: boolean
}

export interface ThreadState {
  comments: ReviewComment[]
  likes: number
  likedByMe: boolean
  reactions: Record<string, number>
  myReactions: string[]
  isCloud: boolean
}

const COMMENTS_STORAGE_KEY = 'hias-review-comments-v1'
const LIKES_STORAGE_KEY = 'hias-review-likes-v1'
const LIKED_FLAGS_KEY = 'hias-review-liked-flags-v1'
const REACTIONS_STORAGE_KEY = 'hias-review-reactions-v1'
const MY_REACTIONS_KEY = 'hias-review-my-reactions-v1'
const NICKNAME_KEY = 'hias-comment-nickname-v1'

export function isCloudCommentsEnabled(): boolean {
  return Boolean(SITE_CONFIG.comments.apiUrl.trim())
}

export function getSavedNickname(): string {
  if (typeof window === 'undefined') return '匿名同学'
  try {
    return localStorage.getItem(NICKNAME_KEY) || '匿名同学'
  } catch {
    return '匿名同学'
  }
}

export function saveNickname(name: string): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(NICKNAME_KEY, name.trim() || '匿名同学')
  } catch {
    // ignore
  }
}

function readLocalMap<T>(key: string): Record<string, T> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeLocalMap<T>(key: string, data: Record<string, T>): void {
  localStorage.setItem(key, JSON.stringify(data))
}

export function loadThreadReactions(threadId: string): {
  counts: Record<string, number>
  mine: string[]
} {
  const allCounts = readLocalMap<Record<string, number>>(REACTIONS_STORAGE_KEY)
  const allMine = readLocalMap<string[]>(MY_REACTIONS_KEY)
  return {
    counts: allCounts[threadId] || {},
    mine: allMine[threadId] || [],
  }
}

export async function toggleThreadReaction(
  threadId: string,
  emoji: string,
): Promise<{ counts: Record<string, number>; mine: string[] }> {
  const allCounts = readLocalMap<Record<string, number>>(REACTIONS_STORAGE_KEY)
  const allMine = readLocalMap<string[]>(MY_REACTIONS_KEY)
  const counts = { ...(allCounts[threadId] || {}) }
  const mine = [...(allMine[threadId] || [])]

  const idx = mine.indexOf(emoji)
  const delta = idx >= 0 ? -1 : 1
  if (idx >= 0) {
    mine.splice(idx, 1)
    counts[emoji] = Math.max(0, (counts[emoji] || 1) - 1)
    if (counts[emoji] === 0) delete counts[emoji]
  } else {
    mine.push(emoji)
    counts[emoji] = (counts[emoji] || 0) + 1
  }

  allMine[threadId] = mine
  writeLocalMap(MY_REACTIONS_KEY, allMine)

  const apiUrl = SITE_CONFIG.comments.apiUrl.trim().replace(/\/+$/, '')
  if (apiUrl) {
    try {
      const res = await fetch(`${apiUrl}/reactions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ threadId, emoji, delta }),
      })
      if (res.ok) {
        const data = await res.json()
        if (data?.reactions && typeof data.reactions === 'object') {
          return { counts: data.reactions, mine }
        }
      }
    } catch {
      // fallback to local counts below
    }
  }

  allCounts[threadId] = counts
  writeLocalMap(REACTIONS_STORAGE_KEY, allCounts)
  return { counts, mine }
}

export async function loadThreadState(threadId: string): Promise<ThreadState> {
  const likedFlags = readLocalMap<boolean>(LIKED_FLAGS_KEY)
  const likedByMe = Boolean(likedFlags[threadId])
  const localReactions = loadThreadReactions(threadId)
  const apiUrl = SITE_CONFIG.comments.apiUrl.trim().replace(/\/+$/, '')

  if (apiUrl) {
    try {
      const res = await fetch(
        `${apiUrl}/comments?threadId=${encodeURIComponent(threadId)}`,
        { headers: { Accept: 'application/json' } },
      )
      if (res.ok) {
        const data = await res.json()
        return {
          comments: Array.isArray(data.comments) ? data.comments : [],
          likes: Number(data.likes || 0),
          likedByMe,
          reactions:
            data.reactions && typeof data.reactions === 'object'
              ? data.reactions
              : localReactions.counts,
          myReactions: localReactions.mine,
          isCloud: true,
        }
      }
    } catch {
      // fallback to local
    }
  }

  const allComments = readLocalMap<ReviewComment[]>(COMMENTS_STORAGE_KEY)
  const allLikes = readLocalMap<number>(LIKES_STORAGE_KEY)

  return {
    comments: allComments[threadId] || [],
    likes: allLikes[threadId] || 0,
    likedByMe,
    reactions: localReactions.counts,
    myReactions: localReactions.mine,
    isCloud: false,
  }
}

export async function postThreadComment(
  threadId: string,
  nickname: string,
  content: string,
): Promise<{
  ok: boolean
  comment?: ReviewComment
  error?: string
  isCloud: boolean
}> {
  const cleanNick = nickname.trim().slice(0, FIELD_LIMITS.nickname) || '匿名同学'
  const cleanContent = content.trim()
  if (!cleanContent) {
    return {
      ok: false,
      error: '评论内容不能为空',
      isCloud: isCloudCommentsEnabled(),
    }
  }
  if (cleanContent.length > FIELD_LIMITS.comment) {
    return {
      ok: false,
      error: `单条评论请控制在 ${FIELD_LIMITS.comment} 字以内`,
      isCloud: isCloudCommentsEnabled(),
    }
  }

  const check = moderateFields([
    { label: '评论署名', value: cleanNick },
    { label: '评论内容', value: cleanContent },
  ])
  if (!check.ok) {
    return {
      ok: false,
      error: check.message || '内容未通过社区安全审核，请修改后重试',
      isCloud: isCloudCommentsEnabled(),
    }
  }

  saveNickname(cleanNick)
  const apiUrl = SITE_CONFIG.comments.apiUrl.trim().replace(/\/+$/, '')

  if (apiUrl) {
    try {
      const res = await fetch(`${apiUrl}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          threadId,
          nickname: cleanNick,
          content: cleanContent,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        return {
          ok: false,
          error: data.message || `发表失败（HTTP ${res.status}）`,
          isCloud: true,
        }
      }
      return { ok: true, comment: data.comment, isCloud: true }
    } catch {
      return { ok: false, error: '连接评论服务失败，请稍后重试', isCloud: true }
    }
  }

  const newComment: ReviewComment = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    threadId,
    nickname: cleanNick,
    content: cleanContent,
    createdAt: new Date().toISOString(),
    isLocalOwn: true,
  }

  const allComments = readLocalMap<ReviewComment[]>(COMMENTS_STORAGE_KEY)
  const existing = allComments[threadId] || []
  allComments[threadId] = [...existing, newComment]
  try {
    writeLocalMap(COMMENTS_STORAGE_KEY, allComments)
  } catch {
    return { ok: false, error: '本机保存失败，请复制内容备份，或检查浏览器存储权限。', isCloud: false }
  }

  return { ok: true, comment: newComment, isCloud: false }
}

export function deleteLocalComment(
  threadId: string,
  commentId: string,
): ReviewComment[] {
  const allComments = readLocalMap<ReviewComment[]>(COMMENTS_STORAGE_KEY)
  const next = (allComments[threadId] || []).filter((c) => c.id !== commentId)
  allComments[threadId] = next
  writeLocalMap(COMMENTS_STORAGE_KEY, allComments)
  return next
}

export async function toggleThreadLike(
  threadId: string,
  currentlyLiked: boolean,
): Promise<{ likes: number; likedByMe: boolean }> {
  const nextLiked = !currentlyLiked
  const delta = nextLiked ? 1 : -1

  const likedFlags = readLocalMap<boolean>(LIKED_FLAGS_KEY)
  likedFlags[threadId] = nextLiked
  writeLocalMap(LIKED_FLAGS_KEY, likedFlags)

  const apiUrl = SITE_CONFIG.comments.apiUrl.trim().replace(/\/+$/, '')
  if (apiUrl) {
    try {
      const res = await fetch(`${apiUrl}/likes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ threadId, delta }),
      })
      if (res.ok) {
        const data = await res.json()
        return { likes: Number(data.likes || 0), likedByMe: nextLiked }
      }
    } catch {
      // fallback below
    }
  }

  const allLikes = readLocalMap<number>(LIKES_STORAGE_KEY)
  const nextLikes = Math.max(0, (allLikes[threadId] || 0) + delta)
  allLikes[threadId] = nextLikes
  writeLocalMap(LIKES_STORAGE_KEY, allLikes)
  return { likes: nextLikes, likedByMe: nextLiked }
}
