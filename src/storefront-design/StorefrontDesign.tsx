import { useLayoutEffect, useRef } from 'react'
import { catalogSubscriptionPlans, subscriptionSaleStatus } from '@/lib/catalog-display'
import { storefrontHref } from '@/lib/storefront-routing'
import type { CatalogPlan } from '@/lib/api'
import type { PlanId } from '@/lib/demo-orders'
import { publicProducts } from '../../shared/public-storefront'
import type { StoreBranding } from '../../shared/store-branding'
import type { SupportContacts } from '../../shared/support-contacts'
import { CLAUDE_API_URL } from '@/components/product-catalog'
import { startEffects, type DesignState } from './effects.js'
import markup from './storefront.html?raw'
import css from './storefront.css?raw'
import grokCss from '@/styles/grok-contact.css?raw'

type Props = {
  catalogReady: boolean; detail: boolean; offers: CatalogPlan[]; hidden: readonly string[]; selected: PlanId; canBuy: boolean; checkoutEnabled: boolean
  name: string; branding: StoreBranding | null; contacts?: SupportContacts; completed?: number; blog?: string
  navigate: (page: string, fragment?: string) => void; select: (id: PlanId) => void; buy: () => void; action: (action: string) => void
}

const money = (cents: number) => '¥' + (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })
const preview = import.meta.env.DEV && document.documentElement.dataset.designPreview === 'true'

function bindLinks(root: ShadowRoot) {
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a')) {
    const action = link.dataset.action
    const hash = link.getAttribute('href') ?? ''
    if (link.hasAttribute('data-claude')) link.href = CLAUDE_API_URL
    else if (action === 'orders' || action?.startsWith('product/')) link.href = storefrontHref(action)
    else if (hash.startsWith('#/')) {
      const [page, query] = hash.slice(2).split('?')
      const tier = new URLSearchParams(query).get('plan')
      const section = link.dataset.jump === 'help' ? 'store-help' : link.dataset.jump || link.dataset.scroll
      link.href = storefrontHref(page ? 'product/' + page : 'store') + (tier ? '#plan-' + tier : section ? '#' + section : '')
    }
  }
}

