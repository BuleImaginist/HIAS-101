import { createContentLoader } from 'vitepress'
import type { LifeGuideItem } from './schema'

declare const data: LifeGuideItem[]
export { data }

function extractH1(src: string): string {
  const match = src.match(/^#\s+(.+)$/m)
  return match ? match[1].trim() : ''
}

export default createContentLoader('life/**/*.md', {
  includeSrc: true,
  transform(rawData): LifeGuideItem[] {
    const items: LifeGuideItem[] = []

    for (const page of rawData) {
      const normalizedUrl = decodeURIComponent(page.url)
      const segments = normalizedUrl.split('/').filter(Boolean)
      const fileSegment = segments[segments.length - 1] || ''
      const lowerFile = fileSegment.toLowerCase()

      if (
        lowerFile === 'readme' ||
        lowerFile === 'readme.html' ||
        lowerFile === 'index' ||
        lowerFile === 'index.html' ||
        normalizedUrl.endsWith('/') ||
        page.frontmatter?.isLifeGuide === false
      ) {
        continue
      }

      const cleanFileName = fileSegment.replace(/\.html$/i, '')
      // 兼容直接位于 docs/life/<主题>.md 以及子目录 docs/life/<目录>/<主题>.md
      const subFolders = segments.slice(1, -1)
      const folderSegment = subFolders[0] || ''
      const orderMatch = folderSegment.match(/^(\d+)/)
      const folderOrder = orderMatch ? orderMatch[1] : '99'
      const src = page.src || ''

      const repoPath =
        subFolders.length > 0
          ? `docs/life/${subFolders.join('/')}/${cleanFileName}.md`
          : `docs/life/${cleanFileName}.md`

      const rawContributors = page.frontmatter?.contributors
      const contributors = Array.isArray(rawContributors)
        ? rawContributors.map((c) => String(c).trim()).filter(Boolean)
        : []

      const fallbackLogistics = [
        String(page.frontmatter?.location || '').trim(),
        String(page.frontmatter?.bring || '').trim(),
        String(page.frontmatter?.trips || '').trim(),
      ]
        .filter(Boolean)
        .join('；')
      const logistics = String(page.frontmatter?.logistics || fallbackLogistics || '').trim()

      items.push({
        url: page.url,
        repoPath,
        title: String(page.frontmatter?.title || extractH1(src) || cleanFileName),
        logistics,
        reviewNote: String(page.frontmatter?.reviewNote || ''),
        lastVerified: String(page.frontmatter?.lastVerified || ''),
        summary: String(page.frontmatter?.summary || ''),
        contributors,
        folderOrder,
      })
    }

    return items.sort((a, b) => {
      if (a.folderOrder !== b.folderOrder) {
        return a.folderOrder.localeCompare(b.folderOrder, 'zh-CN', {
          numeric: true,
        })
      }
      return a.title.localeCompare(b.title, 'zh-CN')
    })
  },
})
