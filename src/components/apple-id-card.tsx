import { ArrowUpRight } from 'lucide-react'
import { useStorefrontI18n } from '@/lib/storefront-i18n'
import '@/styles/apple-id-card.css'

const purchaseUrl = 'https://aisvip1688.com/products/apple%20id'

export function AppleIdCard({ featured = false }: { featured?: boolean }) {
  const { locale } = useStorefrontI18n()
  const english = locale === 'en'
  const Heading = featured ? 'h2' : 'h3'

  return <a className={featured ? 'apple-id-card apple-id-card-featured' : 'apple-id-card'} href={purchaseUrl}>
    <div className="apple-id-copy">
      <Heading>{english ? 'Apple ID' : '苹果 ID'}</Heading>
      <p>{english ? 'For downloading App Store apps' : '用于下载 App Store 应用'}</p>
      <span className="apple-id-action">{english ? 'Go to product' : '前往购买'}<ArrowUpRight size={16} aria-hidden="true" /></span>
    </div>
    <img src="/products/apple-id.webp" alt="" width="840" height="560" loading="lazy" decoding="async" />
  </a>
}