function renderData(root: ShadowRoot, props: Props, state: DesignState) {
  const one = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const all = <T extends HTMLElement = HTMLElement>(selector: string) => Array.from(root.querySelectorAll<T>(selector))
  const products = publicProducts({ plans: props.offers, hiddenProductIds: props.hidden })
  const product = (id: string) => products.find(p => p.path === '/product/' + id)
  const available = (id: string) => {
    const offers = product(id)?.offers ?? []
    return offers.filter(p => p.enabled).sort((a,b) => a.price_cents - b.price_cents)
  }
  const chat = product('chatgpt')
  const subscriptionOffers = props.offers.filter(p => p.product_id === 'chatgpt' && !p.delisted)
  const tiers = catalogSubscriptionPlans(subscriptionOffers)
  one('.proto-note').hidden = !preview
  for (const node of all('[data-shop]')) node.textContent = props.name
  one('.gnav-logo').setAttribute('aria-label', props.name + ' 首页')
  const { headline, description, logo } = props.branding ?? {}
  const title = one('[data-headline]')
  title.textContent = headline || ''
  title.hidden = !headline
  one('[data-default-headline]').hidden = Boolean(headline)
  const intro = one('[data-description]')
  intro.textContent = description || ''
  intro.hidden = !description
  const image = one<HTMLImageElement>('.gnav-logo img')
  if (logo) {
    if (image.getAttribute('src') !== logo) image.src = logo
  } else {
    image.removeAttribute('src')
  }
  image.hidden = !logo
  one('.gnav-logo svg').toggleAttribute('hidden', Boolean(logo))
  for (const node of all('[data-wechat]')) node.textContent = state.wechat
  one('[data-contact=wechat]').textContent = '微信 ' + (state.wechat || '—')
  one('[data-contact=qq]').textContent = 'QQ ' + (props.contacts?.qq || '—')
  for (const link of all<HTMLAnchorElement>('[data-blog]')) {
    link.hidden = !props.blog
    if (props.blog) link.href = props.blog
  }
  const count = Number.isSafeInteger(props.completed) ? props.completed : undefined
  const counter = one('[data-count]')
  if (count !== undefined && counter.dataset.count !== String(count)) {
    counter.dataset.count = String(count)
    counter.textContent = String(count)
    one('[data-total]').textContent = String(count)
    one('.count').setAttribute('aria-label', '累计开通成功 ' + count + ' 单')
  }
  one('.trust-head').hidden = count === undefined
  one('.buy-head .side').hidden = count === undefined
  for (const id of ['chatgpt','muse','codex']) {
    const visible = id === 'codex' ? product('codex-credits') || product('codex-sms') : product(id)
    one('#' + id).hidden = !visible
    const links = id === 'chatgpt' ? '[data-chatgpt-link], .gnav-links a:first-child, .gnav-sheet a:first-child, .fcols > div:first-child li:first-child' : '[data-jump="' + id + '"]'
    for (const el of all(links)) el.hidden = !visible
  }
  const showGrok = props.catalogReady && !props.hidden.includes('grok')
  for (const el of all('#grok, [data-jump="grok"]')) el.hidden = !showGrok
  const plus = tiers[0]
  const pro = tiers.slice(1).filter(p => p.enabled && p.price !== null)
  const status = subscriptionSaleStatus(props.checkoutEnabled, tiers.some(p => p.enabled))
  one('#chatgpt .ctas .pill').textContent = status ? '查看套餐' : '购买'
  one('#chatgpt .fine').textContent = status || [
    plus.enabled ? 'Plus ' + state.prices.plus + ' / 月' : '',
    pro.length ? 'Pro ' + money(Math.min(...pro.map(p => p.price!)) * 100) + ' / 月起' : '',
  ].filter(Boolean).join('，') + '。多数 3 分钟到账，不用交密码。'
  for (const tier of tiers) {
    const price = state.prices[tier.id] ?? '—'
    const tierStatus = subscriptionSaleStatus(props.checkoutEnabled, tier.enabled)
    const period = tierStatus ? '/月 · ' + tierStatus : '/月'
    const input = one<HTMLInputElement>('input[name=plan][value="' + tier.id + '"]')
    input.disabled = !tier.enabled
    const option = input.closest('label')!
    const galleryPrice = one('[data-plan="' + tier.id + '"] .c-price')
    galleryPrice.firstChild!.textContent = price
    galleryPrice.querySelector('small')!.textContent = period
    option.querySelector('.p')!.firstChild!.textContent = price
    option.querySelector('.p small')!.textContent = ' ' + period
    one('.lineup a[href$="#plan-' + tier.id + '"] em').textContent = price + period
  }
  for (const button of all<HTMLButtonElement>('[data-buy]')) button.disabled = !props.canBuy
  const offer = subscriptionOffers.find(p => p.id === props.selected)
  const selectedStatus = subscriptionSaleStatus(props.checkoutEnabled, Boolean(offer?.enabled))
  one('.bag [data-buy]').textContent = selectedStatus || '立即购买'
  one('.lnav [data-buy]').textContent = selectedStatus || '购买'
  const covered = subscriptionOffers.filter(p => p.supports_warranty !== false)
  const hasCoverage = Boolean(chat && covered.length)
  const selectedCovered = Boolean(offer && offer.supports_warranty !== false)
  const coverageLabel = tiers.every(tier => covered.some(p => p.id === tier.id))
    ? 'Plus / Pro' : covered.map(p => p.name).join(' / ')
  for (const label of all('[data-warranty-plans]')) label.textContent = coverageLabel
  one('#ticket').hidden = !hasCoverage
  one('[data-warranty-covered]').hidden = !selectedCovered
  one('[data-warranty-excluded]').hidden = selectedCovered
  one('[data-warranty-footnote]').hidden = !(props.detail ? selectedCovered : hasCoverage)
  if (!selectedCovered) {
    one('.facts li:nth-child(3) b').textContent = '不支持订阅质保'
    one('.facts li:nth-child(3) span').textContent = '购买前请确认所选套餐的售后范围。'
  } else {
    one('.facts li:nth-child(3) b').innerHTML = '30 天质保<sup>1</sup>'
    one('.facts li:nth-child(3) span').textContent = '质保订阅本身，从充值成功时起算。'
  }
  const accounts = available('gpt-plus')
  const [account] = accounts
  const automaticCount = accounts.filter(p => p.delivery_type === 'stock' || p.delivery_provider === 'muse').length
  const allAutomatic = automaticCount === accounts.length
  let accountCaption = '交付方式以所选规格为准'
  if (allAutomatic) accountCaption = '账号资料在订单里领取'
  else if (automaticCount === 0) accountCaption = '付款后联系客服人工交付'
  const accountDelivery = allAutomatic ? '付款后自动交付，' + accountCaption : accountCaption
  one('.tile-wide').hidden = !product('gpt-plus')
  const from = accounts.some(p => p.price_cents !== account.price_cents) ? ' 起' : ''
  one('.tile-wide .fine').textContent = account ? money(account.price_cents) + from + '，含 1 个月 Plus，' + accountDelivery + '。' : '暂停售卖'
  one('.art-acc em').textContent = account ? '1 个月 · ' + accountCaption : '暂停售卖'
  const credits = product('codex-credits'), sms = available('codex-sms')[0]
  const [creditTile, smsTile] = all('.codex-item')
  creditTile.hidden = !credits
  smsTile.hidden = !product('codex-sms')
  const rows = creditTile.querySelector('.rows')!
  const creditRows = document.createDocumentFragment()
  for (const plan of credits?.offers ?? []) {
    const li = document.createElement('li'), label = document.createElement('span'), amount = document.createElement('b')
    label.textContent = plan.name
    amount.textContent = plan.enabled ? money(plan.price_cents) : '暂停售卖'
    li.append(label, amount); creditRows.append(li)
  }
  rows.replaceChildren(creditRows)
  smsTile.querySelector('.rows b')!.textContent = sms ? money(sms.price_cents) : '暂停售卖'
  const muse = available('muse')
  one('#muse .fine').textContent = muse.length ? money(muse[0].price_cents) + ' 起。' + muse.map(p => p.name.replace(/^Muse\s*/i,'').split(' · ')[0] + ' ' + money(p.price_cents)).join('，') + '。' : '暂停售卖'
}

