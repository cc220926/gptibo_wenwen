import { useStorefrontI18n } from '@/lib/storefront-i18n'
import { translateStorefront } from '@/lib/storefront-locale'
import { proTier } from '../../shared/subscription-catalog'
import { formatMarketingMetric, type MarketingMetric } from '../../shared/marketing-metric'
import { subscriptionBenefits, subscriptionConditions, subscriptionReference } from '../../shared/subscription-benefits'
import { purchaseGuideMarkup } from '../../shared/purchase-guides'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { GPT_ACCOUNT_PRICE_CENTS, SMS_PURCHASE_URL } from '../../shared/storefront-sales'
import { appleIdPurchaseUrl } from '@/lib/apple-id'
import { catalogSubscriptionPlans, subscriptionSaleStatus } from '@/lib/catalog-display'
import { storefrontHref } from '@/lib/storefront-routing'
import type { CatalogPlan } from '@/lib/api'
import type { PlanId } from '@/lib/demo-orders'
import { subscriptionHeading, publicProducts, type PublicProduct } from '../../shared/public-storefront'
import { partnerHarborSections, renderPartnerMoreProducts } from '../../shared/harbor-partner-catalog'
import { harborHomeCopy, harborMoney as money, renderHarborCodex, renderHarborHomeFold } from '../../shared/harbor-home-fold'
import { UPCOMING_PRODUCTS } from '@/lib/products'
import type { StoreBranding } from '../../shared/store-branding'
import { startEffects, type DesignState } from './effects.js'
import markup from './storefront.html?raw'
import simpleCatalog from './simple-catalog.html?raw'
import simpleCss from './simple-catalog.css?inline'
import harborMotion from './harbor-motion.css?inline'
import harborMobile from './harbor-mobile.css?inline'
import harborFooter from './harbor-footer.html?raw'
import serviceCss from './simple-service.css?inline'
import productCss from './product-detail.css?inline'
import subscriptionMarkup from './subscription-detail.html?raw'
import subscriptionCss from './subscription-detail.css?inline'
import surfaceCss from './surface.css?inline'
import css from './storefront.css?inline'
import passCss from './membership.css?inline'
import mainShopCss from './main-shop.css?inline'
import orderActivityCss from '@/styles/order-activity.css?inline'
import appleIdCss from '@/styles/apple-id-card.css?inline'

type Props = {
  detail: boolean; offers: CatalogPlan[]; hidden: readonly string[]; selected: PlanId; canBuy: boolean; checkoutEnabled: boolean
  name: string; branding?: Partial<StoreBranding> | null; completed?: number; blog?: string
  partner: boolean; productOrder: readonly string[]; helpHref?: string
  homeActivity?: ReactNode
  detailMetric: MarketingMetric | null
  navigate: (page: string, fragment?: string) => void; select: (id: PlanId, manual?: boolean) => void; buy: () => void; action: (action: string) => void
}

const preview = import.meta.env.DEV && document.documentElement.dataset.designPreview === 'true'

function bindLinks(root: ShadowRoot, props: Props) {
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a')) {
    const action = link.dataset.action
    const hash = link.getAttribute('href') ?? ''
    if (link.hasAttribute('data-apple-id-shortcut')) {
      link.href = appleIdPurchaseUrl
    } else if (link.hasAttribute('data-sms-shortcut')) {
      link.href = SMS_PURCHASE_URL
    } else if (action === 'orders' || action?.startsWith('product/')) {
      link.href = storefrontHref(action)
      link.dataset.page = action
    }
    else if (hash.startsWith('#/')) {
      const [page, query] = hash.slice(2).split('?')
      const tier = new URLSearchParams(query).get('plan')
      const section = link.dataset.jump === 'help' ? 'store-help' : link.dataset.jump || link.dataset.scroll
      const route = page ? 'product/' + page : 'store'
      link.href = storefrontHref(action === 'recover' ? 'orders' : route) + (tier ? '#plan-' + tier : section ? '#' + section : '')
      link.dataset.page = route
    } else if (!props.partner && hash === '/help/' && !props.helpHref) {
      link.dataset.action = 'help'
    } else if (props.partner && hash.startsWith('/help/')) {
      if (props.helpHref) {
        const url = new URL(props.helpHref, location.href)
        url.pathname += hash.slice('/help/'.length)
        link.href = url.href
      } else {
        link.href = storefrontHref('store') + '#store-help'
        link.dataset.action = 'help'
      }
    }
  }
}

