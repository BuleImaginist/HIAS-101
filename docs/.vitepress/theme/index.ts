import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import Layout from './Layout.vue'
import HomeLanding from './components/HomeLanding.vue'
import CoursePlaza from './components/CoursePlaza.vue'
import ReviewStudio from './components/ReviewStudio.vue'
import ReviewLeaderboard from './components/ReviewLeaderboard.vue'
import LifeGuidePlaza from './components/LifeGuidePlaza.vue'
import LifeGuideStudio from './components/LifeGuideStudio.vue'
import UserProfileView from './components/UserProfileView.vue'
import './style.css'

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app, router }) {
    app.component('HomeLanding', HomeLanding)
    app.component('CoursePlaza', CoursePlaza)
    app.component('ReviewStudio', ReviewStudio)
    app.component('ReviewLeaderboard', ReviewLeaderboard)
    app.component('LifeGuidePlaza', LifeGuidePlaza)
    app.component('LifeGuideStudio', LifeGuideStudio)
    app.component('UserProfileView', UserProfileView)

    if (typeof window !== 'undefined') {
      const prevAfterRouteChange = router.onAfterRouteChange
      router.onAfterRouteChange = (to: string) => {
        prevAfterRouteChange?.(to)
        window.dispatchEvent(
          new CustomEvent('hias-route-changed', { detail: { to } }),
        )
      }
    }
  },
} satisfies Theme
