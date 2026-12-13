import { onMounted, onBeforeUnmount } from 'vue'

// VitePress 1.6 renders a second tabbable button inside every collapsible heading.
// Keep the heading as the sole control, including after client-side navigation.
export function useSidebarAccessibility() {
  const selector = '.VPSidebarItem.collapsible > .item[role="button"]'
  let observer: MutationObserver | undefined
  function update() {
    document.querySelectorAll<HTMLElement>(selector).forEach(item => {
      const caret = item.querySelector<HTMLElement>(':scope > .caret')
      if (!caret) return
      caret.removeAttribute('tabindex')
      caret.removeAttribute('role')
      caret.setAttribute('aria-hidden', 'true')
      item.setAttribute('aria-expanded', String(!item.parentElement?.classList.contains('collapsed')))
    })
  }
  function onKey(event: KeyboardEvent) {
    if (event.key === ' ' && event.target instanceof HTMLElement && event.target.matches(selector)) {
      event.preventDefault()
      if (!event.repeat) event.target.click()
    }
  }
  onMounted(() => {
    update()
    observer = new MutationObserver(changes => {
      if (changes.some(c => c.type === 'childList'
        ? [...c.addedNodes].some(el => el instanceof Element && (el.matches('.VPSidebarItem, .VPSidebar') || el.querySelector(selector)))
        : c.target instanceof Element && c.target.matches('.VPSidebarItem'))) update()
    })
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
    document.addEventListener('keydown', onKey)
  })
  onBeforeUnmount(() => {
    observer?.disconnect()
    document.removeEventListener('keydown', onKey)
  })
}
