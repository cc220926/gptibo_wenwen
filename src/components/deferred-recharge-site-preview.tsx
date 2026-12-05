import { lazy, Suspense } from 'react'

function PreviewUnavailable() {
  return <p role="status">流程示意暂时无法加载，请返回商品页查看说明。</p>
}

const RechargeSitePreview = lazy(() => import('./recharge-site-preview')
  .then(module => ({ default: module.RechargeSitePreview }))
  .catch(() => ({ default: PreviewUnavailable })))

export function DeferredRechargeSitePreview() {
  return <Suspense fallback={null}><RechargeSitePreview /></Suspense>
}