const partnerDirectoryMarkup = new WeakMap<HTMLElement, string>()
function renderPartnerDirectory(root: ShadowRoot, products: PublicProduct[], props: Props, t: Translate) {
  const tiles = root.querySelector<HTMLElement>('.tiles')!
  const section = root.getElementById('more-products')!
  const reminders = UPCOMING_PRODUCTS.filter(product => !props.hidden.includes(product.id))
  const scope = { base: storefrontHref('store').split('?')[0].replace(/\/$/, ''), query: location.search }
  const { content, visible } = renderPartnerMoreProducts(products, props.productOrder, {
    scope, checkoutEnabled: props.checkoutEnabled, storefront: true, reminders, t,
  })
  if (partnerDirectoryMarkup.get(section) !== content) {
    partnerDirectoryMarkup.set(section, content)
    section.innerHTML = content
  }
  section.hidden = !visible
  const order = partnerHarborSections(products, props.productOrder)
  let next = tiles.querySelector('.harbor-help')!
  for (const id of order.reverse()) {
    const tile = root.getElementById(id)!
    if (tile.nextElementSibling !== next) tiles.insertBefore(tile, next)
    next = tile
  }
}

function setupSubscription(template: DocumentFragment, partner: boolean) {
  const detail = template.getElementById('detail')!
  const hero = document.createElement('template')
  hero.innerHTML = subscriptionMarkup
  if (!partner) hero.content.querySelector('h1')!.textContent = subscriptionHeading
  // Share the actual controls, sales counters and warranty terms with the merchant storefront.
  hero.content.querySelector('.plan-title')!.append(detail.querySelector('[data-sales]')!)
  hero.content.querySelector('.plan-title')!.after(detail.querySelector('#opts')!)
  if (!partner) {
    for (const input of hero.content.querySelectorAll<HTMLInputElement>('#opts input[name=plan]')) {
      const option = input.closest('label')!
      option.insertAdjacentHTML('beforeend', subscriptionBenefits(input.value))
      const name = option.querySelector('b')!
      const price = option.querySelector('.p')!
      name.id = 'tier-name-' + input.value
      price.id = 'tier-price-' + input.value
      input.setAttribute('aria-labelledby', name.id + ' ' + price.id)
    }
    hero.content.querySelector('.plan-title')!.insertAdjacentHTML('beforeend', '<button type="button" class="benefits-toggle" aria-controls="opts" aria-expanded="false">展开全部权益</button>')
    hero.content.querySelector('.detail-advice')!.insertAdjacentHTML('beforeend', subscriptionConditions())
  }
  hero.content.append(detail.querySelector('.facts')!)
  detail.querySelectorAll('.lnav, .buy-head, .buy').forEach(node => node.remove())
  detail.classList.add('shop-product')
  detail.prepend(hero.content)
  const steps = template.getElementById('steps')!
  steps.className = 'detail-process'
  const list = steps.querySelector('ol')!
  list.removeAttribute('class')
  steps.replaceChildren(steps.querySelector('h2')!, steps.querySelector('.lede')!, list)
  template.getElementById('t-steps')!.textContent = '购买流程'
  template.getElementById('t-faq')!.textContent = '常见问题'
}

