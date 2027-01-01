import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { GPT_ACCOUNT_PRICE_CENTS, SMS_PURCHASE_URL } from '../../shared/storefront-sales'
import { appleIdPurchaseUrl } from '@/lib/apple-id'
import { catalogSubscriptionPlans, subscriptionDeck, subscriptionSaleStatus } from '@/lib/catalog-display'
import { storefrontHref } from '@/lib/storefront-routing'
import type { CatalogPlan } from '@/lib/api'
import type { PlanId } from '@/lib/demo-orders'
import { publicProducts, type PublicProduct } from '../../shared/public-storefront'
import { normalizeProductOrder } from '../../shared/product-order'
import { UPCOMING_PRODUCTS } from '@/lib/products'
import type { StoreBranding } from '../../shared/store-branding'
import type { SupportContacts } from '../../shared/support-contacts'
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
import css from './storefront.css?inline'
import passCss from './membership.css?inline'
import mainShopCss from './main-shop.css?inline'
import orderActivityCss from '@/styles/order-activity.css?inline'
import appleIdCss from '@/styles/apple-id-card.css?inline'

type Props = {
  detail: boolean; offers: CatalogPlan[]; hidden: readonly string[]; selected: PlanId; canBuy: boolean; checkoutEnabled: boolean
  name: string; branding?: Partial<StoreBranding> | null; contacts?: SupportContacts; completed?: number; blog?: string
  partner: boolean; productOrder: readonly string[]; helpHref?: string
  homeActivity?: ReactNode
  salesCount?: number
  navigate: (page: string, fragment?: string) => void; select: (id: PlanId, manual?: boolean) => void; buy: () => void; action: (action: string) => void
}

const money = (cents: number) => '¥' + (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })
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

function partnerTiles(root: ShadowRoot, products: PublicProduct[], props: Props) {
  const tiles = root.querySelector<HTMLElement>('.tiles')!
  const known = new Map<string, HTMLElement>([
    ['chatgpt', root.getElementById('chatgpt')!],
    ['codex', root.getElementById('codex')!],
    ['gpt-plus', root.querySelector<HTMLElement>('.tile-wide')!],
    ['muse', root.getElementById('muse')!],
    ['gemini', root.getElementById('gemini')!],
  ])
  const ordered = normalizeProductOrder(props.productOrder)
  const reminders = UPCOMING_PRODUCTS.filter(p => !props.hidden.includes(p.id))
  const signature = JSON.stringify([products, ordered, reminders, props.checkoutEnabled])
  if (tiles.dataset.catalog === signature) return
  tiles.dataset.catalog = signature

  const cards = new Map<string, HTMLElement>()
  for (const product of products) {
    const id = product.path.slice('/product/'.length)
    const group = id === 'codex-sms' || id === 'codex-credits' ? 'codex' : id
    const existing = known.get(group)
    if (existing) {
      cards.set(product.id, existing)
      continue
    }
    const tile = document.createElement('section')
    tile.className = 'tile tile-mist tile-half catalog-tile'
    const title = document.createElement('h2')
    title.textContent = product.name
    const summary = document.createElement('p')
    summary.className = 'fine'
    const enabled = product.offers.filter(offer => offer.enabled)
    const prices = (enabled.length ? enabled : product.offers).map(offer => offer.price_cents)
    const status = subscriptionSaleStatus(props.checkoutEnabled, enabled.length > 0)
    summary.textContent = money(Math.min(...prices)) + (new Set(prices).size > 1 ? ' 起' : '') + (status ? ' · ' + status : '')
    const actions = document.createElement('div')
    actions.className = 'ctas'
    const link = document.createElement('a')
    link.className = 'pill pill-m'
    link.href = storefrontHref('product/' + id)
    link.dataset.page = 'product/' + id
    link.textContent = '查看商品'
    actions.append(link)
    tile.append(title, summary, actions)
    cards.set(product.id, tile)
  }
  for (const product of reminders) {
    const tile = document.createElement('section')
    tile.className = 'tile tile-mist tile-half catalog-tile'
    tile.id = product.id
    const title = document.createElement('h2')
    title.textContent = product.name
    const actions = document.createElement('div')
    actions.className = 'ctas'
    const button = document.createElement('button')
    button.className = 'pill pill-m pill-ghost'
    button.type = 'button'
    button.dataset.action = 'interest:' + product.id
    button.textContent = '登记上线提醒'
    actions.append(button)
    tile.append(title, actions)
    cards.set(product.id, tile)
  }
  const active = new Set([...ordered, ...cards.keys()].flatMap(id => cards.get(id) ?? []))
  const footerTile = root.querySelector<HTMLElement>('[aria-labelledby=t-orders]')!
  for (const link of root.querySelectorAll<HTMLElement>('[data-jump=claude], [data-jump=gemini]')) {
    link.hidden = !cards.has(link.dataset.jump!)
  }
  const visibleTiles = [...active, footerTile]
  let half: HTMLElement | undefined
  for (const tile of visibleTiles) {
    tile.classList.remove('unpaired-tile')
    if (!tile.classList.contains('tile-half')) {
      half?.classList.add('unpaired-tile')
      half = undefined
    } else {
      half = half ? undefined : tile
    }
  }
  half?.classList.add('unpaired-tile')
  // Keep shared sections mounted so price refreshes preserve link focus.
  const next = [...visibleTiles, ...[...known.values()].filter(tile => !active.has(tile))]
  const retained = new Set<Element>(next)
  for (const child of [...tiles.children]) if (!retained.has(child)) child.remove()
  next.forEach((tile, i) => {
    const current = tiles.children.item(i)
    if (current !== tile) tiles.insertBefore(tile, current)
  })
}

