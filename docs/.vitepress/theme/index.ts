import { defineAsyncComponent } from 'vue'
import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import Layout from './Layout.vue'
import './style.css'

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app, router }) {
    app.component('BrowserData', defineAsyncComponent(() => import('./components/BrowserData.vue')))
    app.component('HomeLanding', defineAsyncComponent(() => import('./components/HomeLanding.vue')))
    app.component('CoursePlaza', defineAsyncComponent(() => import('./components/CoursePlaza.vue')))
    app.component('ReviewStudio', defineAsyncComponent(() => import('./components/ReviewStudio.vue')))
    app.component('ReviewLeaderboard', defineAsyncComponent(() => import('./components/ReviewLeaderboard.vue')))
    app.component('LifeGuidePlaza', defineAsyncComponent(() => import('./components/LifeGuidePlaza.vue')))
    app.component('LifeGuideStudio', defineAsyncComponent(() => import('./components/LifeGuideStudio.vue')))
    app.component('UserProfileView', defineAsyncComponent(() => import('./components/UserProfileView.vue')))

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