function setupHarborShop(template: DocumentFragment, partner: boolean, blog?: string) {
  setupSubscription(template, partner)
  template.getElementById('steps')!.insertAdjacentHTML('beforeend', purchaseGuideMarkup('/product/chatgpt', [], blog))
  const tiles = template.querySelector('.tiles')!
  tiles.innerHTML = renderHarborHomeFold() + renderHarborCodex() + simpleCatalog
  const chiclets = template.querySelector('.chiclets')!
  for (const heading of tiles.querySelectorAll<HTMLElement>('[data-brand]')) {
    const source = chiclets.querySelector('.mark-' + heading.dataset.brand)!
    const mark = source.cloneNode(true) as HTMLElement
    mark.setAttribute('aria-hidden', 'true')
    heading.prepend(mark)
  }

  // Keep the common category artwork while replacing the old catalog layout.
  template.getElementById('home')!.replaceChildren(tiles)
  const footer = document.createElement('template')
  footer.innerHTML = harborFooter
  template.querySelector('.footer')!.replaceWith(footer.content)
  if (partner) {
    const platformPricing = template.querySelector('.purchase-reading a[href="/pricing"]')
    platformPricing?.previousSibling?.remove()
    platformPricing?.remove()
    template.querySelectorAll('[data-platform-only]').forEach(node => node.remove())
    template.querySelectorAll<HTMLElement>('[data-partner-label]').forEach(node => {
      node.textContent = node.dataset.partnerLabel!
    })
    tiles.querySelectorAll('[data-action=invoice], [aria-controls=invoice-tips], #invoice-tips').forEach(node => node.remove())
    tiles.setAttribute('data-partner-catalog', '')
    for (const item of tiles.querySelectorAll<HTMLElement>('#home-feedback, [aria-controls=home-feedback]')) item.hidden = true
    template.querySelector('.harbor-guides a[href="/about"]')?.remove()
    const pricing = template.querySelector<HTMLAnchorElement>('.harbor-guides a[href="/pricing"]')!
    pricing.href = '#/'
    pricing.dataset.jump = 'chatgpt'
  }
}

type Translate = (key: string, values?: Record<string, string | number>) => string

// Localize the checked-in HTML before catalog data or shop branding is inserted.
function translateTemplate(fragment: DocumentFragment, t: Translate) {
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    const key = node.data.trim()
    if (key) node.data = node.data.replace(key, () => t(key))
  }
  for (const el of fragment.querySelectorAll('[aria-label],[title],[alt],[data-cap]')) {
    for (const attr of ['aria-label', 'title', 'alt', 'data-cap']) {
      const value = el.getAttribute(attr)
      if (value) el.setAttribute(attr, t(value))
    }
  }
}

function setStartingPrice(target: Element, plans: PublicProduct['offers'], t: Translate) {
  if (!plans.length) {
    target.textContent = t('暂停售卖')
    return
  }
  const amount = document.createElement('strong')
  amount.textContent = money(plans[0].price_cents)
  target.replaceChildren(amount)
  if (plans.length > 1) {
    const from = document.createElement('small')
    from.textContent = t('起')
    target.append(from)
  }
}