function setupSubscription(template: DocumentFragment) {
  const detail = template.getElementById('detail')!
  const hero = document.createElement('template')
  hero.innerHTML = subscriptionMarkup
  // Share the actual controls, sales counters and warranty terms with the merchant storefront.
  hero.content.querySelector('.plan-title')!.append(detail.querySelector('[data-sales]')!)
  hero.content.querySelector('.summary-total')!.before(detail.querySelector('#opts')!)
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

function setupMainShop(template: DocumentFragment) {
  setupSubscription(template)
  const tiles = template.querySelector('.tiles')!
  tiles.innerHTML = simpleCatalog
  const chiclets = template.querySelector('.chiclets')!
  tiles.querySelector('.harbor-hero')!.after(chiclets)
  chiclets.querySelector('.chiclet-orders')!.remove()
  const codexIcon = chiclets.querySelector('.mark-codex')!
  codexIcon.replaceChildren(template.querySelector('#t-codex svg')!.cloneNode(true))
  const chat = chiclets.querySelector<HTMLAnchorElement>('[data-chatgpt-link]')!
  chat.href = '#/'
  chat.dataset.jump = 'chatgpt'
  // Category shortcuts for single services go straight to the same details as their cards.
  for (const id of ['claude', 'gemini', 'muse']) {
    const link = chiclets.querySelector<HTMLAnchorElement>('[data-jump=' + id + ']')!
    const card = template.getElementById(id)!
    if (card.dataset.action) link.dataset.action = card.dataset.action
    else link.setAttribute('href', card.getAttribute('href')!)
  }
  for (const heading of tiles.querySelectorAll<HTMLElement>('[data-brand]')) {
    const source = chiclets.querySelector('.mark-' + heading.dataset.brand)!
    const mark = source.cloneNode(true) as HTMLElement
    // Share Gemini's gradient with its category icon without duplicating SVG IDs.
    mark.querySelector('defs')?.remove()
    mark.setAttribute('aria-hidden', 'true')
    heading.prepend(mark)
  }

  // Share category icons and routes with partner shops, but build a single main storefront.
  template.getElementById('home')!.replaceChildren(tiles)
  const footer = document.createElement('template')
  footer.innerHTML = harborFooter
  template.querySelector('.footer')!.replaceWith(footer.content)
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
  const subscriptionOffers = props.offers.filter(p => p.product_id === 'chatgpt' && !p.delisted && !props.hidden.includes('chatgpt'))
  const tiers = catalogSubscriptionPlans(subscriptionOffers)
  one('.proto-note').hidden = !preview
  one('.surface').classList.toggle('home-polished', !props.detail)
  for (const node of all('[data-shop]')) node.textContent = props.name
  const { headline, description } = props.branding ?? {}
  const activity = one('.order-activity-slot')
  const anchor = one(chat ? '.membership' : '#home .chiclets')
  if (activity.previousElementSibling !== anchor) anchor.after(activity)
  if (props.partner) {
    one('.store-head').hidden = Boolean(chat && !headline && !description)
    const title = one('[data-headline]')
    title.textContent = headline || ''
    title.hidden = !headline
    one('[data-default-headline]').hidden = Boolean(headline)
    const intro = one('[data-description]')
    intro.textContent = description || ''
    intro.hidden = !description
    for (const node of all('[data-wechat]')) node.textContent = state.wechat
    one('[data-contact=wechat]').textContent = '微信 ' + (state.wechat || '—')
    one('[data-contact=qq]').textContent = 'QQ ' + (props.contacts?.qq || '—')
    one('[data-contact=wechat]').hidden = !state.wechat
    one('[data-contact=qq]').hidden = !props.contacts?.qq
    one('.wx button').textContent = state.wechat ? '复制微信号' : '联系支持'
    one('#service-protection').setAttribute('aria-label', '售后说明')
    const supportLink = one<HTMLAnchorElement>('.ask a')
    supportLink.firstChild!.textContent = state.wechat ? '复制客服微信 ' : '联系支持'
  }
  for (const link of all<HTMLAnchorElement>('[data-blog]')) {
    link.hidden = !props.blog
    if (props.blog) link.href = props.blog
  }
  const count = Number.isSafeInteger(props.completed) ? props.completed : undefined
  if (props.partner) {
    one('.trust').hidden = !chat
    one('.trust-head').hidden = count === undefined
    if (count !== undefined) {
      one('[data-count]').dataset.count = String(count)
      one('[data-count]').textContent = String(count)
      one('.count').setAttribute('aria-label', '累计开通成功 ' + count + ' 单')
    }
  } else {
    const subjects = [chat && 'ChatGPT 订阅', product('codex-credits') && 'Codex 点数'].filter(Boolean)
    one('#harbor-title').textContent = headline || '给你的 AI 充个电'
    one('[data-description]').textContent = description || (subjects.length ? subjects.join('与 ') + '服务' : '数字商品与服务')
    one('#t-trust').hidden = !chat || count === undefined
    one('[data-count]').textContent = count?.toLocaleString('zh-CN') ?? ''
  }
  for (const id of ['chatgpt','muse','codex']) {
    const visible = id === 'codex' ? product('codex-credits') || product('codex-sms') : product(id)
    one('#' + id).hidden = !visible
    const links = id === 'chatgpt' ? '[data-chatgpt-link], .fcols > div:first-child li:first-child' : '[data-jump="' + id + '"]'
    for (const el of all(links)) el.hidden = !visible
  }
  const deck = subscriptionDeck(tiers, props.partner)
  if (props.partner) {
    const plus = tiers[0]
    const pro = tiers.slice(1).filter(p => p.enabled && p.price !== null)
    const status = subscriptionSaleStatus(props.checkoutEnabled, tiers.some(p => p.enabled))
    one('#chatgpt .ctas .pill').textContent = status ? '查看套餐' : '选择套餐'
    const priceSummary = [
      plus.enabled ? 'Plus ' + state.prices.plus + ' / 月' : '',
      pro.length ? 'Pro ' + money(Math.min(...pro.map(p => p.price!)) * 100) + (pro.length > 1 ? ' / 月起' : ' / 月') : '',
    ].filter(Boolean)
    const summary = one('#chatgpt .fine')
    summary.toggleAttribute('data-prices', !status)
    summary.textContent = status || priceSummary.join('  ·  ')
    one('.plan-stage').classList.toggle('single-plan', deck.length === 1)
  }
  for (const tier of tiers) {
    const price = state.prices[tier.id] ?? '—'
    const tierStatus = subscriptionSaleStatus(props.checkoutEnabled, tier.enabled)
    const period = tierStatus ? '/月 · ' + tierStatus : '/月'
    const input = one<HTMLInputElement>('input[name=plan][value="' + tier.id + '"]')
    input.disabled = !tier.enabled
    const option = input.closest('label')!
    option.querySelector('.p')!.firstChild!.textContent = price
    option.querySelector('.p small')!.textContent = ' ' + period
    const shortcut = one(':is(.lineup,.harbor-plans) a[href$="#plan-' + tier.id + '"]')
    shortcut.toggleAttribute('data-unavailable', Boolean(tierStatus))
    const amount = shortcut.querySelector('em')!
    const layer = deck.indexOf(tier.id)
    option.hidden = props.partner ? layer < 0 : tier.price === null
    shortcut.hidden = tier.price === null
    if (!props.partner) {
      const unit = document.createElement('small')
      unit.textContent = '/月'
      amount.replaceChildren(price, unit)
      const label = shortcut.querySelector('strong')!
      label.textContent = tierStatus
      shortcut.setAttribute('aria-label', [tier.name, shortcut.querySelector('.plan-use')!.textContent, price + '/月', tierStatus || '选择套餐'].join('，'))
      continue
    }
    amount.textContent = price + '/月' + (tierStatus ? '\n' + tierStatus : '')
    const pass = one('[data-plan="' + tier.id + '"]')
    pass.toggleAttribute('data-unavailable', Boolean(tierStatus))
    const galleryPrice = pass.querySelector('.c-price')!
    galleryPrice.firstChild!.textContent = tierStatus || price
    galleryPrice.querySelector('small')!.textContent = tierStatus ? '' : '/月'
    pass.dataset.layer = String(layer)
    pass.hidden = layer < 0
    if (pass.hidden && pass.hasAttribute('data-preview')) {
      pass.removeAttribute('data-preview')
      one('.plan-stage').removeAttribute('data-previewing')
    }
  }
  for (const button of all<HTMLButtonElement>('[data-buy]')) button.disabled = !props.canBuy
  const offer = subscriptionOffers.find(p => p.id === props.selected)
  const selectedStatus = subscriptionSaleStatus(props.checkoutEnabled, Boolean(offer?.enabled))
  one('.bag [data-buy]').textContent = selectedStatus || '立即购买'
  const selectedName = tiers.find(tier => tier.id === props.selected)?.name
  one('.lnav [data-buy]').textContent = selectedStatus || (props.partner || !selectedName ? '购买' : '购买 ' + selectedName + ' →')
  const covered = subscriptionOffers.filter(p => p.supports_warranty !== false)
  const hasCoverage = Boolean(chat && covered.length)
  const selectedCovered = Boolean(offer && offer.supports_warranty !== false)
  const coverageLabel = tiers.every(tier => covered.some(p => p.id === tier.id))
    ? 'Plus / Pro' : covered.map(p => p.name).join(' / ')
  for (const label of all('[data-warranty-plans]')) label.textContent = coverageLabel
  if (props.partner) one('#ticket').hidden = !hasCoverage
  one('[data-warranty-covered]').hidden = !selectedCovered
  one('[data-warranty-excluded]').hidden = selectedCovered
  one('[data-warranty-footnote]').hidden = !(props.detail ? selectedCovered : hasCoverage)
  if (!selectedCovered) {
    one('.facts li:nth-child(3) b').textContent = '不支持订阅质保'
    one('.facts li:nth-child(3) span').textContent = '购买前请确认所选套餐的售后范围。'
  } else {
    one('.facts li:nth-child(3) b').innerHTML = props.partner ? '30 天质保<sup>1</sup>' : '30 天质保'
    one('.facts li:nth-child(3) span').textContent = '质保订阅本身，从充值成功时起算。'
  }
  one(props.partner ? '.tile-wide' : '.account-link').hidden = !product('gpt-plus')
  one('[data-account-price]').textContent = money(GPT_ACCOUNT_PRICE_CENTS)
  const credits = product('codex-credits'), sms = product('codex-sms')
  const [creditTile, smsTile] = all('.codex-item')
  creditTile.hidden = !credits
  smsTile.hidden = !sms
  if (props.partner) {
    one('#term').hidden = !credits
    one('#codex .sub').textContent = credits && sms ? '点数直充到账，接码可前往外站购买。'
      : credits ? '一次性点数包，充到你自己的账号。' : '本站接码缺货，可前往外站购买。'
  }
  one('.chiclet[data-jump=codex] small').textContent = credits && sms ? '点数 · 接码' : credits ? '点数' : '接码'
  const rows = creditTile.querySelector('.rows')!
  const muse = available('muse')
  const musePrice = one('#muse .fine')
  if (!props.partner) {
    one('[data-muse-note]').textContent = muse.length ? '自动交付' : '暂停售卖'
    for (const [target, plans] of [[rows, available('codex-credits')], [musePrice, muse]] as const) {
      if (!plans.length) {
        target.textContent = '暂停售卖'
        continue
      }
      const amount = document.createElement('strong')
      amount.textContent = money(plans[0].price_cents)
      target.replaceChildren(amount)
      if (plans.length > 1) {
        const from = document.createElement('small')
        from.textContent = '起'
        target.append(from)
      }
    }
  } else {
    const creditRows = document.createDocumentFragment()
    for (const plan of credits?.offers ?? []) {
      const li = document.createElement('li'), label = document.createElement('span'), amount = document.createElement('b')
      label.textContent = plan.name
      amount.textContent = plan.enabled ? money(plan.price_cents) : '暂停售卖'
      li.append(label, amount); creditRows.append(li)
    }
    rows.replaceChildren(creditRows)
    musePrice.textContent = muse.length ? money(muse[0].price_cents) + ' 起。' + muse.map(p => p.name.replace(/^Muse\s*/i,'').split(' · ')[0] + ' ' + money(p.price_cents)).join('，') + '。' : '暂停售卖'
    const gemini = product('gemini')
    one('#gemini').hidden = !gemini
    if (gemini) {
      const offer = available('gemini')[0] ?? gemini.offers[0]
      const status = subscriptionSaleStatus(props.checkoutEnabled, Boolean(offer.enabled))
      one('#gemini .fine').textContent = money(offer.price_cents) + (status ? ' · ' + status : '')
    }
    partnerTiles(root, products, props)
  }
}

export function StorefrontDesign(props: Props) {
  const host = useRef<HTMLDivElement>(null)
  const active = useRef<ReturnType<typeof startEffects> | null>(null)
  const [activitySlot] = useState(() => {
    const slot = document.createElement('div')
    slot.className = 'wrap order-activity-slot'
    return slot
  })
  const subscriptions = props.hidden.includes('chatgpt') ? [] : props.offers.filter(p => p.product_id === 'chatgpt' && !p.delisted)
  const prices = Object.fromEntries(subscriptions.map(p => [p.id, money(p.price_cents)]))
  const state = { ...props, prices, wechat: props.contacts?.wechat ?? '' }
  const latest = useRef({ props, state })
  useLayoutEffect(() => { latest.current = { props, state } })
  useLayoutEffect(() => {
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    const homeStyles = latest.current.props.partner ? [] : [simpleCss, harborMotion, serviceCss, productCss, subscriptionCss, harborMobile]
    style.textContent = [css, orderActivityCss, appleIdCss, mainShopCss, passCss, ...homeStyles].join('\n')
    const surface = document.createElement('div')
    surface.className = latest.current.props.partner ? 'surface partner-surface' : 'surface'
    // Only the checked-in template is parsed as markup. Store values are bound as text.
    const template = document.createElement('template')
    template.innerHTML = markup
    if (latest.current.props.partner) {
      template.content.querySelectorAll('[data-platform-only]').forEach(node => node.remove())
      template.content.querySelectorAll<HTMLElement>('[data-partner-label]').forEach(node => {
        node.textContent = node.dataset.partnerLabel!
      })
    } else {
      setupMainShop(template.content)
    }
    surface.append(template.content)
    root.replaceChildren(style, surface)
    surface.querySelector('#home .chiclets')!.after(activitySlot)
    bindLinks(root, latest.current.props)
    renderData(root, latest.current.props, latest.current.state)
    active.current = startEffects(root, () => latest.current.state)
    return () => { active.current?.dispose(); active.current = null; root.replaceChildren() }
  }, [activitySlot, props.partner])
  useLayoutEffect(() => {
    const { props: current, state: data } = latest.current
    renderData(host.current!.shadowRoot!, current, data)
    active.current?.repaint()
  }, [props.detail, props.offers, props.hidden, props.name, props.branding, props.contacts, props.completed, props.blog, props.selected, props.canBuy, props.checkoutEnabled, props.productOrder])
  useLayoutEffect(() => {
    const sales = host.current!.shadowRoot!.querySelector<HTMLElement>('[data-sales]')!
    sales.hidden = props.salesCount === undefined
    if (props.salesCount !== undefined) sales.querySelector('[data-sales-total]')!.textContent = props.salesCount.toLocaleString('zh-CN')
  }, [props.salesCount])
  useLayoutEffect(() => { active.current?.present() }, [props.detail])
  return <><div ref={host} id="storefront-design" />
    {!props.detail && createPortal(props.homeActivity, activitySlot)}
  </>
}
