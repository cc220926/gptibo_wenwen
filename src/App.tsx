import { retentionNotice, sessionNotice } from '../shared/privacy'
import { creditCostText, relatedReading, purchaseGuides } from '../shared/purchase-guides'
import './styles/watercolor.css'
import { observePurchaseButton } from './storefront-design/purchase-visibility'
import type { VerificationProof } from '@/lib/order-client'
import { syncPublicPageMetadata } from '@/lib/public-seo-metadata'
import { StorefrontDesign } from './storefront-design/StorefrontDesign'
import { ServiceProductPage } from '@/components/service-product'
import { isMuseOffer } from '../shared/service-presentation'
import { subscriptionHeading, publicProductForPath, publicProducts, type PublicOffer } from '../shared/public-storefront'
import { GPT_ACCOUNT_PRICE_CENTS, storefrontSalesMode } from '../shared/storefront-sales'
import { AssistedProductPage } from '@/components/assisted-product'
import { api, type CatalogPlan } from '@/lib/api'
import { useStorefrontI18n } from '@/lib/storefront-i18n'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronRight, Clock3, LifeBuoy, Monitor, Moon, Search, ShieldCheck, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { OrdersWorkspace } from '@/components/orders-workspace'
import { translateStorefront } from '@/lib/storefront-locale'
import { ShopBrand } from '@/components/shop-brand'
import { SupportContactsDialog } from '@/components/support-contacts'
import { announcementApplies } from '../shared/announcements'
import { AnnouncementDialog, StoreAnnouncement } from '@/components/announcement-dialog'
import { DeferredOrderDialogs } from '@/components/deferred-order-dialogs'
import { HomeGuidance, ProductCatalog } from '@/components/deferred-catalog'
import { LaunchInterestDialog, type InterestProduct } from '@/components/launch-interest-dialog'
import { PurchaseWorkspace } from '@/components/purchase-workspace'
import { DeferredRechargeGuide as RechargeGuide } from '@/components/deferred-recharge-guide'
import { PRODUCTS, UPCOMING_PRODUCTS, productPlans, productForPlan, readPage } from '@/lib/products'
import { resolvePurchasePlan, type PlanSelection } from '@/lib/purchase-plan'
import { confirmedOrderRefund, fullyRefunded, type OrderAction, type PlanId } from '@/lib/demo-orders'
import { appearanceKey, applyAppearance, readAppearancePreference, saveAppearancePreference } from '@/lib/appearance'
import { useScrollReveal } from '@/lib/use-scroll-reveal'
import { useStore } from '@/lib/use-store'
import { useCheckoutPresence } from '@/lib/use-checkout-presence'
import { CheckoutPresence } from '@/components/checkout-presence'
import { CustomerHistory } from '@/components/customer-history'
import { OrderActivity } from '@/components/order-activity'
import { canonicalStorefrontUrl, isClosedHomepage, storefrontHref, storefrontShopSlug } from '@/lib/storefront-routing'
import { trackVisitor } from '@/lib/visitor-tracking'
import { conversionOffer, conversionTracking, type ConversionAttempt, type WarmConversionKind } from '@/lib/conversion-tracking'
import { visiblePolling } from '@/lib/visible-polling'
import './App.css'
import './styles/motion.css'
import './styles/catalog-conversion.css'
import './styles/storefront-i18n.css'
import './styles/storefront-layout.css'
import { HomeNavigation } from './storefront-design/HomeNavigation'
import { ServiceInfo } from './storefront-design/ServiceInfo'
import { infoFromHash } from './storefront-design/service-info-content'
import './storefront-design/product-detail.css'
import './storefront-design/product-shell.css'

const faq = [
  ['Pro 20X 可以新开吗？', '可以。Pro 20X 支持新开与续费，Pro 50X 也支持新开和自动充值。'],
  ['如何完成充值？', '给自己的账号开通或续费 Plus / Pro，付款后需要在原订单提交该 ChatGPT 账号的完整 Session。充值进度可在「我的订单」查看。'],
  ['会更换我的 ChatGPT 账号吗？', '使用自己的账号开通或续费，无需购买共享账号。购买前请确认套餐适用范围。'],
  ['Session 是什么？', 'Session 是 ChatGPT 的登录凭据。充值服务用它访问你要充值的账号。'],
  ['充值没有成功，该怎么办？', '先在「我的订单」查看进度，按提示处理或申请售后。请求超时不代表充值失败，请勿重复下单。'],
  ['套餐价格是多少？', '当前价格以所选商店的套餐价格和订单确认金额为准。'],
]
const generalFaq = [
  ['如何购买？', '选择服务，再进入详情页选择套餐。下单需填写可接收邮件的邮箱，服务开放情况以商品详情为准。'],
  ['目前有哪些商品？', 'ChatGPT 提供 Plus、Pro 10X、Pro 20X、Pro 50X 四档订阅，Gemini Pro 提供 18 个月会员，多邻国提供 1 年会员，两者通过邮件发货；Gmail 提供美国个人白号，付款后自动邮件发货。Codex 点数支持直充，接码本站缺货，可前往外站购买。Claude 与 Grok 待上架，可登记上线提醒。'],
  ['在哪里查看结果？', '通过「我的订单」查看进度或继续服务。订单保存在服务器，也可通过下单邮箱验证找回。'],
  ['退款如何处理？', '在原订单申请售后，平台审核后安排退款。未交付或交付失败可申请全额退款，已完成订单按实际情况审核。'],
]
const mainStoreCatalogAnswer = 'ChatGPT 提供 Plus、Pro 10X、Pro 20X、Pro 50X 四档订阅；Gemini Pro 由人工交付，请联系支持；多邻国提供 1 年会员，通过邮件发货；Gmail 提供美国个人白号，付款后自动邮件发货。Codex 点数支持直充，接码本站缺货，可前往外站购买。Claude 与 Grok 待上架，可登记上线提醒。'
const creditSteps = [
  ['01', '选择点数', '选择套餐并核对购买说明。'],
  ['02', '完成付款', '使用订单内的支付二维码完成付款。'],
  ['03', '提交 Session 直充', '在原订单提交要充值账号的 Session，核对邮箱后等待到账。'],
]

function ReadingGuide({ path, offers = [], blog, partner, helpHref }: { path: string; offers?: readonly PublicOffer[]; blog?: string; partner?: boolean; helpHref?: string }) {
  const { t, locale } = useStorefrontI18n()
  const guide = purchaseGuides.get(path)
  if (!guide) return null
  const credits = path === '/product/codex-credits'
  const costs = credits ? creditCostText(offers, locale) : ''
  const links = partner ? guide.links.flatMap(([path, label]) => {
    if (!helpHref || !path.startsWith('/help/')) return []
    const url = new URL(helpHref, location.href)
    url.pathname += path.slice('/help/'.length)
    return [[url.pathname + url.search, label]]
  }) : [...guide.links, ...relatedReading(path, blog)]
  return <section className="purchase-reading"><h2>{t(guide.title)}</h2><p>{t(guide.text)}</p>
    <h2>{t(guide.detailTitle)}</h2><p>{t(guide.detail)}</p>{costs && <p>{costs}</p>}
    <p>{t(sessionNotice + retentionNotice)} <a href="/privacy">{t('隐私政策')}</a></p>
    {links.length > 0 && <p>{links.map(([href, label], i) => <span key={href}>{i > 0 && ' · '}<a href={href}>{t(label)}</a></span>)}</p>}
  </section>
}

