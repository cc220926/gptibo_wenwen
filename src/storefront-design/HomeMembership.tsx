import { useState } from 'react'
import { ArrowRight, Check, Clock3, CreditCard, ReceiptText } from 'lucide-react'
import { announcementApplies, type AnnouncementSettings } from '../../shared/announcements'
import { catalogSubscriptionPlans, subscriptionSaleStatus, type DisplaySubscriptionPlan } from '@/lib/catalog-display'
import { storefrontHref } from '@/lib/storefront-routing'
import type { CatalogPlan } from '@/lib/api'

const tiers: Record<string, { tone: string; hint: string }> = {
  plus: { tone: 'ink', hint: '日常问答与写作' },
  'pro-5x': { tone: 'blue', hint: '高频使用 Codex' },
  'pro-20x': { tone: 'violet', hint: '持续高用量' },
  'pro-25x': { tone: 'bronze', hint: '需要最高周额度' },
}

const price = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const productPage = 'product/chatgpt'

function HomeNotice({ notice }: { notice: AnnouncementSettings }) {
  const title = notice.title || '站点公告'
  const short = /^购前须知[｜|]/.test(title)
  return <details className="home-notice">
    <summary><span>{short ? '购前须知' : title}</span></summary>
    <p>{short && <strong>{title}</strong>}{notice.content}</p>
  </details>
}

type Props = {
  offers: CatalogPlan[]
  hidden: readonly string[]
  checkoutEnabled: boolean
  announcement?: AnnouncementSettings | null
}

type ListedPlan = DisplaySubscriptionPlan & { price: number }

export function HomeMembership({ offers, hidden, checkoutEnabled, announcement }: Props) {
  const notice = announcement && announcementApplies(announcement, 'store') ? announcement : null
  const plans = hidden.includes('chatgpt') ? [] : catalogSubscriptionPlans(offers.filter(p => !p.delisted))
    .filter((p): p is ListedPlan => p.price !== null)
  if (!plans.length) return notice && <HomeNotice notice={notice} />
  return <PlanPreview plans={plans} checkoutEnabled={checkoutEnabled} notice={notice} />
}

function PlanPreview({ plans, checkoutEnabled, notice }: {
  plans: ListedPlan[]
  checkoutEnabled: boolean
  notice: AnnouncementSettings | null
}) {
  // Keep the card's identity even if the catalog refresh removes the offer.
  // Prices and availability always come from the current catalog.
  const [selected, setSelected] = useState<Pick<ListedPlan, 'id' | 'name'>>(
    () => plans.find(p => p.enabled) ?? plans[0],
  )
  const removed = !plans.some(p => p.id === selected.id)
  const href = storefrontHref(productPage)
  const detail = href + '#plan-' + selected.id
  const style = tiers[selected.id]
  return <section id="chatgpt" aria-labelledby="t-gpt">
    <div className="studio-config">
      <div className="studio-intro">
        <h2 id="t-gpt">ChatGPT 订阅</h2>
        <p>在自己的账号上开通或续费。</p>
      </div>
      <div className="studio-art" aria-hidden="true">
        <div className="studio-pass" data-tone={style.tone} key={selected.id}>
          <span className="pass-brand"><i className="pass-openai"/>ChatGPT</span>
          <strong className="pass-title">{selected.name}</strong>
          <span className="pass-foot">月度订阅</span>
        </div>
      </div>
      <fieldset id="home-plans" tabIndex={-1}>
        <legend className="sr-only">选择 ChatGPT 月付套餐</legend>
        {plans.map(plan => {
          const active = selected.id === plan.id
          const status = subscriptionSaleStatus(checkoutEnabled, plan.enabled)
          return <label key={plan.id} className="studio-option" data-selected={active} data-paused={!plan.enabled}>
            <input type="radio" name="home-plan" value={plan.id} checked={active} disabled={!plan.enabled}
              onChange={() => setSelected(plan)} />
            <span className="studio-check"><Check size={13} strokeWidth={3} aria-hidden="true" /></span>
            <b>{plan.name}</b>
            <span className="studio-hint">{status || tiers[plan.id].hint}</span>
            <em>¥{price.format(plan.price)}<small>/月</small></em>
          </label>
        })}
      </fieldset>
      <div className="studio-terms">
        <span>付款后需在原订单提供完整 Session。</span>
        {notice ? <HomeNotice notice={notice} /> : <a href={href + '#steps'} data-page={productPage} className="more">开通流程</a>}
      </div>
      {removed
        ? <div className="studio-unavailable" role="status">原套餐已下架，请重新选择套餐。</div>
        : <a className="studio-action" data-page={productPage} href={detail}>
          查看 {selected.name} 套餐 <ArrowRight size={18} aria-hidden="true" />
        </a>}
    </div>
    <div className="studio-benefits">
      <span><CreditCard aria-hidden="true" />支付宝付款</span>
      <a href={storefrontHref('orders')} data-page="orders"><Clock3 aria-hidden="true" />订单进度可查</a>
      <a href={storefrontHref('store') + '#service-protection'} data-page="store" data-jump="service-protection"><ReceiptText aria-hidden="true" />可开发票</a>
    </div>
  </section>
}
