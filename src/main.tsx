import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Root from './Root.tsx'
import { DeferredRechargeSitePreview } from './components/deferred-recharge-site-preview'
import { applyAppearance, readAppearancePreference } from './lib/appearance'
const SessionPrecheckPreview = import.meta.env.DEV ? lazy(() => import('./components/session-precheck-preview')) : null

// Storefront HTML stays neutral until its catalog identifies the shop.
if (location.pathname === '/admin' || location.pathname.startsWith('/admin/') || ['/join', '/join/', '/partner'].includes(location.pathname)) {
  if (readAppearancePreference()) document.documentElement.classList.add('dark')
  document.title = location.pathname.startsWith('/admin') ? '管理工作台 · GPTibo' : '代理工作台 · GPTibo'
} else {
  applyAppearance(readAppearancePreference() ?? matchMedia('(prefers-color-scheme: dark)').matches, { persist: false, animate: false })
}

function mountStorefront() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {SessionPrecheckPreview && location.pathname === '/__preview/session-precheck' ? <Suspense fallback={null}><SessionPrecheckPreview /></Suspense> : window.parent !== window && window.frameElement?.getAttribute('data-guide-scene') === 'package' ? <DeferredRechargeSitePreview /> : <Root />}
    </StrictMode>,
  )
}

// Keep the server-rendered prices visible until React's own styles are ready.
// Using the original link nodes preserves cascade order and reuses each preload.
const styles = Array.from(document.querySelectorAll<HTMLLinkElement>('link[data-app-style]'))
if (!styles.length) mountStorefront()
else {
  const ready = styles.map(link => new Promise<void>(resolve => {
    link.onload = link.onerror = () => resolve()
    link.rel = 'stylesheet'
    if (link.sheet) resolve()
  }))
  void Promise.all(ready).then(mountStorefront)
}
