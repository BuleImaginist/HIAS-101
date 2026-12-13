import courses from './courses.data'
import type { CourseItem } from './schema'

declare const data: CourseItem[]
export { data }

export default {
  watch: courses.watch,
  async load(): Promise<CourseItem[]> {
    return (await courses.load()).map(course => ({
      ...course,
      reviews: course.reviews.map(({ id, author, term }) => ({ id, author, term })),
    }))
  },
}
