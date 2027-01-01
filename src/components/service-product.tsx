import { storefrontSalesMode } from '../../shared/storefront-sales'
import { MusePromo } from './muse-promo'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronRight, FileText, LifeBuoy, LockKeyhole, Mail, Package, ShieldCheck, UserRound } from 'lucide-react'
import type { CatalogPlan } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { storefrontHref } from '@/lib/storefront-routing'
import { conversionOffer, conversionTracking, type ConversionScope } from '@/lib/conversion-tracking'
import { isMuseOffer, museQuota } from '../../shared/service-presentation'
import '@/styles/service-product.css'
import '@/styles/green-service.css'

const price = (cents: number) => (cents / 100).toFixed(2)
const paragraphs = (value?: string) => value?.split(/\n+/).map(line => line.trim()).filter(Boolean) ?? []
function ProductSymbol({ muse }: { muse: boolean }) {
  return muse ? <span className="service-muse-mark" aria-hidden="true">M</span> : <Package size={36} strokeWidth={1.2} aria-hidden="true" />
}

export function ServiceProductPage({ productId, offers, ready, busy, checkoutEnabled, conversionScope, onBuy, onNavigate, onSupport, green = false }: {
  green?: boolean
  productId: string; offers: CatalogPlan[]; ready: boolean; busy: boolean; checkoutEnabled: boolean
  conversionScope?: ConversionScope
  onBuy: (plan: CatalogPlan, noticeRead: boolean) => void; onNavigate: (page: string) => void; onSupport: () => void
}) {
  const [selected, setSelected] = useState('')
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [acceptedNotice, setAcceptedNotice] = useState('')
  const plans = offers.filter(p => p.product_id === productId && p.delivery_type && p.delivery_type !== 'legacy' && !p.delisted && !storefrontSalesMode(p))
  const plan = plans.find(p => p.id === selected) ?? plans.find(p => p.enabled) ?? plans[0]
  const trackedProduct = useRef('')
  useEffect(() => {
    if (!ready || !conversionScope?.enabled || !plan) return
    const key = `${conversionScope.partner ?? ''}:${productId}:${plan.id}:${plan.price_cents}`
    if (trackedProduct.current === key) return
    trackedProduct.current = key
    conversionTracking.event(conversionScope, { kind: 'product', ...conversionOffer(plan) })
  }, [conversionScope, plan, productId, ready])
  const select = (offer: CatalogPlan) => {
    if (conversionScope && offer.id !== plan?.id) conversionTracking.event(conversionScope, { kind: 'plan', ...conversionOffer(offer) })
    setSelected(offer.id)
  }
  const showMuseOffer = green && Boolean(plan && isMuseOffer(plan))
  const buyControl = useRef<HTMLButtonElement>(null)
  const [inlineVisible, setInlineVisible] = useState(false)
  useEffect(() => {
    if (!showMuseOffer || !buyControl.current) return
    const observer = new IntersectionObserver(([entry]) => setInlineVisible(entry.isIntersecting), {
      rootMargin: '-56px 0px 0px',
    })
    observer.observe(buyControl.current)
    return () => observer.disconnect()
  }, [showMuseOffer])
  if (!plan) return <section className="empty-orders page-width"><h1>{ready ? '该商品已下架或暂不可用' : '正在读取商品'}</h1><p>已有订单仍可在「我的订单」查看。</p><Button onClick={() => onNavigate('store')}>返回商店</Button></section>
  const muse = isMuseOffer(plan), stock = (plan.delivery_type === 'stock' || plan.delivery_provider === 'muse')
  const available = Boolean(ready && checkoutEnabled && plan.enabled)
  const status = available ? '可购买' : plan.delivery_type === 'stock' && !plan.stock_available ? '暂时缺货' : '暂停售卖'
  const noticeKey = JSON.stringify([plan.id, plan.version, plan.price_cents, plan.purchase_note, plan.delivery_instructions])
  const accepted = acceptedNotice === noticeKey
  const purchase = () => { if (available && !busy && accepted) onBuy(plan, true) }
  const productName = plan.product_name || (muse ? 'MuseAI' : plan.name)
  const breadcrumb = <nav className="detail-crumb" aria-label="当前位置">
    <a href={storefrontHref('store')} onClick={event => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      onNavigate('store')
    }}>首页</a>
    <ChevronRight size={13} /><span aria-current="page">{productName}</span>
  </nav>
  if (!muse) {
    const options = <div role="group" aria-label="商品规格" className="service-specs">
      {plans.map(offer => <button key={offer.id} aria-pressed={offer.id === plan.id} onClick={() => select(offer)}>
        <span>
          <strong>{offer.name}</strong>
          <small>{offer.delivery_provider === 'muse' ? '付款确认后自动采购交付' : offer.delivery_type === 'stock' ? offer.stock_available ? '付款确认后自动发货' : '暂时缺货' : '下单后联系客服交付'}{!offer.enabled && ' · 暂不可购买'}</small>
        </span>
        <strong>¥{price(offer.price_cents)}</strong>
      </button>)}
    </div>
    const instructions = <div className="service-product-note" id="service-instructions">
      <h3>购买前请确认</h3>
      <p>{plan.purchase_note}</p>
      <p>{stock ? '每单一份，付款确认后在订单页领取，同一份内容也会发送至下单邮箱。交付不代表已经激活或兑换。' : '每单一份。下单并完成付款后，请通过订单中的「联系客服」提供订单号，由客服人工交付账号资料。当前不提供自动发货。'}</p>
    </div>
    if (green) return <section className="shop-product shop-service">
      {breadcrumb}
      <div className="detail-hero">
        <div className="detail-copy">
          <h1>{productName}</h1>
          {plan.description && <p className="detail-lead">{plan.description}</p>}
          <p className="detail-note">{stock ? '付款确认后可在原订单领取。' : '付款后请凭订单号联系客服办理。'}</p>
          <div className="detail-links"><a href="#service-instructions">购买须知 ↓</a><button onClick={onSupport}>咨询客服 ↗</button></div>
        </div>
        <div className="detail-offer service-product-options">
          <h2>选择规格</h2>
          {options}
          <Button className="primary-action detail-primary" disabled={!available || busy} onClick={() => onBuy(plan, false)}>
            {available ? '确认规格，立即购买' : status}<ArrowRight size={16} />
          </Button>
        </div>
      </div>
      {instructions}
    </section>
    return <section className="page-width service-product-detail service-product-generic"><nav className="product-breadcrumb" aria-label="当前位置"><a href={storefrontHref('store')} onClick={event => { if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onNavigate('store') }}>全部商品</a><ChevronRight size={13} /><span>{plan.category}</span></nav><div className="service-product-layout"><div className="service-product-intro"><Package size={48} strokeWidth={1.2} /><h1>{plan.product_name}</h1><p>{plan.description}</p><span><ShieldCheck size={16} />{stock ? '订单内查看交付与售后记录' : '下单后联系客服人工交付'}</span></div><div className="service-product-options"><h2>选择规格</h2>{options}{instructions}<Button className="primary-action" disabled={!available || busy} onClick={() => onBuy(plan, false)}>{available ? '确认规格，立即购买' : status}<ArrowRight size={16} /></Button></div></div></section>
  }
  const steps = [
    { icon: Mail, title: '确认规格与收件邮箱', copy: '先阅读购买说明，核对所选规格和金额，再填写能正常收件的邮箱。' },
    { icon: Package, title: stock ? '付款后领取交付内容' : '付款后等待服务处理', copy: stock ? plan.delivery_provider === 'muse' ? '付款确认后，系统采购所选规格；成功后可在原订单领取，邮件另行通知。' : '付款确认后，系统将本单库存交付至原订单；邮件通知会单独发送。' : '工作人员按照订单要求处理，进度与结果都保存在原订单。' },
    { icon: ShieldCheck, title: '按说明完成首次登录', copy: plan.delivery_provider === 'muse' ? '领取账号资料后，按所选规格说明登录。如遇异常，保留订单记录并申请售后。' : '查看账号邮箱与接码链接，核对登录结果。如遇异常，保留订单记录并申请售后。' },
  ]
  const specifications = <div role="radiogroup" aria-label="商品规格" className="service-specs">
    {plans.map(offer => <label key={offer.id} className={'service-spec' + (offer.id === plan.id ? ' selected' : '')}>
      <div className="service-spec-title">
        <input type="radio" name="service-plan" value={offer.id} checked={offer.id === plan.id} onChange={() => select(offer)} />
        <strong>{offer.name}</strong>
      </div>
      {(!green || !offer.enabled || !checkoutEnabled) && <span className={'service-spec-status' + (offer.enabled ? ' available' : '')}>
        {green && !checkoutEnabled ? '暂停售卖' : offer.enabled ? '可购买' : offer.delivery_type === 'stock' && !offer.stock_available ? '暂时缺货' : '暂停售卖'}
      </span>}
      <span className="service-spec-price"><span>¥</span><strong>{green ? offer.price_cents / 100 : price(offer.price_cents)}</strong>{!green && <small>/ 份</small>}</span>
    </label>)}
  </div>
  const action = <>
    <div className="service-purchase-consent">
      <input id="service-notice-read" type="checkbox" aria-label="我已阅读购买须知与交付说明" checked={accepted} onChange={event => setAcceptedNotice(event.target.checked ? noticeKey : '')} />
      <label htmlFor="service-notice-read">我已阅读</label>
      <button type="button" onClick={() => setNoticeOpen(true)}>购买须知与交付说明</button>
    </div>
    <Button ref={buyControl} className={green ? 'service-summary-buy detail-primary' : 'service-summary-buy'} disabled={!available || busy || !accepted} onClick={purchase}>
      {busy ? '处理中…' : available ? '立即购买' : status}<ArrowRight size={17} />
    </Button>
  </>
  return <section className={green ? 'shop-product shop-service service-product-muse' : 'page-width service-product-detail service-product-muse'}>
    {green ? <>
      {breadcrumb}
      <div className="detail-hero">
        <div className="detail-copy">
          <h1>{productName} <em>成品账号</em></h1>
          <p className="detail-lead">{stock ? '每份包含一个独立账号。付款确认后，在原订单领取账号资料，下单邮箱会收到通知。' : '每份包含一个独立账号。付款后由客服处理，可在原订单查看进度。'}</p>
          <p className="detail-note">各档额度与首次登录方式以所选规格的购买须知为准。</p>
          <div className="detail-links">
            <a href="#service-delivery">查看交付流程 ↓</a>
            <button className="service-summary-support" onClick={onSupport}>购买前咨询 ↗</button>
          </div>
        </div>
        <aside className="detail-offer service-product-summary" aria-label="商品摘要">
          <div className="service-spec-heading"><h2>选择账号规格</h2><span>每单 1 个账号</span></div>
          {specifications}
          <div className="service-summary-price" aria-live="polite">
            <span>应付金额</span>
            <strong>¥{(plan.price_cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}</strong>
          </div>
          {action}
        </aside>
      </div>
    </> : <>
      <nav className="product-breadcrumb" aria-label="当前位置"><a href={storefrontHref('store')} onClick={event => { if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onNavigate('store') }}>全部商品</a><ChevronRight size={13} /><span>{plan.product_name}</span></nav>
      <header className="service-page-heading"><h1>{plan.product_name}</h1><p>{muse ? '独立账号，按需开启你的创作。' : plan.description || '选好规格，清楚了解每一步交付。'}</p></header>
      <div className="service-product-layout">
        <div className="service-product-selection">
          <div className="service-product-eyebrow"><span>{muse ? 'MUSE / 成品账号' : `${plan.category ?? '自有商品'} / ${stock ? '库存交付' : '人工服务'}`}</span><span className={available ? 'available' : ''}>{status}</span></div>
          <div className="service-product-identity"><ProductSymbol muse={muse} /><div><h2>{muse ? 'Muse' : plan.product_name}</h2><p>{muse ? '独立账号 · 每份 1 个' : '一次下单 · 每单一份'}</p></div></div>
          <MusePromo />
          <div className="service-spec-heading"><h3>选择商品规格</h3><span>一次购买 · 一份</span></div>
          {specifications}
          <div className="service-product-features"><span><Check size={15} />每单交付一份</span><span><FileText size={15} />原订单查看内容</span><span><Mail size={15} />下单邮箱通知</span></div>
          <div className="service-product-bottom"><span>{stock ? plan.delivery_provider === 'muse' ? '自动交付 · 订单可查询' : '库存交付 · 订单可查询' : '人工处理 · 进度可查询'}</span><button type="button" className="text-button" onClick={() => setNoticeOpen(true)}>购买须知 <ArrowRight size={14} /></button></div>
        </div>
        <aside className="service-product-summary" aria-label="商品摘要">
          <div className="service-summary-heading"><h2>商品信息</h2><UserRound size={20} aria-hidden="true" /></div>
          <div className="service-summary-product"><ProductSymbol muse={muse} /><strong>{plan.product_name}</strong></div>
          <dl className="service-summary-details"><div><dt>{muse ? '账号数量' : '购买数量'}</dt><dd>1 {muse ? '个账号' : '份'}</dd></div><div><dt>{muse ? '规格额度' : '当前规格'}</dt><dd>{muse ? museQuota(plan.name) : plan.name}</dd></div><div><dt>交付内容</dt><dd>{muse ? plan.delivery_provider === 'muse' ? '所选规格的账号资料' : '账号邮箱与接码链接' : stock ? '所选规格的库存内容' : '人工服务结果'}</dd></div><div><dt>销售状态</dt><dd className={available ? 'available' : ''}>{status}</dd></div></dl>
          <div className="service-summary-price"><span>售价</span><strong>¥{price(plan.price_cents)}</strong></div>
          <div className="service-summary-payment"><span>支付方式</span><span>下单时核对可用渠道</span></div>
          {action}
          <p className="service-summary-footnote"><LockKeyhole size={14} />{stock ? '付款确认后领取；缺货时无法创建新订单。' : '付款后按订单约定处理，请先确认服务范围。'}</p>
          <Button variant="ghost" className="service-summary-support" onClick={onSupport}><LifeBuoy size={15} />购买前咨询</Button>
        </aside>
      </div>
    </>}
    {green ? <section className="detail-process" id="service-delivery" aria-labelledby="service-delivery-heading">
      <h2 id="service-delivery-heading">交付流程</h2>
      <ol>{steps.map(({ title, copy }) => <li key={title}><h3>{title}</h3><p>{copy}</p></li>)}</ol>
    </section> : <section className="service-delivery-section" id="service-delivery" aria-labelledby="service-delivery-heading"><div className="service-section-heading"><span>从下单，到领取</span><h2 id="service-delivery-heading">交付的每一步，都说清楚。</h2></div><div className="service-delivery-steps">{steps.map(({ icon: Icon, title, copy }, index) => <article key={title}><div><Icon size={23} strokeWidth={1.5} /><span>0{index + 1}</span></div><h3>{title}</h3><p>{copy}</p></article>)}</div></section>}
    <section className="service-faq-section" aria-labelledby="service-faq-heading"><div className="service-section-heading">{!green && <span>购买之前</span>}<h2 id="service-faq-heading">{green ? '常见问题' : '先了解，再决定。'}</h2><Button variant="ghost" onClick={onSupport}>联系支持 <ArrowRight size={14} /></Button></div><Accordion className="service-faq-list">
      <AccordionItem value="delivery"><AccordionTrigger>交付什么，在哪里查看？</AccordionTrigger><AccordionContent>{muse ? plan.delivery_provider === 'muse' ? '本规格交付一份 Muse 成品账号资料，具体内容与使用方式以购买说明和原订单为准。' : '本商品交付一个独立 Muse 账号的邮箱及接码链接。' : '交付内容以当前规格说明为准。'}付款确认后，在原订单领取；如邮件未收到，请先查看垃圾邮件和订单状态。</AccordionContent></AccordionItem>
      <AccordionItem value="before"><AccordionTrigger>付款前需要了解哪些说明？</AccordionTrigger><AccordionContent><div className="service-notice-lines">{paragraphs(plan.purchase_note).map((line, index) => <p key={index}>{line}</p>)}</div></AccordionContent></AccordionItem>
      <AccordionItem value="use"><AccordionTrigger>{muse ? '首次登录与接码如何操作？' : '收到商品后如何使用？'}</AccordionTrigger><AccordionContent><div className="service-notice-lines">{paragraphs(plan.delivery_instructions).map((line, index) => <p key={index}>{line}</p>)}</div></AccordionContent></AccordionItem>
      <AccordionItem value="recovery"><AccordionTrigger>换设备后还能找回订单吗？</AccordionTrigger><AccordionContent>可以。在「我的订单」使用下单邮箱接收验证码，验证后可查询历史订单。请妥善保存原订单号，遇到交付问题可从原订单申请售后。</AccordionContent></AccordionItem>
    </Accordion></section>
    {(!green || !inlineVisible) && <div className="service-mobile-purchase" aria-label="快捷购买"><div><strong>¥{price(plan.price_cents)}</strong><span>{plan.name}</span></div><Button disabled={!available || busy} onClick={accepted ? purchase : () => setNoticeOpen(true)}>{available ? accepted ? '立即购买' : '阅读购买说明' : status}<ArrowRight size={16} /></Button></div>}
    <Dialog open={noticeOpen} onOpenChange={setNoticeOpen}><DialogContent data-storefront-polished="true" className={green ? 'service-notice-dialog motion-dialog shop-service-notice' : 'service-notice-dialog motion-dialog'}><DialogHeader><DialogTitle>购买须知</DialogTitle><DialogDescription>{plan.product_name} · {plan.name}</DialogDescription></DialogHeader><div className="service-notice-scroll"><section><h3>购买前确认</h3><div className="service-notice-lines">{paragraphs(plan.purchase_note).map((line, index) => <p key={index}>{line}</p>)}</div></section><section><h3>{muse ? '收到账号后的操作说明' : '交付与使用说明'}</h3><div className="service-notice-lines">{paragraphs(plan.delivery_instructions).map((line, index) => <p key={index}>{line}</p>)}</div></section><p className="service-notice-help">不确定是否适用？请先咨询支持，再继续下单。</p></div><footer><Button variant="outline" onClick={() => setNoticeOpen(false)}>返回查看</Button><Button onClick={() => { setAcceptedNotice(noticeKey); setNoticeOpen(false) }}>我已了解 <Check size={16} /></Button></footer></DialogContent></Dialog>
  </section>
}
