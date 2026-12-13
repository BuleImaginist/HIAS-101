import courses from './courses.data'
import type { PublishedReview } from './schema'

declare const data: PublishedReview[]
export { data }

export default {
  watch: courses.watch,
  async load() {
    return (await courses.load()).flatMap(c => c.reviews.filter(r => r.author))
  },
}