function renderData(root: ShadowRoot, props: Props, state: DesignState) {
  const { t, locale } = state
  const one = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const all = <T extends HTMLElement = HTMLElement>(selector: string) => Array.from(root.querySelectorAll<T>(selector))
  const products = publicProducts({ plans: props.offers, hiddenProductIds: props.hidden })
  const product = (id: string) => products.find(p => p.path === '/product/' + id)
  const available = (id: string) => {
    const offers = product(id)?.offers ?? []
    return offers.filter(p => p.enabled).sort((a,b) => a.price_cents - b.price_cents)
  }
  const chat = product('chatgpt')
  const subscriptionOffers = props.offers.filter(p => p.product_id === 'chatgpt' && !p.delisted && !props.hidden.includes('chatgpt'))
  const tiers = catalogSubscriptionPlans(subscriptionOffers)
  one('.proto-note').hidden = !preview
  one('.surface').classList.toggle('home-polished', !props.detail)
  for (const node of all('[data-shop]')) node.textContent = props.name
  const activity = one('.order-activity-slot')
  const anchor = one(chat ? '.membership' : '.coast-trust')
  if (activity.previousElementSibling !== anchor) anchor.after(activity)
  for (const link of all<HTMLAnchorElement>('[data-blog]')) {
    link.hidden = !props.blog
    if (props.blog) link.href = props.blog
  }
  const sales = one('[data-sales]')
  const metric = formatMarketingMetric(props.detailMetric, locale)
  sales.hidden = !metric
  one('[data-sales-prefix]').textContent = metric?.before ?? ''
  one('[data-sales-total]').textContent = metric?.count ?? ''
  one('[data-sales-suffix]').textContent = metric?.after ?? ''
  const count = Number.isSafeInteger(props.completed) ? props.completed : undefined
  const copy = harborHomeCopy(products, props.branding, props.partner ? props.name : undefined)
  one('#harbor-title').textContent = (props.branding?.headline || props.partner) ? copy.headline : t(copy.headline)
  one('[data-description]').textContent = props.branding?.description ? copy.description : t(copy.description)
  one('#t-trust').hidden = props.partner || !chat || count === undefined
  one('[data-count]').textContent = count?.toLocaleString('zh-CN') ?? ''
  for (const id of ['chatgpt','codex']) {
    const visible = id === 'codex' ? product('codex-credits') || product('codex-sms') : product(id)
    one('#' + id).hidden = !visible
    const links = id === 'chatgpt' ? '[data-chatgpt-link], .fcols > div:first-child li:first-child' : '[data-jump="' + id + '"]'
    for (const el of all(links)) el.hidden = !visible
  }
  for (const tier of tiers) {
    const price = state.prices[tier.id] ?? '—'
    const tierStatus = subscriptionSaleStatus(props.checkoutEnabled, tier.enabled)
    const period = t('/月') + (tierStatus ? ' · ' + t(tierStatus) : '')
    const input = one<HTMLInputElement>('input[name=plan][value="' + tier.id + '"]')
    input.disabled = !tier.enabled
    const option = input.closest('label')!
    option.querySelector('.p')!.firstChild!.textContent = price
    option.querySelector('.p small')!.textContent = ' ' + period
    const shortcut = one(':is(.lineup,.harbor-plans) a[href$="#plan-' + tier.id + '"]')
    shortcut.toggleAttribute('data-unavailable', Boolean(tierStatus))
    const amount = shortcut.querySelector('em')!
    const short = option.querySelector('.d')!
    const use = shortcut.querySelector('.plan-use')!.textContent
    short.textContent = props.partner ? use : t('官方 {reference}/月 · 充值到本人账号', { reference: subscriptionReference(tier.id) })
    option.hidden = shortcut.hidden = tier.price === null
    const unit = document.createElement('small')
    unit.textContent = t('/月')
    const shortcutAction = shortcut.querySelector('.plan-cta')
    if (shortcutAction) shortcutAction.textContent = t(tierStatus ? '查看详情 →' : '选择 Plus →')
    amount.replaceChildren(price, unit)
    shortcut.querySelector('strong')!.textContent = t(tierStatus)
    shortcut.setAttribute('aria-label', [tier.name, use, price + t('/月'), t(tierStatus || '选择套餐')].join(locale === 'en' ? ', ' : '，'))
  }
  for (const button of all<HTMLButtonElement>('[data-buy]')) button.disabled = !props.canBuy
  const offer = subscriptionOffers.find(p => p.id === props.selected)
  const selectedStatus = subscriptionSaleStatus(props.checkoutEnabled, Boolean(offer?.enabled))
  one('.bag [data-buy]').textContent = t(selectedStatus || '立即购买')
  const selectedName = tiers.find(tier => tier.id === props.selected)?.name
  one('.lnav [data-buy]').textContent = selectedStatus ? t(selectedStatus) : selectedName ? t('购买 {plan} →', { plan: selectedName }) : t('购买')
  const covered = subscriptionOffers.filter(p => p.supports_warranty !== false)
  const hasCoverage = Boolean(chat && covered.length)
  const selectedCovered = Boolean(offer && offer.supports_warranty !== false)
  const coverageLabel = tiers.every(tier => covered.some(p => p.id === tier.id))
    ? 'Plus / Pro' : covered.map(p => proTier(p.id)?.name ?? p.name).join(' / ')
  for (const label of all('[data-warranty-plans]')) label.textContent = coverageLabel
  one('[data-warranty-covered]').hidden = !selectedCovered
  one('[data-warranty-excluded]').hidden = selectedCovered
  one('[data-warranty-footnote]').hidden = !(props.detail ? selectedCovered : hasCoverage)
  if (!selectedCovered) {
    one('.facts li:nth-child(3) b').textContent = t('不支持订阅质保')
    one('.facts li:nth-child(3) span').textContent = t('购买前请确认所选套餐的售后范围。')
  } else {
    one('.facts li:nth-child(3) b').textContent = t('30 天质保')
    one('.facts li:nth-child(3) span').textContent = t('质保订阅本身，从充值成功时起算。')
  }
  const credits = product('codex-credits'), sms = product('codex-sms')
  const [creditTile, smsTile] = all('.codex-item')
  creditTile.hidden = !credits
  smsTile.hidden = !sms
  if (props.partner) {
    smsTile.querySelector('span')!.textContent = t('本站缺货 · 外部网站 ↗')
    const pricing = one<HTMLAnchorElement>('.harbor-guides a[data-jump]')
    const section = chat ? 'chatgpt' : credits || sms ? 'codex' : 'more-products'
    pricing.dataset.jump = section
    pricing.href = storefrontHref('store') + '#' + section
    renderPartnerDirectory(root, products, props, t)
    pricing.hidden = !products.length
  } else {
    // Custom service options remain reachable alongside the fixed platform cards.
    const services = one('#more-products .harbor-services')
    for (const old of services.querySelectorAll('[data-custom-product]')) old.remove()
    for (const custom of products.filter(p => p.path.startsWith('/product/custom-'))) {
      const link = document.createElement('a')
      link.dataset.customProduct = ''
      link.dataset.page = custom.path.slice(1)
      link.href = storefrontHref(link.dataset.page)
      link.textContent = custom.name
      services.append(link)
    }
    one('.account-link').hidden = !product('gpt-plus')
    one('[data-account-price]').textContent = money(GPT_ACCOUNT_PRICE_CENTS)
    one('#muse').hidden = !product('muse')
    one('[data-muse-note]').textContent = t(available('muse').length ? '自动交付' : '暂停售卖')
    setStartingPrice(one('#muse .fine'), available('muse'), t)
  }
  setStartingPrice(creditTile.querySelector('.rows')!, available('codex-credits'), t)

}

