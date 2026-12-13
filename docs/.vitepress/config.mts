import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type DefaultTheme } from 'vitepress'
import { CUSTOM_EMOJIS } from './data/custom-emojis'
import { SITE_CONFIG } from './data/site-config'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const COURSES_ROOT = path.resolve(__dirname, '../courses')
const LIFE_ROOT = path.resolve(__dirname, '../life')
const PUBLIC_ROOT = path.resolve(__dirname, '../public')
const githubRepoUrl = `https://github.com/${SITE_CONFIG.githubRepo}`

const zhCollator = new Intl.Collator('zh-CN', {
  numeric: true,
  sensitivity: 'base',
})

/**
 * 去掉目录名开头的数字编号前缀（如 "00-"、"01-"、"02_"）作为侧边栏分组标题
 */
function formatGroupTitle(dirName: string): string {
  const stripped = dirName.replace(/^\d+[-_.\s]+/, '').trim()
  return stripped || dirName
}

/**
 * 提取 Markdown 文件的首个一级标题（# Title），用于 README.md 等说明页的友好展示名
 */
function extractMarkdownH1(filePath: string): string | null {
  try {
    const content = fs.readFileSync(filePath, 'utf-8')
    const match = content.match(/^#\s+(.+)$/m)
    return match ? match[1].trim() : null
  } catch {
    return null
  }
}

/**
 * 判断文件是否为目录说明页（README.md / index.md）
 */
function isDirectoryNote(fileName: string): boolean {
  const lower = fileName.toLowerCase()
  return lower === 'readme.md' || lower === 'index.md'
}

/**
 * 递归扫描某个课程分组目录，生成该分组下的侧边栏条目
 */
function scanCourseEntries(
  dirPath: string,
  urlPrefix: string,
): DefaultTheme.SidebarItem[] {
  if (!fs.existsSync(dirPath)) {
    return []
  }

  const entries = fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.') && !entry.name.startsWith('_'))

  const mdFiles = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
    .sort((a, b) => {
      const aIsNote = isDirectoryNote(a.name)
      const bIsNote = isDirectoryNote(b.name)
      if (aIsNote !== bIsNote) {
        return aIsNote ? -1 : 1
      }
      return zhCollator.compare(a.name, b.name)
    })

  const subDirs = entries
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => zhCollator.compare(a.name, b.name))

  const items: DefaultTheme.SidebarItem[] = []

  for (const file of mdFiles) {
    const baseName = file.name.replace(/\.md$/i, '')
    const lowerName = file.name.toLowerCase()
    const fullPath = path.join(dirPath, file.name)

    const link =
      lowerName === 'index.md'
        ? `${urlPrefix}/`
        : `${urlPrefix}/${baseName}`

    let text = baseName
    if (isDirectoryNote(file.name)) {
      text = extractMarkdownH1(fullPath) || '学院说明'
    }

    items.push({ text, link })
  }

  for (const subDir of subDirs) {
    const subItems = scanCourseEntries(
      path.join(dirPath, subDir.name),
      `${urlPrefix}/${subDir.name}`,
    )
    if (subItems.length > 0) {
      items.push({
        text: formatGroupTitle(subDir.name),
        collapsed: false,
        items: subItems,
      })
    }
  }

  return items
}

/**
 * 自动扫描 docs/courses/ 目录生成 VitePress 侧边栏配置
 * - 仅依赖 Node 原生 fs / path，不引入第三方侧边栏插件
 * - 按子目录名前缀排序，并自动去除开头的数字编号（如 00-、01-）作为分组标题
 */
function generateCoursesSidebar(): DefaultTheme.SidebarItem[] {
  if (!fs.existsSync(COURSES_ROOT)) {
    return []
  }

  const categoryDirs = fs
    .readdirSync(COURSES_ROOT, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        !entry.name.startsWith('.') &&
        !entry.name.startsWith('_'),
    )
    .sort((a, b) => zhCollator.compare(a.name, b.name))

  const sidebar: DefaultTheme.SidebarItem[] = []

  for (const dir of categoryDirs) {
    const items = scanCourseEntries(
      path.join(COURSES_ROOT, dir.name),
      `/courses/${dir.name}`,
    )
    if (items.length > 0) {
      sidebar.push({
        text: formatGroupTitle(dir.name),
        collapsed: false,
        items,
      })
    }
  }

  return sidebar
}

const coursesSidebar = generateCoursesSidebar()