// Keep only public editorial text and navigation. The initial offers may already be stale.
function CatalogUnavailable({ view, retry }: { view: HTMLElement; retry: () => void }) {
  const home = location.pathname === '/'
  const links = view.querySelectorAll<HTMLAnchorElement>('#more-products a, .storefront-startup-guide a')
  return <main className="storefront-startup" data-catalog-unavailable="">
    <a href="/">返回首页</a> · <a href="/orders">我的订单</a>
    <h1>{view.querySelector('h1')?.textContent}</h1>
    <p>{(home || purchaseGuides.has(location.pathname)) && view.querySelector('.storefront-startup-summary')?.textContent}</p>
    <div role="alert">暂时无法核实价格和库存，暂停下单。 <button type="button" onClick={retry}>重试</button></div>
    <nav aria-label="商品与指南">{Array.from(links, link => <p key={link.href}><a href={link.href}>{link.textContent}</a></p>)}</nav>
    <ReadingGuide path={location.pathname} />
    <a href="/help/order-recovery">找回订单</a> · <a href="/help/">购买指南</a> · <a href="/help/after-sales">售后与退款说明</a>
  </main>
}

function App() {
  const [page, setPage] = useState(readPage)
  const store = useStore(page)
  const [startup, setStartup] = useState(() => {
    const view = document.querySelector<HTMLElement>('#root > [data-storefront-startup]')
    if (!view) return null
    return {
      page: readPage({ pathname: location.pathname, search: location.search, hash: '' }),
      view,
    }
  })
  const publicPage = location.pathname === '/' || location.pathname.startsWith('/product/')
  const waiting = Boolean(startup && page === startup.page && !store.catalogReady && (!store.error || publicPage))
  const attachStartup = useCallback((host: HTMLDivElement | null) => {
    if (host && startup) host.append(startup.view)
  }, [startup])
  useEffect(() => {
    if (!waiting) return
    const sync = () => setPage(readPage())
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener('hashchange', sync) }
  }, [waiting])
  if (waiting && startup && store.error) return <CatalogUnavailable view={startup.view} retry={() => void store.refresh(true)} />
  if (waiting) return <div ref={attachStartup} />
  // Drop the read-only DOM once the interactive storefront takes over, or the visitor navigates away.
  if (startup) setStartup(null)
  return <Storefront page={page} setPage={setPage} store={store} />
}