export function StorefrontDesign(props: Props) {
  const { locale } = useStorefrontI18n()
  const host = useRef<HTMLDivElement>(null)
  const active = useRef<ReturnType<typeof startEffects> | null>(null)
  const [activitySlot] = useState(() => {
    const slot = document.createElement('div')
    slot.className = 'wrap order-activity-slot'
    return slot
  })
  const subscriptions = props.hidden.includes('chatgpt') ? [] : props.offers.filter(p => p.product_id === 'chatgpt' && !p.delisted)
  const prices = Object.fromEntries(subscriptions.map(p => [p.id, money(p.price_cents)]))
  const t = (key: string, values?: Record<string, string | number>) => translateStorefront(locale, key, values)
  const state = { ...props, prices, locale, t }
  const latest = useRef({ props, state })
  useLayoutEffect(() => { latest.current = { props, state } })
  useLayoutEffect(() => {
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    const homeStyles = [simpleCss, harborMotion, serviceCss, productCss, subscriptionCss, harborMobile]
    style.textContent = [surfaceCss, css, orderActivityCss, appleIdCss, mainShopCss, passCss, ...homeStyles].join('\n')
    const surface = document.createElement('div')
    surface.className = 'surface'
    // Only the checked-in template is parsed as markup. Store values are bound as text.
    const template = document.createElement('template')
    template.innerHTML = markup
    setupHarborShop(template.content, latest.current.props.partner, latest.current.props.blog)
    if (locale === 'en') translateTemplate(template.content, latest.current.state.t)
    surface.lang = locale
    surface.append(template.content)
    root.replaceChildren(style, surface)
    surface.querySelector('#home .coast-trust')!.after(activitySlot)
    bindLinks(root, latest.current.props)
    renderData(root, latest.current.props, latest.current.state)
    active.current = startEffects(root, () => latest.current.state)
    return () => { active.current?.dispose(); active.current = null; root.replaceChildren() }
  }, [activitySlot, props.partner, props.blog, locale])
  useLayoutEffect(() => {
    const { props: current, state: data } = latest.current
    renderData(host.current!.shadowRoot!, current, data)
    active.current?.repaint()
  }, [props.detail, props.offers, props.hidden, props.name, props.branding, props.completed, props.blog, props.selected, props.canBuy, props.checkoutEnabled, props.productOrder, props.detailMetric])
  useLayoutEffect(() => { active.current?.present() }, [props.detail, locale])
  return <><div ref={host} id="storefront-design" />
    {!props.detail && createPortal(props.homeActivity, activitySlot)}
  </>
}