function generateLifeSidebar(): DefaultTheme.SidebarItem[] {
  if (!fs.existsSync(LIFE_ROOT)) return []

  const sidebar: DefaultTheme.SidebarItem[] = [
    {
      text: '办事指南',
      items: [
        { text: '全部办事指南', link: '/life/' },
        { text: '自由投稿办事指南', link: '/life-submit' },
      ],
    },
  ]

  const entries = fs
    .readdirSync(LIFE_ROOT, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.') && !entry.name.startsWith('_'))

  // 直接放在 docs/life/ 根目录下的投稿页面
  const directMdFiles = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.toLowerCase().endsWith('.md') &&
        !isDirectoryNote(entry.name),
    )
    .sort((a, b) => zhCollator.compare(a.name, b.name))

  if (directMdFiles.length > 0) {
    sidebar.push({
      text: '已收录指南',
      collapsed: false,
      items: directMdFiles.map((file) => {
        const baseName = file.name.replace(/\.md$/i, '')
        return { text: baseName, link: `/life/${baseName}` }
      }),
    })
  }

  const categoryDirs = entries
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => zhCollator.compare(a.name, b.name))

  for (const dir of categoryDirs) {
    const items = scanCourseEntries(
      path.join(LIFE_ROOT, dir.name),
      `/life/${dir.name}`,
    )
    if (items.length > 0) {
      sidebar.push({
        text: formatGroupTitle(dir.name),
        collapsed: false,
        items,
      })
    }
  }

  return sidebar
}

const lifeSidebar = generateLifeSidebar()
const guideSidebar: DefaultTheme.SidebarItem[] = [
  {
    text: '介绍说明',
    items: [
      { text: '社区公约', link: '/rules' },
      { text: '投稿指南', link: '/guide/contribute' },
      { text: '课程评价模板', link: '/guide/template' },
      { text: '办事指南模板', link: '/guide/life-template' },
    ],
  },
]
const escapedEmojiCodes = CUSTOM_EMOJIS.map((item) =>
  item.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
)
const customEmojiRegex =
  escapedEmojiCodes.length > 0
    ? new RegExp(`(${escapedEmojiCodes.join('|')})`, 'g')
    : null
const customEmojiLookup = new Map(CUSTOM_EMOJIS.map((item) => [item.code, item]))

function resolveMarkdownEmojiSrc(src: string): string {
  const cleanRel = src.replace(/^\/+/, '')
  const filePath = path.join(PUBLIC_ROOT, cleanRel)
  try {
    if (fs.existsSync(filePath) && cleanRel.toLowerCase().endsWith('.svg')) {
      const svgBase64 = fs.readFileSync(filePath).toString('base64')
      return `data:image/svg+xml;base64,${svgBase64}`
    }
  } catch {
    // 读取失败时回退为原始静态资源路径
  }
  return src
}

const customEmojiSrcLookup = new Map(
  CUSTOM_EMOJIS.map((item) => [item.code, resolveMarkdownEmojiSrc(item.src)]),
)

