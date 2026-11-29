import type {
  CollegeMeta,
  EmojiCategory,
  GradeBandKey,
  TagCategory,
} from './schema'

/**
 * 全站集中配置（HIAS 生存手册）
 */
export const SITE_CONFIG = {
  siteName: 'HIAS 生存手册',
  stageName: 'HIAS 课程大舞台',
  tagline: '国科大杭州高等研究院（非官方）学生课程经验与校园办事共建手册',
  githubRepo: 'BuleImaginist/HIAS-101',

  submission: {
    /** 无 GitHub 账号投稿接收邮箱 */
    email: 'blueartistf@gmail.com',
    webhookUrl: '',
    /** 腾讯文档收集表通用链接（若分别建表，可填写下方 courseSurveyUrl / lifeSurveyUrl） */
    surveyUrl: '',
    courseSurveyUrl: 'https://docs.qq.com/form/page/DUGpJV2FLSVJHeERQ',
    lifeSurveyUrl: 'https://docs.qq.com/form/page/DUER0S2ZYem1IUU94',
  },

  comments: {
    apiUrl: '',
    provider: 'none' as 'none' | 'waline',
    walineServerUrl: '',
  },

  /**
   * 杭高院 10 个开课单位
   */
  colleges: [
    {
      name: '公共课与选修课',
      shortName: '公共课',
      folder: '00-公共课与选修课',
      color: '#2563eb',
      description: '思政、英语、体育、人文艺术与全院公选课',
    },
    {
      name: '智能科学与技术学院',
      shortName: '智能学院',
      folder: '01-智能科学与技术学院',
      color: '#6366f1',
      description: '人工智能、机器学习、计算机与智能系统相关课程',
    },
    {
      name: '生命与健康科学学院',
      shortName: '生命学院',
      folder: '02-生命与健康科学学院',
      color: '#10b981',
      description: '生物学、神经科学、生物信息与生命健康相关课程',
    },
    {
      name: '基础物理与数学科学学院',
      shortName: '数理学院',
      folder: '03-基础物理与数学科学学院',
      color: '#0ea5e9',
      description: '数学基础、理论物理、统计与计算科学相关课程',
    },
    {
      name: '物理与光电工程学院',
      shortName: '物光学院',
      folder: '04-物理与光电工程学院',
      color: '#8b5cf6',
      description: '光学工程、激光、空间探测与光电技术相关课程',
    },
    {
      name: '化学与材料科学学院',
      shortName: '化材学院',
      folder: '05-化学与材料科学学院',
      color: '#f59e0b',
      description: '有机/无机化学、高分子、先进材料与表征相关课程',
    },
    {
      name: '药物科学与技术学院',
      shortName: '药学院',
      folder: '06-药物科学与技术学院',
      color: '#ec4899',
      description: '药物化学、药理学、制剂与创新药物研发相关课程',
    },
    {
      name: '环境学院',
      shortName: '环境学院',
      folder: '07-环境学院',
      color: '#14b8a6',
      description: '环境科学、生态工程、污染控制与可持续发展相关课程',
    },
    {
      name: '分子医学院',
      shortName: '分子医学院',
      folder: '08-分子医学院',
      color: '#f43f5e',
      description: '分子诊断、化学生物学、转化医学与精准医疗相关课程',
    },
    {
      name: '科创中心',
      shortName: '科创中心',
      folder: '09-科创中心',
      color: '#f97316',
      description: '创业管理、科技成果转化、品牌营销与创新思维公共选修课',
    },
  ] satisfies CollegeMeta[],

  termPresets: ['2026 秋', '2027 春', '2027 秋', '2028 春', '2028 秋'],

  /**
   * 匿名成绩区间选项（帮助同学理性参考给分分布，避免少量极端评价误导）
   */
  gradeBands: [
    { key: '95+' as GradeBandKey, label: '95+' },
    { key: '90-94' as GradeBandKey, label: '90–94' },
    { key: '85-89' as GradeBandKey, label: '85–89' },
    { key: '80-84' as GradeBandKey, label: '80–84' },
    { key: '75-79' as GradeBandKey, label: '75–79' },
    { key: '<75' as GradeBandKey, label: '75 以下' },
    { key: 'PF' as GradeBandKey, label: '通过制 (P/F)' },
  ],

  /**
   * 预置校园评课 Emoji 表情套件（含站内自定义高清表情，评论与评课台通用）
   */
  emojiCategories: [
    {
      id: 'mood',
      label: '推荐与情绪',
      emojis: ['[鳄鱼]', '👍', '🔥', '💯', '🎉', '😍', '🤩', '🙌', '✨', '🥳'],
    },
    {
      id: 'study',
      label: '学习与科研',
      emojis: ['📚', '💻', '🧪', '📝', '🧠', '💡', '🎓', '📊', '🔬', '⚡'],
    },
    {
      id: 'vibe',
      label: '肝度与日常',
      emojis: ['☕', '🌙', '💪', '😎', '🫠', '🤯', '😮‍💨', '🏃', '🐱', '🍀'],
    },
    {
      id: 'tips',
      label: '提醒与互动',
      emojis: ['⚠️', '😅', '😭', '🙏', '🤔', '👀', '📌', '🤝', '🫡', '👏'],
    },
  ] satisfies EmojiCategory[],

  /** 每条评价下方快捷 1 键表情表态 */
  quickReactions: ['[鳄鱼]', '👍', '🔥', '☕', '🤯', '🙏'],

  /**
   * 8 大维度全面课程评价标签（兼顾专业维度与幽默表达）
   */
  tagCategories: [
    {
      id: 'quality',
      name: '1. 课程质量与学习收获',
      shortName: '质量收获',
      subGroups: [
        {
          label: '教学价值',
          tags: [
            '干货拉满',
            '理论扎实',
            '实践性强',
            '科研助力大',
            '拓宽学术视野',
            '前沿知识丰富',
            '内容较基础',
            '内容较陈旧',
            '知识密度偏低',
          ],
        },
        {
          label: '知识体系',
          tags: [
            '体系完整',
            '逻辑清晰',
            '深入浅出',
            '知识点略散',
            '重理论',
            '重实践',
            '数学推导党',
            '工程硬核派',
          ],
        },
      ],
    },
    {
      id: 'style',
      name: '2. 教学风格与支持',
      shortName: '教学风格',
      subGroups: [
        {
          label: '授课体验',
          tags: [
            '讲解清晰',
            '生动有趣',
            '循序渐进',
            '启发式教学',
            '课堂互动多',
            '念经式读PPT',
            '节奏像坐火箭',
            '节奏舒缓偏慢',
            '课后全靠自学',
          ],
        },
        {
          label: '教学支持',
          tags: [
            '答疑超积极',
            '反馈及时',
            '助教超负责',
            '教学资料丰富',
            '附参考文献',
            '有课程录像',
            '课后支持较少',
          ],
        },
      ],
    },
    {
      id: 'difficulty',
      name: '3. 课程难度与基础要求',
      shortName: '难度基础',
      subGroups: [
        {
          label: '学习难度',
          tags: [
            '零基础友好',
            '入门丝滑',
            '难度适中',
            '烧脑警告',
            '学习曲线陡峭',
            '容易跟上',
            '后期难度起飞',
          ],
        },
        {
          label: '前置知识',
          tags: [
            '无明显前置',
            '数学基础要求高',
            '编程功底要求高',
            '专业背景要求高',
            '英语能力要求高',
            '论文阅读要求高',
            '跨专业友好',
          ],
        },
      ],
    },
    {
      id: 'workload',
      name: '4. 时间投入与课程负担',
      shortName: '时间负担',
      subGroups: [
        {
          label: '总体负担',
          tags: [
            '摸鱼友好',
            '负担适中',
            '爆肝预警',
            '时间投入大',
            '投入产出比高',
            '需持续投入',
            '期末DDL扎堆',
          ],
        },
        {
          label: '作业特点',
          tags: [
            '作业很少',
            '周周有作业',
            '编程作业多',
            '数学推导多',
            '论文阅读多',
            '实验任务多',
            '报告较多',
            '作业耗时长',
            '小组协作多',
          ],
        },
      ],
    },
    {
      id: 'assessment',
      name: '5. 考核方式',
      shortName: '考核方式',
      subGroups: [
        {
          label: '考核形式',
          tags: [
            '开卷拼手速',
            '闭卷硬刚',
            '半开卷考试',
            '线上考试',
            '突击小测',
            '有期中考试',
            '期末论文',
            '课程报告',
            '编程实验',
            '课程大作业',
            '小组项目',
            '课堂Pre',
            '文献汇报',
            '无期末考试',
          ],
        },
        {
          label: '考核特点',
          tags: [
            '考核要求明确',
            '平时分占比高',
            '期末分占比高',
            '考核灵活',
            '重过程表现',
            '重实际能力',
            '考试范围明确',
            '考试综合性强',
            '考核压力大',
          ],
        },
      ],
    },
    {
      id: 'grading',
      name: '6. 给分与成绩体验',
      shortName: '给分体验',
      subGroups: [
        {
          label: '给分体感',
          tags: [
            '给分奶妈',
            '给分适中',
            '给分偏严',
            '评分标准透明',
            '成绩符合预期',
            '成绩低于预期',
            '惊喜高于预期',
            '成绩区分度高',
            '过程评分为主',
            '个人贡献难体现',
          ],
        },
      ],
    },
    {
      id: 'attendance',
      name: '7. 考勤与课堂管理',
      shortName: '考勤管理',
      subGroups: [
        {
          label: '考勤方式',
          tags: [
            '严格考勤',
            '玄学抽点',
            '每节课签到',
            '电子签到',
            '课堂参与计分',
            '请假流程明确',
            '考勤佛系宽松',
            '来去自由',
            '课堂纪律严格',
          ],
        },
      ],
    },
    {
      id: 'resources',
      name: '8. 课程资源',
      shortName: '课程资源',
      subGroups: [
        {
          label: '资料配套',
          tags: [
            'PPT完整',
            '教材配套',
            '提供课程讲义',
            '提供参考代码',
            '提供实验环境',
            '提供课后习题',
            '提供复习资料',
            '提供课程录像',
            '参考文献丰富',
            '资料获取方便',
            '需自行找资料',
          ],
        },
      ],
    },
  ] satisfies TagCategory[],

  /** HIAS课程大舞台首屏高频快捷筛选标签 */
  featuredTags: [
    '给分奶妈',
    '来去自由',
    '摸鱼友好',
    '干货拉满',
    '零基础友好',
    '跨专业友好',
    '开卷拼手速',
    '闭卷硬刚',
    '期末论文',
    '课程报告',
    '实验任务多',
    '文献汇报',
    '爆肝预警',
    '烧脑警告',
  ],

  /** 柔和玫瑰色提醒标签 */
  cautionTags: [
    '爆肝预警',
    '烧脑警告',
    '闭卷硬刚',
    '期末DDL扎堆',
    '念经式读PPT',
    '节奏像坐火箭',
    '课后全靠自学',
    '给分偏严',
    '成绩低于预期',
    '考核压力大',
    '学习曲线陡峭',
    '内容较陈旧',
    '知识密度偏低',
    '作业耗时长',
  ],

  /** 柔和翠绿色好评亮点标签 */
  positiveTags: [
    '给分奶妈',
    '来去自由',
    '摸鱼友好',
    '干货拉满',
    '零基础友好',
    '入门丝滑',
    '跨专业友好',
    '无期末考试',
    '投入产出比高',
    '讲解清晰',
    '生动有趣',
    '答疑超积极',
    '助教超负责',
    '惊喜高于预期',
    '有课程录像',
  ],
} as const

export function getCollegeShortName(collegeName: string): string {
  const matched = SITE_CONFIG.colleges.find(
    (c) =>
      c.name === collegeName ||
      c.shortName === collegeName ||
      collegeName.includes(c.shortName),
  )
  return matched ? matched.shortName : collegeName
}

export function getCollegeFolder(collegeName: string): string {
  const matched = SITE_CONFIG.colleges.find(
    (c) => c.name === collegeName || c.shortName === collegeName,
  )
  return matched ? matched.folder : '00-公共课与选修课'
}