function Storefront({ page, setPage, store }: { page: string; setPage: (page: string) => void; store: ReturnType<typeof useStore> }) {
  const { locale, setLocale, t } = useStorefrontI18n()
  const [appearance, setAppearance] = useState(readAppearancePreference)
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const dark = appearance ?? systemDark
  const headerRef = useRef<HTMLElement>(null)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [interest, setInterest] = useState<InterestProduct>()
  const [emailOpen, setEmailOpen] = useState(false)
  const [purchaseNoticeOpen, setPurchaseNoticeOpen] = useState(false)
  const [acceptedPlan, setAcceptedPlan] = useState<PlanId | null>(null)
  const [recoveryOpen, setRecoveryOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [selected, setSelected] = useState<PlanSelection>()
  const [planFragment, setPlanFragment] = useState(location.hash)
  const partnerSlug = store.partner?.slug
  const platformBrand = store.catalogReady && !store.partner
  const { publicSeo, publicHelp, scopedHelp, publicOrigin, publicBlog } = document.documentElement.dataset
  const helpReady = scopedHelp === 'true' || ((publicSeo === 'true' || publicHelp === 'true') && !store.partner)
  const helpHref = helpReady && publicOrigin === location.origin ? storefrontHref('help') : undefined
  // Main store only; the address comes from the server-rendered shell, never from source.
  const blogHref = publicSeo === 'true' && publicOrigin === location.origin && !store.partner && publicBlog && /^https:\/\/[a-z0-9.-]+\/$/i.test(publicBlog) ? publicBlog : undefined
  const showChatGPTActivity = store.catalogReady && !store.testingEnabled
  const marketingMetric = showChatGPTActivity ? store.marketingMetric : null
  const branding = store.partner ?? store.platformBranding
  const customName = store.partner ? store.partner.brandName || store.partner.name : store.platformBranding?.name
  const brandName = customName || (platformBrand ? 'GPTibo' : t('商店'))
  const brandLogo = branding?.logo || ''
  const pageTitle = branding?.pageTitle
  const description = branding?.description || t('AI 订阅、语言学习与工具服务，在这里按需选择。')
  useEffect(() => {
    // Indexable pages keep their server metadata until the public catalog is ready.
    if (publicOrigin !== location.origin || (publicSeo !== 'true' && publicHelp !== 'true')) {
      document.querySelector('meta[name="description"]')?.setAttribute('content', description)
      document.title = pageTitle || (platformBrand && !customName ? translateStorefront(locale, 'GPTibo · 会员订阅与工具服务') : brandName)
    }
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (icon) { icon.href = brandLogo || (platformBrand ? '/favicon.svg' : '/brands/shop.svg'); icon.type = brandLogo ? 'image/png' : 'image/svg+xml' }
  }, [brandName, platformBrand, brandLogo, locale, pageTitle, description, customName, publicOrigin, publicSeo, publicHelp])
  useEffect(() => {
    syncPublicPageMetadata(page, { plans: store.catalog, hiddenProductIds: store.hiddenProductIds, platformBranding: store.platformBranding, checkoutEnabled: store.checkoutEnabled }, pageTitle || brandName, description, store.catalogReady)
  }, [page, store.catalog, store.hiddenProductIds, store.platformBranding, store.checkoutEnabled, store.catalogReady, pageTitle, brandName, description])
  const { orders } = store
  const [activeId, setActiveId] = useState<string>()
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [conversionAttempt, setConversionAttempt] = useState<ConversionAttempt>()
  const [checkingOut, setCheckingOut] = useState(false)
  const [supportOpen, setSupportOpen] = useState(false)
  const [supportProduct, setSupportProduct] = useState<'gemini' | 'claude-api' | 'gpt-plus' | 'invoice' | null>(null)
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const product = PRODUCTS.find(p => page === 'product/' + p.id) ?? PRODUCTS[0]
  const partnerShop = Boolean(store.partner)
  const isDetail = page === 'product/' + product.id
  const partnerProduct = partnerShop && (page === 'product/chatgpt' || page === 'product/codex-credits')
  const plans = productPlans(product.id, store.catalog, selected)
  const scopedPlans = partnerProduct ? plans.filter(p => p.listed) : plans
  const productHidden = store.hiddenProductIds.includes(product.id) || !scopedPlans.length
  // Respect explicit credit-pack links without changing the default for unlinked visits.
  const creditLink = product.id === 'codex-credits' && planFragment.startsWith('#plan-')
  const preferAvailable = product.id === 'chatgpt' || partnerProduct || creditLink
  const plan = resolvePurchasePlan(plans, selected, product.defaultPlan, preferAvailable, planFragment)
  const unknownLink = planFragment.startsWith('#plan-') && !plans.some(p => '#plan-' + p.id === planFragment)
  const unavailablePlan = isDetail && preferAvailable && store.catalogReady && !productHidden && (!plan.listed || unknownLink)
  const showPurchase = isDetail && product.id !== 'codex-sms' && !productHidden && !unavailablePlan
  // Capture the first loaded choice before rendering the controls. Leaving the
  // product clears the choice for both in-app navigation and browser history.
  const keepSelection = (isDetail && selected?.id === plan.id) || (preferAvailable && store.catalogReady && showPurchase && plan.listed)
  if (keepSelection && (selected?.id !== plan.id || selected.price !== plan.price)) {
    setSelected({ id: plan.id, price: plan.price })
  } else if (!keepSelection && selected) {
    setSelected(undefined)
  }
  const canTrackConversion = store.catalogReady && !store.shopUnavailable && (!storefrontShopSlug(location.pathname) || Boolean(partnerSlug))
  const conversionScope = useMemo(() => ({ enabled: canTrackConversion, partner: partnerSlug, testing: store.testingEnabled }), [canTrackConversion, partnerSlug, store.testingEnabled])
  const selectPlan = (id: PlanId, manual = true) => {
    const next = scopedPlans.find(p => p.id === id)
    if (!next || (unavailablePlan && !next.enabled)) return
    if (manual && next.id !== plan.id && next.listed) {
      conversionTracking.event(conversionScope, { kind: 'plan', product: product.id, plan: next.id, cents: Math.round(next.price * 100) })
    }
    // A remount (e.g. after switching languages) replays explicit plan links.
    const linked = location.hash.slice(1).replace(/^plan-/, '')
    if (preferAvailable && linked !== id && (unavailablePlan || plans.some(p => p.id === linked))) {
      history.replaceState(history.state, '', '#plan-' + id)
      setPlanFragment(location.hash)
    }
    setSelected({ id: next.id, price: next.price })
  }
  const showChatgptSales = platformBrand && isDetail && product.id === 'chatgpt' && !productHidden && !store.testingEnabled && !store.shopUnavailable
  const [salesCount, setSalesCount] = useState<number>()
  useEffect(() => {
    if (!showChatgptSales) return
    const controller = new AbortController()
    const stop = visiblePolling(async () => {
      try {
        const { total } = await api<{ total: number | null }>('/api/chatgpt-sales', undefined, controller.signal)
        if (!controller.signal.aborted) setSalesCount(typeof total === 'number' && Number.isSafeInteger(total) && total >= 0 ? total : undefined)
      } catch {
        if (!controller.signal.aborted) setSalesCount(undefined)
      }
    }, 60_000)
    return () => { controller.abort(); stop(); setSalesCount(undefined) }
  }, [showChatgptSales])
  const browsingProducts = page === 'store' || page.startsWith('product/')
  const harborShop = store.catalogReady
  const greenShop = harborShop && browsingProducts
  const infoId = platformBrand && greenShop && page === 'store' ? infoFromHash(planFragment) : undefined
  const design = harborShop && !infoId && (page === 'store' || (page === 'product/chatgpt' && showPurchase))
  const harborHome = greenShop && page === 'store' && !infoId
  const mainShopHome = platformBrand && harborHome
  const hasMoreServices = platformBrand || UPCOMING_PRODUCTS.some(p => !store.hiddenProductIds.includes(p.id)) ||
    publicProducts({ plans: store.catalog, hiddenProductIds: store.hiddenProductIds }).some(p => !['chatgpt', 'codex-credits', 'codex-sms'].includes(p.id))
  const [rejectedQuote, setRejectedQuote] = useState<PlanSelection>()
  const [purchaseDraft, setPurchaseDraft] = useState<{ plan: PlanId; price: number; purchaseNote?: string; supportsWarranty?: boolean; productId?: string; productName?: string; planName?: string; deliveryType?: 'stock' | 'manual' | 'muse' }>(() => ({ plan: plan.id, price: plan.price }))
  const customId = page.startsWith('product/custom-') ? page.slice('product/'.length) : null
  const serviceProductId = page === 'product/muse' ? store.catalog.find(o => isMuseOffer(o) && !storefrontSalesMode(o))?.product_id ?? 'muse' : customId
  const infoProduct = infoId === 'gpt-plus' || infoId === 'codex-sms' ? 'product/' + infoId : page
  const listing = customId || infoProduct === 'product/gpt-plus' || infoProduct === 'product/codex-sms'
    ? publicProductForPath(publicProducts({ plans: store.catalog, hiddenProductIds: store.hiddenProductIds }), '/' + infoProduct)
    : undefined
  const productPath = listing?.path ?? '/' + infoProduct
  const salesMode = productPath === '/product/gpt-plus' ? 'contact' : productPath === '/product/codex-sms' ? 'external' : undefined
  const viewOffer = salesMode ? listing?.offers[0] : showPurchase && !infoId && plan.listed
    ? store.catalog.find(item => item.id === plan.id && item.product_id === product.id && !item.delisted) : undefined
  const lastProductView = useRef('')
  useEffect(() => {
    if (!browsingProducts || !conversionScope.enabled) { lastProductView.current = ''; return }
    if (!viewOffer) {
      lastProductView.current = ''
      conversionTracking.event(conversionScope, { kind: 'visit' })
      return
    }
    const view = conversionOffer(viewOffer)
    const key = `${partnerSlug ?? ''}:${productPath}:${view.plan ?? ''}:${view.cents ?? ''}`
    if (lastProductView.current === key) return
    lastProductView.current = key
    conversionTracking.event(conversionScope, { kind: 'product', ...view })
  }, [browsingProducts, conversionScope, partnerSlug, productPath, viewOffer])
  const canPreloadCheckout = store.ready && store.checkoutEnabled && !store.shopUnavailable && (
    (showPurchase && plan.enabled) || Boolean(serviceProductId && !store.hiddenProductIds.some(id => id === serviceProductId) &&
      store.catalog.some(p => p.product_id === serviceProductId && p.enabled && p.delivery_type && p.delivery_type !== 'legacy' && !p.delisted && !storefrontSalesMode(p))))
  const warmConversion = (kind: WarmConversionKind, ms?: number) => {
    conversionTracking.event(conversionScope, { kind, ms, ...(viewOffer ? conversionOffer(viewOffer) : { product: serviceProductId ?? undefined }) })
  }
  const beginServicePurchase = (offer: CatalogPlan, noticeRead: boolean) => {
    setConversionAttempt(conversionTracking.begin(conversionScope, conversionOffer(offer)))
    setPurchaseDraft({ plan: offer.id as PlanId, price: offer.price_cents / 100, purchaseNote: offer.purchase_note, supportsWarranty: true, productId: offer.product_id, productName: offer.product_name, planName: offer.name, deliveryType: offer.delivery_provider === 'muse' ? 'muse' : offer.delivery_type as 'stock' | 'manual' })
    setAcceptedPlan(noticeRead ? offer.id as PlanId : null)
    setEmailOpen(true)
    setPurchaseNoticeOpen(!noticeRead)
    setCheckoutOpen(true)
  }
  const isGmail = product.id === 'gmail'
  const isEmailProduct = product.id === 'gemini' || product.id === 'duolingo' || isGmail
  const isXGift = product.id === 'x-premium'
  const isCredits = product.id === 'codex-credits'
  const subscriptionFaq = faq.map(([question, answer]) => [question, question === '套餐价格是多少？' ? scopedPlans.map(p => `${p.name} ¥${p.price}／月`).join('，') + '。下单以所选商店的套餐价格和订单确认金额为准。' : answer])
  const activeOrder = orders.find(o => o.id === activeId)
  const presenceEnabled = store.ready && store.checkoutEnabled && !store.testingEnabled && !store.shopUnavailable && !store.hiddenProductIds.includes('chatgpt') && ((isDetail && product.id === 'chatgpt') || (checkoutOpen && productForPlan(emailOpen ? purchaseDraft.plan : activeOrder?.plan ?? purchaseDraft.plan).id === 'chatgpt'))
  const presenceOthers = useCheckoutPresence(presenceEnabled, checkingOut, partnerSlug)
  const storefrontDialogOpen = purchaseNoticeOpen || checkoutOpen || recoveryOpen || helpOpen || supportOpen ||
    noticeOpen || catalogOpen || Boolean(interest)
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('.mobile-purchase-bar')
    if (!bar) return
    // Reserve the actual height, including wrapping text and the safe-area inset.
    const update = () => document.body.style.setProperty('--mobile-purchase-bar-height', `${Math.ceil(bar.getBoundingClientRect().height)}px`)
    const observer = new ResizeObserver(update)
    observer.observe(bar)
    update()
    return () => { observer.disconnect(); document.body.style.removeProperty('--mobile-purchase-bar-height') }
  }, [design, isDetail, productHidden, store.shopUnavailable])
  // Phones only: hide the fixed bar while the in-page order summary button is on screen, so there is one buy button at a time.
  // The sticky header is excluded from the visible area, otherwise a button tucked under it would count as on screen.
  const [summaryInView, setSummaryInView] = useState(false)
  useEffect(() => {
    const cta = isDetail ? document.querySelector('.purchase-workspace .summary-cta') : null
    if (!cta) return
    const phone = window.matchMedia('(max-width:760px)')
    let stop: (() => void) | undefined
    const watch = () => {
      stop?.(); stop = undefined
      setSummaryInView(false)
      if (!phone.matches) return
      if (greenShop) {
        stop = observePurchaseButton(cta, setSummaryInView)
        return
      }
      const header = Math.ceil(document.querySelector('.site-header')?.getBoundingClientRect().height ?? 0)
      const observer = new IntersectionObserver(([entry]) => setSummaryInView(entry.isIntersecting), { rootMargin: `-${header}px 0px 0px 0px` })
      observer.observe(cta)
      stop = () => observer.disconnect()
    }
    const frame = requestAnimationFrame(watch)
    phone.addEventListener('change', watch)
    return () => { cancelAnimationFrame(frame); phone.removeEventListener('change', watch); stop?.(); setSummaryInView(false) }
  }, [design, isDetail, page, productHidden, store.shopUnavailable, showPurchase, greenShop])
  useEffect(() => applyAppearance(dark, { persist: false }), [dark])
  useEffect(() => {
    const preference = matchMedia('(prefers-color-scheme: dark)')
    const syncSystem = () => setSystemDark(preference.matches)
    const syncPreference = (event: StorageEvent) => {
      if (event.key === appearanceKey || event.key === null) setAppearance(readAppearancePreference())
    }
    preference.addEventListener('change', syncSystem)
    window.addEventListener('storage', syncPreference)
    return () => { preference.removeEventListener('change', syncSystem); window.removeEventListener('storage', syncPreference) }
  }, [])
  useLayoutEffect(() => {
    const header = headerRef.current
    if (!header) return
    const root = document.documentElement
    const sync = () => root.style.setProperty('--store-header-height', `${header.offsetHeight}px`)
    const observer = new ResizeObserver(sync)
    sync()
    observer.observe(header)
    return () => { observer.disconnect(); root.style.removeProperty('--store-header-height') }
  }, [store.shopUnavailable])
  const toggleAppearance = () => {
    saveAppearancePreference(!dark)
    setAppearance(!dark)
  }
  useScrollReveal(page)
  useEffect(() => {
    const normalize = () => {
      const canonical = canonicalStorefrontUrl()
      if (canonical !== null) history.replaceState(history.state, '', canonical)
    }
    normalize()
    const listener = () => {
      normalize()
      setCatalogOpen(false)
      // Plan-only history changes leave the product route unchanged.
      setPlanFragment(location.hash)
      if (location.hash.startsWith('#plan-')) setSelected(undefined)
      setPage(readPage())
    }
    window.addEventListener('hashchange', listener)
    window.addEventListener('popstate', listener)
    return () => { window.removeEventListener('hashchange', listener); window.removeEventListener('popstate', listener) }
  }, [setPage])
  useLayoutEffect(() => {
    // Reset the viewport before the storefront scrolls to a fragment on the next frame.
    window.scrollTo({ top: 0, behavior: 'instant' })
    if (!document.querySelector('[data-slot=dialog-content]')) document.getElementById('main-content')?.focus({ preventScroll: true })
  }, [page, infoId])
  useEffect(() => {
    if (store.ready && !store.shopUnavailable && (!location.pathname.startsWith('/r/') && !location.pathname.startsWith('/s/') || partnerSlug)) trackVisitor(location.pathname)
  }, [page, store.ready, store.shopUnavailable, partnerSlug])
  const navigate = (next: string, fragment = '') => {
    const href = storefrontHref(next) + fragment
    if (isClosedHomepage(new URL(href, location.href))) { location.assign(href); return }
    if (next === page && isDetail && fragment.startsWith('#plan-')) {
      const id = fragment.slice('#plan-'.length)
      const offer = store.catalog.find(item => item.id === id && item.product_id === product.id && !item.delisted)
      if (offer && offer.id !== plan.id) conversionTracking.event(conversionScope, { kind: 'plan', ...conversionOffer(offer) })
    }
    if (location.pathname + location.search + location.hash !== href) history.pushState(history.state, '', href)
    setPlanFragment(location.hash)
    if (fragment.startsWith('#plan-')) setSelected(undefined)
    setPage(next)
  }
  const help = () => {
    const section = isDetail ? document.getElementById('help') : null
    if (section) section.scrollIntoView({ behavior: 'auto' })
    else setHelpOpen(true)
  }
  const openSupport = () => { setSupportProduct(null); setSupportOpen(true); void store.refresh(true) }
  const openInvoice = () => { setSupportProduct('invoice'); setSupportOpen(true); void store.refresh(true) }
  const openAccountSupport = () => { setSupportProduct('gpt-plus'); setSupportOpen(true); void store.refresh(true) }
  const openGeminiSupport = () => { setSupportProduct('gemini'); setSupportOpen(true) }
  const openClaudeSupport = () => { setSupportProduct('claude-api'); setSupportOpen(true) }
  const beginPurchase = () => {
    if (!showPurchase || !plan.enabled) return
    setConversionAttempt(conversionTracking.begin(conversionScope, { product: product.id, plan: plan.id, cents: Math.round(plan.price * 100) }))
    setPurchaseDraft({ plan: plan.id, price: plan.price, purchaseNote: store.catalog.find(item => item.id === plan.id)?.purchase_note, supportsWarranty: store.catalog.find(item => item.id === plan.id)?.supports_warranty !== false })
    setAcceptedPlan(product.id === 'chatgpt' ? plan.id : null)
    setEmailOpen(true)
    setPurchaseNoticeOpen(product.id !== 'chatgpt')
    setCheckoutOpen(true)
  }
  // Preserve the current step until the popup finishes its exit transition.
  const changeCheckoutOpen = (open: boolean) => {
    if (!open) {
      conversionAttempt?.record('close')
      if (emailOpen && quoteWarning) void store.refresh(true)
    }
    setCheckoutOpen(open)
  }
  // Compare the original list price, never the coupon total or an existing order.
  const draftOffer = store.catalog.find(item => item.id === purchaseDraft.plan)
  if (rejectedQuote && store.catalog.some(item => item.id === rejectedQuote.id && item.price_cents !== Math.round(rejectedQuote.price * 100))) {
    setRejectedQuote(undefined)
  }
  const rejected = rejectedQuote?.id === purchaseDraft.plan && rejectedQuote.price === purchaseDraft.price
  const quoteWarning = !emailOpen || store.busy ? undefined
    : !draftOffer?.enabled || draftOffer.delisted || store.hiddenProductIds.some(id => id === draftOffer.product_id)
      ? '该规格已暂停销售，请返回选择其他规格。'
      : draftOffer.price_cents !== Math.round(purchaseDraft.price * 100)
        ? '最新标价为 ¥' + (draftOffer.price_cents / 100).toFixed(2) + '，请返回重新确认套餐和金额。'
        : rejected ? '原报价已失效，请刷新商品后重新确认。' : undefined
  const create = async (email: string, username?: string, preflightToken?: string, paymentMethod?: string, expectedFeeBps?: number, proof?: VerificationProof, couponCode?: string, couponPrice?: number) => {
    if (quoteWarning || store.busy) return
    if (acceptedPlan !== purchaseDraft.plan) { setPurchaseNoticeOpen(true); return }
    conversionAttempt?.record('submit')
    const order = await store.create(purchaseDraft.plan, couponPrice ?? purchaseDraft.price, email, username, preflightToken, paymentMethod, expectedFeeBps, proof, purchaseDraft.supportsWarranty, couponCode, conversionAttempt?.headers)
    if (order === 'price-changed') {
      // Keep the rejected quote blocked across dismiss/reopen while the catalog catches up.
      setRejectedQuote({ id: purchaseDraft.plan, price: purchaseDraft.price })
      void store.refresh(true)
      return
    }
    if (order) { setEmailOpen(false); setActiveId(order.id); setCheckoutOpen(true) }
  }
  const onAction = (id: string, action: OrderAction) => { void store.action(id, action) }
  const filtered = orders.filter(o => o.id.toLowerCase().includes(query.toLowerCase().trim()) && (filter === 'all' || (filter === 'refund' ? Boolean(o.refundHold || confirmedOrderRefund(o)) : filter === 'active' ? ['pending', 'session', 'processing', 'failed'].includes(o.status) && !fullyRefunded(o) : o.status === 'success' && !fullyRefunded(o))))
  // Mobile bar: the short "N orders" metric fits under the plan line; the longer live-visitor note keeps its own row.
  const barMetric = platformBrand && !store.testingEnabled ? store.marketingMetric : null
  const barPresence = <CheckoutPresence others={presenceOthers} metric={barMetric} compact />
  if (store.shopUnavailable) return <main className="empty-orders page-width"><div className="brand footer-brand"><ShopBrand name={t('商店')} /></div><h1>{t('这间商店暂不可用')}</h1><p>{t('推广链接可能有误，或代理已暂停服务。已有订单仍可在平台查询。')}</p><div className="unavailable-shop-links"><a href="/">{t('返回平台商店')}<ArrowRight size={15} /></a><a href="/orders">{t('查询已有订单')}<ArrowRight size={15} /></a></div></main>
  const homeActivity = page === 'store' && store.catalogReady && store.checkoutEnabled && !store.testingEnabled
    ? <OrderActivity key={partnerSlug ?? 'platform'} partner={partnerSlug} />
    : null
  const designAction = (action: string) => {
    if (action.startsWith('interest:')) {
      const item = UPCOMING_PRODUCTS.find(p => p.id === action.slice('interest:'.length))
      if (item) setInterest(item)
      return
    }
    switch (action) {
      case 'orders': navigate('orders'); break
      case 'recover': setRecoveryOpen(true); break
      case 'notice': setNoticeOpen(true); break
      case 'support': openSupport(); break
      case 'invoice': openInvoice(); break
      case 'account-support': openAccountSupport(); break
      case 'claude-api': openClaudeSupport(); break
      case 'help': setHelpOpen(true); break
    }
  }
  const serviceInfo = infoId ?? (salesMode === 'contact' ? 'gpt-plus' : salesMode === 'external' ? 'codex-sms' : undefined)
  return <div data-harbor={harborShop || undefined} className={'store-layout store-polished' + (greenShop ? ' shop-home' : '') + (greenShop && !harborHome ? ' shop-detail' : '') + (harborHome ? ' harbor-home' : '')}>
    <a href="#main-content" className="skip-link" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus() }}>{t('跳转至内容')}</a>
    <header ref={headerRef} className={harborShop ? 'site-header shop-header' : 'site-header'}><div className="header-inner">
      <button className="brand" data-show-logo={partnerShop && Boolean(brandLogo) || undefined} onClick={() => navigate('store')} aria-label={brandName + (locale === 'en' ? ' home' : ' 首页')}><ShopBrand name={platformBrand && !customName ? undefined : brandName} logo={brandLogo} platform={platformBrand} pending={!store.catalogReady && !store.error} /></button>
      {harborShop ? <HomeNavigation
        goHome={harborHome ? undefined : id => navigate('store', '#' + id)}
        hasMore={hasMoreServices}
        hasCodex={store.catalog.some(item => !item.delisted && (item.product_id === 'codex-credits' || item.product_id === 'codex-sms') && !store.hiddenProductIds.includes(item.product_id))}
        helpHref={helpHref} blogHref={blogHref} orders={orders.length} dark={dark}
        hasPlans={!store.hiddenProductIds.includes('chatgpt') && store.catalog.some(p => p.product_id === 'chatgpt' && !p.delisted)}
        onSupport={openSupport} onHelp={() => setHelpOpen(true)} onSearch={() => setCatalogOpen(true)}
        onOrders={() => navigate('orders')} onTheme={toggleAppearance} onLanguage={() => setLocale(locale === 'en' ? 'zh-CN' : 'en')}
      /> : <>
      <nav aria-label={t('主导航')}><button aria-current={page === 'store' ? 'page' : browsingProducts ? 'location' : undefined} className={browsingProducts ? 'nav-link selected' : 'nav-link'} onClick={() => navigate('store')}>{t('全部商品')}</button><button aria-current={page === 'orders' ? 'page' : undefined} className={page === 'orders' ? 'nav-link selected' : 'nav-link'} onClick={() => navigate('orders')}>{t('我的订单')}{orders.length > 0 && <span className="nav-count">{orders.length}</span>}</button>{helpHref
        ? <a className="nav-link help-nav" href={helpHref}>{t('帮助中心')}</a>
        : <button type="button" className="nav-link help-nav" onClick={() => setHelpOpen(true)}>{t('帮助中心')}</button>}
        {blogHref && <a className="nav-link help-nav" href={blogHref}>{t('教程笔记')}</a>}
      </nav>
      <div className="header-actions"><Button variant="ghost" size="icon" className="header-search" aria-label={t('搜索商品')} aria-haspopup="dialog" aria-expanded={catalogOpen} onClick={() => setCatalogOpen(true)}><Search size={18} /></Button><Button variant="ghost" className="language-button" lang={locale === 'en' ? 'zh-CN' : 'en'} aria-label={locale === 'en' ? '切换为简体中文' : 'Switch to English'} onClick={() => setLocale(locale === 'en' ? 'zh-CN' : 'en')}>{locale === 'en' ? '中文' : 'EN'}</Button><Button variant="ghost" size="icon" className="theme-button" aria-label={t(dark ? '切换亮色模式' : '切换暗色模式')} onClick={toggleAppearance}>{dark ? <Sun size={18} /> : <Moon size={18} />}</Button><span className="header-divider" /><Button variant="ghost" className="support-button" aria-label={t('联系支持')} aria-haspopup="dialog" aria-expanded={supportOpen} onClick={openSupport}><LifeBuoy data-icon="inline-start" /><span>{t('联系支持')}</span></Button></div>
      </>}
    </div></header>
    {design ? <div id="main-content" tabIndex={-1}>
      {store.error && <div className="storage-warning" role="alert">{store.error} <Button onClick={() => void store.refresh()}>重试</Button></div>}
      <StorefrontDesign detail={isDetail} partner={partnerShop} productOrder={store.productOrder} helpHref={helpHref} checkoutEnabled={store.checkoutEnabled} offers={store.catalog} hidden={store.hiddenProductIds} selected={isDetail ? plan.id : 'plus'} canBuy={store.ready && !store.busy && store.checkoutEnabled && plan.enabled && !productHidden} name={brandName} branding={branding} completed={platformBrand && !store.testingEnabled ? store.completedOrdersByProduct.chatgpt : undefined} blog={blogHref} homeActivity={homeActivity} salesCount={showChatgptSales ? salesCount : undefined} navigate={navigate} select={selectPlan} buy={beginPurchase} action={designAction} />
    </div> : <>
    <main id="main-content" tabIndex={-1}>
      {store.error && <div className="storage-warning" role="alert">{t(store.error)} <Button variant="ghost" onClick={() => void store.refresh()}>{t('重试')}</Button></div>}
      {greenShop && serviceInfo && (!salesMode || listing) ? (
        <ServiceInfo id={serviceInfo} onOrders={() => navigate('orders')} onContact={serviceInfo === 'gpt-plus' ? openAccountSupport : serviceInfo === 'gemini-pro' ? openGeminiSupport : openClaudeSupport} />
      ) : salesMode ? (
          <AssistedProductPage mode={salesMode} listed={Boolean(listing)} ready={store.catalogReady} onNavigate={navigate} onContact={openAccountSupport} />
      ) : page === 'store' ? <><section className="store-intro page-width reveal-in">
        <div><h1>{branding?.headline || t('找到适合你的服务。')}</h1><p>{description}</p></div>
        <div className="store-intro-support"><Button variant="ghost" onClick={() => navigate('orders')}><Clock3 size={15} />{t('继续我的订单')}<ArrowRight size={14} /></Button></div>
        </section>
        <div className="page-width order-activity-slot">{homeActivity}</div>
        {/* The interactive home replaces this fallback when the catalog is ready. */}
        {(store.catalogReady || store.error) && <>
          <HomeGuidance offers={store.catalog} helpHref={helpHref} onOrders={() => navigate('orders')} onSupport={openSupport} />
          <ProductCatalog onlyCatalogOffers={partnerShop} checkoutEnabled={store.checkoutEnabled} catalogReady={store.catalogReady} error={store.error} hiddenProductIds={store.hiddenProductIds} productOrder={store.productOrder} offers={store.catalog} onHelp={help} onOrders={() => navigate('orders')} onNavigate={navigate} onAccountContact={openAccountSupport} onGeminiContact={platformBrand ? openGeminiSupport : undefined} onClaudeContact={platformBrand ? openClaudeSupport : undefined} />
        </>}
      </> : serviceProductId ? <ServiceProductPage green={greenShop} key={serviceProductId} productId={serviceProductId} offers={store.hiddenProductIds.some(id => id === serviceProductId) ? [] : store.catalog} ready={store.catalogReady} busy={store.busy} checkoutEnabled={store.checkoutEnabled} conversionScope={conversionScope} onBuy={beginServicePurchase} onNavigate={navigate} onSupport={openSupport} /> : unavailablePlan ? (
          <section className="empty-orders unavailable-plan page-width" aria-labelledby="unavailable-title">
            <h1 id="unavailable-title" aria-live="polite">{t('该套餐已下架')}</h1>
            {!unknownLink && <p>{plan.name}{selected?.id === plan.id && <> · {t('上次报价')} ¥{selected.price}</>}</p>}
            <p>{t('请重新选择套餐。')}</p>
            <div>
              {scopedPlans.filter(p => p.listed).map(p =>
                <Button key={p.id} variant="outline" disabled={!p.enabled} onClick={() => selectPlan(p.id)}>
                  {p.name} · {p.enabled ? '¥' + p.price : t('暂停售卖')}
                </Button>)}
            </div>
            <Button variant="ghost" onClick={() => navigate('store')}>{t('返回商店')}</Button>
          </section>
        ) : isDetail && productHidden ? <section className="empty-orders page-width"><h1>{t('该商品已下架')}</h1><p>{t('商店暂不销售此商品，已有订单可在「我的订单」中继续处理。')}</p><Button onClick={() => navigate('store')}>{t('返回商店')}</Button></section> : isDetail ? <>
        <section className={greenShop ? 'detail-crumb-wrap' : 'detail-intro page-width reveal-in'}><nav className={greenShop ? 'detail-crumb' : 'product-breadcrumb'} aria-label={t('当前位置')}><a href={storefrontHref('store')} onClick={event => { if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); navigate('store') }}>{t(greenShop ? '首页' : '全部商品')}</a><ChevronRight size={13} /><span aria-current="page">{t(product.name)}</span></nav>{product.id === 'chatgpt' && <h1 className="sr-only">{t(platformBrand ? subscriptionHeading : product.name)}</h1>}{showChatgptSales && salesCount !== undefined && <p className="chatgpt-sales-count">{locale === 'en' ? 'Total orders' : '累计成交'} <strong>{salesCount.toLocaleString(locale)}</strong>{locale === 'en' ? '' : ' 单'}</p>}</section>
        {product.id === 'chatgpt' && showChatGPTActivity && <CustomerHistory key={partnerSlug} partner={partnerSlug} />}
        <PurchaseWorkspace green={greenShop} mainProductPage={platformBrand} marketingMetric={product.id === 'chatgpt' ? marketingMetric : null} presenceOthers={product.id === 'chatgpt' ? presenceOthers : null} product={product} plans={scopedPlans} plan={plan} selected={plan.id} store={store} setSelected={selectPlan} beginPurchase={beginPurchase} help={help} onGuide={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'auto' })} />
        {greenShop && isCredits ? <section className="shop-product">
          <section className="detail-process" id="how-it-works" aria-labelledby="credits-process-title">
            <h2 id="credits-process-title">{t('点数直充流程')}</h2>
            <ol>{creditSteps.map(([n, title, text]) => <li key={n}><h3>{t(title)}</h3><p>{t(text)}</p></li>)}</ol>
          </section>
        </section> : isCredits ? <section className="delivery-guide page-width" id="how-it-works" aria-label="点数直充流程">{creditSteps.map(([n, title, text]) => <article key={n}><small>{n} / 点数直充</small><h3>{t(title)}</h3><p>{t(text)}</p></article>)}</section> : isXGift ? <section className="delivery-guide page-width" id="how-it-works" aria-label="充值流程">{[['01', '填写用户名', '输入 @ 用户名，验证账号。'], ['02', '确认账号并付款', '确认账号，通过支付宝付款。'], ['03', '等待到账', '自动处理，进度随时可查。']].map(([n, title, text]) => <article key={n}><small>{n} / 账号充值</small><h3>{t(title)}</h3><p>{t(text)}</p></article>)}</section> : isEmailProduct ? <section className="delivery-guide page-width" id="how-it-works" aria-label="邮件交付流程">{[['01', isGmail ? '选择账号并付款' : '选择会员并付款', '填写能够正常接收邮件的邮箱，核对购买说明后完成支付。'], ['02', isGmail ? '付款后自动发货' : '等待工作人员发货', product.method + '，发货状态会同步到原订单。'], ['03', isGmail ? '查收资料，登录账号' : '查看邮件，完成领取', isGmail ? '在购买当天按邮件说明首次登录，遇到问题及时通过原订单联系支持。' : '按邮件中的说明领取或兑换，遇到问题可通过原订单联系支持。']].map(([n, title, text]) => <article key={n}><small>{n} / 邮件交付</small><h3>{t(title)}</h3><p>{t(text)}</p></article>)}</section> : <RechargeGuide offers={store.catalog} />}
        {isCredits && <div className="page-width"><ReadingGuide path="/product/codex-credits" partner={partnerShop} helpHref={helpHref} offers={store.checkoutEnabled ? store.catalog : []} blog={blogHref} /></div>}
        <section data-scroll-reveal className="faq-section page-width" id="help"><div className="faq-heading"><span className="section-kicker">{t('你可能想知道')}</span><h2>{greenShop ? t('常见问题') : <>一些问题，<br />提前说清楚。</>}</h2><button className="text-button" onClick={openSupport}>{t('还有疑问？联系支持')} <ArrowRight size={15} /></button></div><Accordion className="faq-list">{(isCredits ? [['如何领取点数？', '本站采用账号直充，不发放兑换码。付款后在原订单提交要充值账号的完整 ChatGPT Session JSON，核对目标邮箱后充值到账。这是一次性点数包，不是月度订阅。'], ['需要提供账号密码吗？', '不需要账号密码，只需在原订单提交 Session。请勿把 Session 发给客服或其他人。'], ['付款后一直没到账怎么办？', '先确认已在原订单提交 Session，再刷新订单查看充值结果。等待或超时不要重复付款；仍未到账可通过原订单联系支持。']] : isXGift ? [['需要提供密码吗？', '只需接收账号的 X 用户名，不需要密码或 Cookie。'], ['我的账号可以用吗？', '下单前会验证账号，以检测结果为准。'], ['付款后怎么查看结果？', '在原订单查看进度，处理完成后前往 X 核对到账；有疑问可联系支持。']] : isEmailProduct ? [['如何发货？', isGmail ? '付款确认后，账号资料与使用说明自动发送到下单邮箱，可在原订单查看发货进度。' : '付款后由工作人员处理，发货内容与领取说明发送到下单邮箱。发货进度可在原订单查看。'], ['需要提交账号密码吗？', isGmail ? '不需要提供账号密码或 Session。收到邮件后按资料登录，勿将账号或验证密钥转发给他人。' : '下单不需要提供账号密码或 Session。收到邮件后，按领取链接或兑换说明操作。'], ['没有收到邮件怎么办？', '请先确认订单是否已发货，再检查收件箱和垃圾邮件；仍未找到可通过原订单联系支持。']] : subscriptionFaq).map(([q, a], i) => <AccordionItem key={q} value={`faq-${i}`}><AccordionTrigger>{t(q)}</AccordionTrigger><AccordionContent>{t(a)}</AccordionContent></AccordionItem>)}</Accordion></section>
      </> : page === 'orders' ? <OrdersWorkspace
        orders={orders} filtered={filtered} ready={store.ready} testingEnabled={store.testingEnabled} recoveryEmail={store.recoveryEmail}
        query={query} filter={filter} onQuery={setQuery} onFilter={setFilter}
        onInvoice={platformBrand && harborShop ? openInvoice : undefined} onSupport={harborShop ? openSupport : undefined}
        onRecover={() => setRecoveryOpen(true)} onBrowse={() => navigate('store')}
        onOpen={id => { setConversionAttempt(undefined); setEmailOpen(false); setActiveId(id); setCheckoutOpen(true) }}
      /> : <section className="empty-orders page-width"><h1>未找到这个商品</h1><p>返回商品列表，查看当前可用的服务。</p><Button onClick={() => navigate('store')}>查看全部商品</Button></section>}
    </main>
    {showPurchase && <div className={summaryInView ? 'mobile-purchase-bar is-covered' : 'mobile-purchase-bar'} inert={summaryInView || undefined}><div><strong>¥{Math.floor(plan.price)}<small>.{plan.price.toFixed(2).split('.')[1]}</small></strong><span>{t(product.name)} {t(plan.name)} · {t(plan.renewalOnly ? '仅续费' : isCredits ? '一次性点数' : isEmailProduct ? '一次购买' : isXGift ? '一次购买' : '按月订阅')}</span>{product.id === 'chatgpt' && barMetric?.enabled && barPresence}</div><Button disabled={store.busy || !store.ready || !plan.enabled || !store.checkoutEnabled} onClick={beginPurchase}>{t(!store.ready ? '读取中' : !plan.enabled ? '暂停售卖' : !store.checkoutEnabled ? '暂未开放' : plan.renewalOnly ? '立即续费' : '立即购买')} <ArrowRight size={15} /></Button>{product.id === 'chatgpt' && !barMetric?.enabled && barPresence}</div>}
    </>}
    {!design && <footer className="site-footer page-width"><div className="footer-top"><div className="brand footer-brand"><ShopBrand name={platformBrand && !customName ? undefined : brandName} logo={brandLogo} platform={platformBrand} pending={!store.catalogReady && !store.error} /></div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} {brandName} · {t('独立服务商')}</span><div>{helpHref && <a href={helpHref}>{t('购买指南')}</a>}{platformBrand && helpHref && <a href="/pricing">{t('价格表')}</a>}{blogHref && <a href={blogHref}>{t('教程笔记')}</a>}<a href="/privacy">{t('隐私政策')}</a><button onClick={() => setNoticeOpen(true)}>{t('服务须知')}</button><button onClick={openSupport}>{t('联系支持')}</button><button className="footer-language" lang={locale === 'en' ? 'zh-CN' : 'en'} aria-label={locale === 'en' ? '切换为简体中文' : 'Switch to English'} onClick={() => setLocale(locale === 'en' ? 'zh-CN' : 'en')}>{locale === 'en' ? '简体中文' : 'English'}</button></div></div></footer>}
    <Dialog open={catalogOpen} onOpenChange={setCatalogOpen}><DialogContent className="design-catalog-dialog storefront-catalog-sheet" initialFocus={() => document.querySelector<HTMLInputElement>('.design-catalog-dialog .store-search input')}>
        <DialogHeader><DialogTitle>{t('搜索商品')}</DialogTitle><DialogDescription>{t('输入商品名称或按品类筛选。')}</DialogDescription></DialogHeader>
        <ProductCatalog showAppleId={platformBrand} polishedLayout searchView onlyCatalogOffers={partnerShop} checkoutEnabled={store.checkoutEnabled} catalogReady={store.catalogReady} error={store.error} hiddenProductIds={store.hiddenProductIds} productOrder={store.productOrder} offers={store.catalog} onHelp={() => { setCatalogOpen(false); setHelpOpen(true) }} onOrders={() => { setCatalogOpen(false); navigate('orders') }} onNavigate={next => { setCatalogOpen(false); navigate(next) }} onAccountContact={() => { setCatalogOpen(false); openAccountSupport() }} onGeminiContact={platformBrand ? () => { setCatalogOpen(false); openGeminiSupport() } : undefined} onClaudeContact={platformBrand ? () => { setCatalogOpen(false); openClaudeSupport() } : undefined} />
      </DialogContent></Dialog>
    <Dialog open={helpOpen} onOpenChange={setHelpOpen}><DialogContent data-storefront-polished="true" className="info-dialog catalog-help motion-dialog"><DialogHeader><DialogTitle>{t('购买帮助')}</DialogTitle><DialogDescription>{t('先选择商品，再查看对应套餐和服务流程。')}</DialogDescription></DialogHeader><Accordion className="faq-list">{generalFaq.filter(([q]) => !partnerShop || q !== "目前有哪些商品？").map(([q, a], i) => <AccordionItem key={t(q)} value={`general-${i}`}><AccordionTrigger>{t(q)}</AccordionTrigger><AccordionContent>{t(platformBrand && q === '目前有哪些商品？' ? mainStoreCatalogAnswer : a)}</AccordionContent></AccordionItem>)}</Accordion></DialogContent></Dialog>
    {interest && <LaunchInterestDialog product={interest} open onOpenChange={open => { if (!open) setInterest(undefined) }} />}
    <DeferredOrderDialogs preload={canPreloadCheckout} onWarm={warmConversion}
      recovery={{ polishedLayout: true, open: recoveryOpen, onClose: () => setRecoveryOpen(false), onUpdated: () => void store.refresh(true) }}
      purchase={{ polishedLayout: true, watercolor: harborShop, contacts: store.supportContacts, conversionAttempt, marketingMetric, presenceOthers, onPresenceActivityChange: setCheckingOut,
        couponAvailable: draftOffer?.has_coupons === true, quoteWarning,
        shopSlug: store.partner?.slug,
        notice: purchaseNoticeOpen && !quoteWarning ? { purchaseNote: purchaseDraft.purchaseNote, supportsWarranty: purchaseDraft.supportsWarranty, onContinue: () => { setAcceptedPlan(purchaseDraft.plan); setPurchaseNoticeOpen(false) } } : undefined,
        purchaseNote: purchaseDraft.purchaseNote, supportsWarranty: purchaseDraft.supportsWarranty,
        paymentMethods: store.paymentMethods, onOrderUpdated: store.acceptOrder, testingEnabled: store.testingEnabled,
        emailMode: emailOpen, draft: purchaseDraft, initialEmail: store.recoveryEmail, onSubmitEmail: create,
        pendingAction: store.pendingAction?.id === activeId ? store.pendingAction?.action : undefined,
        onUpdated: () => void store.refresh(true), busy: store.busy, error: store.error, order: activeOrder,
        open: checkoutOpen, onOpenChange: changeCheckoutOpen, onCloseComplete: () => setPurchaseNoticeOpen(false),
        onAction, onOrders: () => { changeCheckoutOpen(false); navigate('orders') } }}
    />
    <SupportContactsDialog polishedLayout watercolor={harborShop} invoice={supportProduct === 'invoice'} open={supportOpen} onOpenChange={setSupportOpen} contacts={store.supportContacts} name={brandName} description={supportProduct === 'gpt-plus' ? t('ChatGPT Plus 成品号 · ¥{price} / 1 个月。请联系客服购买，由客服人工发货。', { price: GPT_ACCOUNT_PRICE_CENTS / 100 }) : supportProduct === 'gemini' ? t('Gemini Pro 由人工交付，不支持站内下单。请联系客服确认套餐与交付方式。') : supportProduct === 'claude-api' ? t('Claude API 的套餐、价格与接入方式，请联系客服确认。') : undefined} error={store.error} onHelp={help} onRetry={() => void store.refresh(true)} />
    <StoreAnnouncement announcement={store.announcement} shop={partnerSlug ?? (platformBrand ? '@platform' : undefined)} page={isDetail ? page : page === 'store' ? 'store' : 'orders'} blocked={mainShopHome || Boolean(infoId) || store.shopUnavailable || storefrontDialogOpen} />
    {mainShopHome && store.announcement && announcementApplies(store.announcement, 'store') ?
      <AnnouncementDialog announcement={store.announcement} open={noticeOpen} onClose={() => setNoticeOpen(false)} /> :
      <Dialog open={noticeOpen} onOpenChange={setNoticeOpen}><DialogContent className="info-dialog motion-dialog"><DialogHeader><DialogTitle>{t('购买前，先了解。')}</DialogTitle><DialogDescription>{brandName} · {t('服务须知')}</DialogDescription></DialogHeader><ul className="notice-list"><li><Check />{t('选择所需服务，确认套餐、金额与适用范围。Pro 20X 支持新开与续费，Pro 50X 支持新开与自动充值。')}</li><li><ShieldCheck />{t('下单需填写可接收邮件的邮箱，付款与服务进度以订单记录为准。')}</li><li><Monitor />{t('订单可通过邮箱验证跨设备找回。遇到问题，请在原订单申请售后。')}</li></ul><Button onClick={() => setNoticeOpen(false)}>{t('了解了')}</Button></DialogContent></Dialog>}
  </div>
}
export default App