export default defineConfig({
  transformPageData(page) {
    if (!/^courses\/[^/]+\/[^/]+\.md$/.test(page.relativePath)) return
    const { title, term, college, credits, courseType } = page.frontmatter
    const summary = [title || page.title, term, college, courseType, credits].filter(Boolean).join(' · ')
    page.description = summary + '。查看上课时段、教室与同学评价，模拟选课。'
    page.frontmatter.head = [
      ...(page.frontmatter.head || []),
      ['meta', { property: 'og:title', content: (title || page.title) + ' | HIAS 生存手册' }],
      ['meta', { property: 'og:description', content: page.description }],
    ]
  },
  lang: 'zh-CN',
  title: 'HIAS 生存手册',
  description: '国科大杭州高等研究院（非官方）学生选课经验参考与校园办事共建手册',

  /**
   * GitHub Pages 路径适配：
   * 默认对应仓库路径 https://buleimaginist.github.io/HIAS-101/
   * 注意：若未来更换仓库名或绑定自定义域名，需同步修改此项以防静态资源 404。
   */
  base: '/HIAS-101/',

  lastUpdated: true,

  markdown: {
    config(md) {
      const defaultText =
        md.renderer.rules.text ||
        ((tokens, idx) => md.utils.escapeHtml(tokens[idx].content))
      md.renderer.rules.text = (tokens, idx, options, env, self) => {
        const raw = tokens[idx].content
        if (!customEmojiRegex || !customEmojiRegex.test(raw)) {
          return defaultText(tokens, idx, options, env, self)
        }
        customEmojiRegex.lastIndex = 0
        return raw
          .split(customEmojiRegex)
          .map((part) => {
            const matched = customEmojiLookup.get(part)
            if (matched) {
              // 将 SVG 内联为 data URI，彻底避免开发/构建环境下因 base 路径差异导致的 404 裂图
              const resolvedSrc = customEmojiSrcLookup.get(part) || matched.src
              return `<img src="${resolvedSrc}" alt="${md.utils.escapeHtml(matched.label)}" title="${md.utils.escapeHtml(matched.label)}" width="22" height="22" class="hias-md-emoji" />`
            }
            return md.utils.escapeHtml(part)
          })
          .join('')
      }
    },
  },

  themeConfig: {
    siteTitle: 'HIAS 生存手册',

    nav: [
      {
        text: '选课经验',
        activeMatch: '^/(courses|leaderboard|review|user)',
        items: [
          { text: '课程大舞台', link: '/courses/' },
          { text: '课程目录', link: '/courses/' },
          { text: '排行榜', link: '/leaderboard' },
        ],
      },
      { text: '办事指南', link: '/life/', activeMatch: '^/(life|life-submit)' },
      {
        text: '说明',
        activeMatch: '^/(rules|guide)',
        items: [
          { text: '社区公约', link: '/rules' },
          { text: '投稿指南', link: '/guide/contribute' },
        ],
      },
    ],

    sidebar: {
      '/courses/': coursesSidebar,
      '/life/': lifeSidebar,
      '/rules': guideSidebar,
      '/guide/': guideSidebar,
    },

    // 内置本地全文搜索（已去除教师姓名/首字母索引，同时兼容中英文全半角括号与竖线）
    search: {
      provider: 'local',
      options: {
        _render(src, env, md) {
          const html = md.render(src, env)
          const fm = env.frontmatter || {}
          if (fm.search === false) return ''
          if (!env.relativePath.startsWith('courses/') || /\/(?:index|readme)\.md$/i.test(env.relativePath) || fm.isCourse === false) return html

          // 课程页仅索引目录字段。摘要、教师字段和自由评价仍可在正文阅读。
          const title = String(fm.title || env.relativePath.split('/').pop()?.replace(/\.md$/, '') || '')
          const fields = [fm.college, fm.courseType, fm.level, fm.term, fm.credits, fm.teachMode, fm.examMode, ...(Array.isArray(fm.institutes) ? fm.institutes : [])]
          return md.render('# ' + title + '\n\n' + fields.filter(Boolean).join(' '), env)
        },
        translations: {
          button: {
            buttonText: '搜索课程或关键词',
            buttonAriaLabel: '搜索课程或关键词',
          },
          modal: {
            displayDetails: '显示详细列表',
            resetButtonTitle: '清除查询条件',
            backButtonTitle: '关闭搜索',
            noResultsText: '未找到相关课程或评价',
            footer: {
              selectText: '选择',
              selectKeyAriaLabel: '回车选择',
              navigateText: '切换',
              navigateUpKeyAriaLabel: '向上移动',
              navigateDownKeyAriaLabel: '向下移动',
              closeText: '关闭',
              closeKeyAriaLabel: '按 Esc 关闭',
            },
          },
        },
      },
    },

    outline: {
      level: [2, 3],
      label: '本页目录',
    },

    docFooter: {
      prev: '上一篇',
      next: '下一篇',
    },

    lastUpdated: {
      text: '最后更新于',
      formatOptions: {
        dateStyle: 'short',
        timeStyle: 'short',
      },
    },

    editLink: {
      pattern: `${githubRepoUrl}/edit/main/docs/:path`,
      text: '在 GitHub 上直接编辑此页（选填）',
    },

    socialLinks: [
      {
        icon: 'github',
        link: githubRepoUrl,
      },
    ],

    footer: {
      message: '国科大杭州高等研究院（非官方）学生开源经验分享页面 · 内容仅供参考',
      copyright: 'Copyright © 2026-present HIAS-101 Contributors',
    },

    darkModeSwitchLabel: '外观主题',
    lightModeSwitchTitle: '切换到浅色模式',
    darkModeSwitchTitle: '切换到深色模式',
    sidebarMenuLabel: '课程目录',
    returnToTopLabel: '返回顶部',
    langMenuLabel: '多语言',
  },
})
