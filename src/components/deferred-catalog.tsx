import { lazy, Suspense, type ComponentProps } from 'react'
import { useStorefrontI18n } from '@/lib/storefront-i18n'
import { Button } from './ui/button'

// Keep search and the alternate catalog outside the Chinese storefront's first load.
// A failed download must leave the storefront and its order controls usable.
function CatalogUnavailable() {
  const { t } = useStorefrontI18n()
  return <div role="alert" className="storage-warning">
    {t('内容暂时无法加载。')}
    <Button variant="outline" onClick={() => location.reload()}>{t('重新加载页面')}</Button>
  </div>
}

const Catalog = lazy(() => import('./product-catalog')
  .then(module => ({ default: module.ProductCatalog }))
  .catch(() => ({ default: CatalogUnavailable })))
const Guidance = lazy(() => import('./home-guidance')
  .then(module => ({ default: module.HomeGuidance }))
  .catch(() => ({ default: CatalogUnavailable })))

export function ProductCatalog(props: ComponentProps<typeof Catalog>) {
  const { t } = useStorefrontI18n()
  return <Suspense fallback={<p role="status">{t('正在加载商品')}</p>}>
    <Catalog {...props} />
  </Suspense>
}

export function HomeGuidance(props: ComponentProps<typeof Guidance>) {
  return <Suspense fallback={null}><Guidance {...props} /></Suspense>
}