export function StorefrontDesign(props: Props) {
  const host = useRef<HTMLDivElement>(null)
  const active = useRef<ReturnType<typeof startEffects> | null>(null)
  const prices = Object.fromEntries(props.offers.filter(p => p.product_id === 'chatgpt' && !p.delisted).map(p => [p.id, money(p.price_cents)]))
  const state = { ...props, prices, wechat: props.contacts?.wechat ?? '' }
  const latest = useRef({ props, state })
  useLayoutEffect(() => { latest.current = { props, state } })
  useLayoutEffect(() => {
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = css + grokCss
    const surface = document.createElement('div')
    surface.className = 'surface'
    // Only the checked-in template is parsed as markup. Store values are bound as text.
    surface.innerHTML = markup
    root.replaceChildren(style, surface)
    bindLinks(root)
    renderData(root, latest.current.props, latest.current.state)
    active.current = startEffects(root, () => latest.current.state)
    return () => { active.current?.dispose(); active.current = null; root.replaceChildren() }
  }, [])
  useLayoutEffect(() => {
    const { props: current, state: data } = latest.current
    renderData(host.current!.shadowRoot!, current, data)
    active.current?.repaint()
  }, [props.catalogReady, props.detail, props.offers, props.hidden, props.name, props.branding, props.contacts, props.completed, props.blog, props.selected, props.canBuy, props.checkoutEnabled])
  useLayoutEffect(() => { active.current?.present() }, [props.detail])
  return <div ref={host} id="storefront-design" />
}
