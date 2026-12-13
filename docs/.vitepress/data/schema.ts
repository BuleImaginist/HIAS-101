export interface CourseScores {
  /** 综合推荐度 (1-5) */
  overall: number
  /** 给分友好度 (1-5) */
  grading: number
  /** 轻松程度 (1-5，分值越高表示负担越轻) */
  workload: number
  /** 课程收获感 (1-5) */
  gain: number
}

export interface CourseScheduleSession {
  weeks: string
  slot: string
  room: string
}

export interface CourseClassSchedule {
  className: string
  code: string
  capacity: number
  enrolled: number
  sessions: CourseScheduleSession[]
}

export interface PublishedReview {
  /** 基于内容指纹生成的稳定评价 ID（不再依赖评价顺序下标） */
  id: string
  courseTitle: string
  courseUrl: string
  college: string
  collegeShort: string
  reviewIndex: number
  heading: string
  term: string
  teacher: string
  /** 自愿署名（匿名或未勾选上榜时为空） */
  author: string
  scores: CourseScores | null
  tags: string[]
  attendance: string
  grading: string
  takeaways: string
  recommendedFor: string
  createdAt?: string
  /** 标记是否为仅保存在本机的草稿预览（尚未提交至 GitHub / 问卷） */
  isLocalPreview?: boolean
}

export interface CourseItem {
  courseId: string
  offeringId: string
  originalUrl?: string
  url: string
  title: string
  college: string
  collegeShort: string
  courseType: string
  /** 培养层次（硕士课程 / 硕博通用课程） */
  level: string
  credits: string
  creditNum: number
  hoursNum: number
  teachMode: string
  examMode: string
  term: string
  /** 课表限选总人数（0 表示课表未设上限） */
  capacity: number
  /** 课表已选总人数 */
  enrolled: number
  /** 原始授课教师名单是否含团队后缀「等」 */
  hasTeamTeachers: boolean
  teachers: string[]
  /** 授课首席/主讲教师所属中科院培养单位/研究所 */
  institutes: string[]
  /** 按班次分组的上课周次、星期节次与教室信息 */
  schedules: CourseClassSchedule[]
  scores: CourseScores | null
  tags: string[]
  summary: string
  reviewCount: number
  /** 已收录评价中带有四维打分的实际条数（用于合并计算准确权重） */
  scoredReviewCount: number
  latestReviewDate: string
  reviewAuthors: string[]
  /** 目录仅携带定位笔记和统计贡献所需字段。 */
  reviews: Pick<PublishedReview, 'id' | 'author' | 'term'>[]
  folderOrder: string
  updatedAt: string
}

export interface LifeGuideItem {
  url: string
  /** 相对于 docs/ 的仓库路径，用于一键生成 GitHub「改一行补充／纠错」直达链接 */
  repoPath: string
  title: string
  /** 办事地点、时间、材料摘要 */
  logistics: string
  lastVerified: string
  reviewNote: string
  summary: string
  contributors: string[]
  folderOrder: string
}

export interface CollegeMeta {
  name: string
  shortName: string
  folder: string
  color: string
  description: string
}

export interface TagSubGroup {
  label: string
  tags: string[]
}

export interface TagCategory {
  id: string
  name: string
  shortName: string
  subGroups: TagSubGroup[]
}

export interface EmojiCategory {
  id: string
  label: string
  emojis: string[]
}

export interface ReviewSubmissionPayload {
  mode: 'append' | 'new'
  courseTitle: string
  college: string
  courseType: string
  credits: string
  teacher: string
  term: string
  scores: CourseScores | null
  tags: string[]
  attendanceAndWorkload: string
  examAndGrading: string
  takeawaysAndTips: string
  recommendedFor: string
  nickname: string
  includeInLeaderboard: boolean
  honeypot?: string
}

export interface LifeGuideSubmissionPayload {
  mode: 'new' | 'update'
  title: string
  /** 办事地点、时间、材料 */
  logistics: string
  /** 详细说明 */
  details: string
  nickname: string
  verifiedMonth?: string
  targetRepoPath?: string
}

export interface SubmitResult {
  ok: boolean
  message: string
  issueUrl?: string
}
