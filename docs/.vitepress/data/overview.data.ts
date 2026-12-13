import courses from './courses.data'
import guides from './life.data'

declare const data: { reviews: number; guides: number; authors: number }
export { data }

export default {
  watch: [courses.watch, guides.watch].flat(),
  async load() {
    const [catalog, articles] = await Promise.all([courses.load(), guides.load()])
    const authors = new Set([
      ...catalog.flatMap((course) => course.reviewAuthors),
      ...articles.flatMap((guide) => guide.contributors),
    ].map((author) => author.trim()).filter((author) => author && author !== '匿名' && author !== '匿名同学'))
    return {
      reviews: catalog.reduce((n, course) => n + course.reviewCount, 0),
      guides: articles.length,
      authors: authors.size,
    }
  },
}
