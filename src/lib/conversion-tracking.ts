import { socialPlatforms, socialTag, type SocialPlatform, type SocialTag } from '../../shared/social-attribution.ts'
import { conversionSources, type ConversionEvent, type ConversionKind, type ConversionSource } from '../../shared/conversion.ts'
import { campaignSource } from '../../shared/github-source.ts'
import { storefrontSalesMode } from '../../shared/storefront-sales.ts'

type ConversionBrowser = {
  addEventListener: Window['addEventListener']
  document: Pick<Document, 'referrer'>
  location: Pick<Location, 'href' | 'hostname'>
  navigator: Pick<Navigator, 'doNotTrack' | 'webdriver'> & { globalPrivacyControl?: boolean }
  localStorage: Pick<Storage, 'getItem'>
  sessionStorage: Pick<Storage, 'getItem' | 'setItem'>
  crypto: Pick<Crypto, 'randomUUID'>
  fetch: (path: string, init: RequestInit) => Promise<Response>
}

export type ConversionScope = { enabled: boolean; testing: boolean; partner?: string }
export type ConversionProduct = Pick<ConversionEvent, 'product' | 'plan' | 'cents'>
export type WarmConversionKind = Extract<ConversionKind, 'warm_start' | 'warm_ok' | 'warm_error'>
type EventFields = Pick<ConversionEvent, 'round' | 'provider' | 'ms'>
type ClientEvent = Omit<ConversionEvent, 'id' | 'attempt'>
type Visit = { visit: string; source: ConversionSource; social?: SocialTag; lastSeen: number }
type Batch = Pick<Visit, 'visit' | 'source' | 'social'> & { partner?: string; events: ConversionEvent[] }

export type ConversionAttempt = {
  record: (kind: ConversionKind, fields?: EventFields) => void
  round: () => number
  readonly headers: { 'X-Conversion-Visit': string; 'X-Conversion-Attempt': string } | undefined
}

export function conversionOffer(offer: { product_id: string; id: string; price_cents: number; supply_kind?: string | null }): ConversionProduct {
  // The SMS page only shows an external purchase link, not the supplier SKU or price.
  if (storefrontSalesMode(offer) === 'external') return { product: 'codex-sms' }
  return { product: offer.product_id, plan: offer.id, cents: offer.price_cents }
}

const idleTimeout = 30 * 60_000
const batchSize = 20
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const catalogId = /^[a-z0-9][a-z0-9_-]{0,95}$/i
const isIntegerWithin = (value: number | undefined, min: number, max: number) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max

function knownSource(value: string): ConversionSource | undefined {
  const label = value.toLowerCase()
  const is = (domain: string) => label === domain || label.endsWith('.' + domain)
  if (label === 'bing' || is('bing.com')) return 'bing'
  if (label === 'google' || /^(?:www\.)?google\.(?:com|com\.hk|co\.jp|co\.uk|com\.tw|com\.sg|ca|de|fr)$/.test(label)) return 'google'
  if (label === 'baidu' || is('baidu.com')) return 'baidu'
  if (label === 'blog' || is('blog.gptpay1688.com')) return 'blog'
  if (label === 'chatgpt' || is('chatgpt.com') || is('chat.openai.com')) return 'chatgpt'
  if (['perplexity.ai', 'claude.ai', 'gemini.google.com', 'copilot.microsoft.com', 'deepseek.com', 'doubao.com', 'kimi.com'].some(is) ||
    ['perplexity', 'claude', 'gemini', 'copilot', 'deepseek', 'doubao', 'kimi'].includes(label)) return 'other_ai'
  if (label === 'social' || socialPlatform(label)) return 'social'
}

const socialAliases = new Map<string, SocialPlatform>([
  ['twitter', 'x'], ['xiaohongshu', 'xhs'], ['weixin', 'wechat'], ['wx', 'wechat'],
  ['shipinhao', 'wechat_channels'], ['channels', 'wechat_channels'], ['wechat_video', 'wechat_channels'],
  ['wx_channels', 'wechat_channels'], ['wechat_channel', 'wechat_channels'],
  ['weixin_channels', 'wechat_channels'], ['视频号', 'wechat_channels'], ['小红书', 'xhs'], ['微信', 'wechat'],
])
const socialDomains: [string, SocialPlatform][] = [
  ['channels.weixin.qq.com', 'wechat_channels'], ['weixin.qq.com', 'wechat'],
  ['threads.com', 'threads'], ['threads.net', 'threads'], ['xiaohongshu.com', 'xhs'], ['xhslink.com', 'xhs'],
  ['x.com', 'x'], ['t.co', 'x'], ['twitter.com', 'x'], ['douyin.com', 'douyin'], ['weibo.com', 'weibo'],
  ['bilibili.com', 'bilibili'], ['zhihu.com', 'zhihu'], ['t.me', 'telegram'], ['reddit.com', 'reddit'],
  ['facebook.com', 'facebook'], ['instagram.com', 'instagram'],
]
function socialPlatform(label: string) {
  if (Object.hasOwn(socialPlatforms, label)) return label as SocialPlatform
  return socialAliases.get(label) ?? socialDomains.find(([domain]) => label === domain || label.endsWith('.' + domain))?.[1]
}

export function conversionSource(referrer: string, page: string): ConversionSource {
  try {
    const current = new URL(page)
    // Only an explicit, valid post overrides the referrer on a new visit.
    const platform = socialPlatform(current.searchParams.get('utm_source')?.toLowerCase() ?? '')
    if (platform && socialTag({ platform, content: current.searchParams.get('utm_content') })?.content) return 'social'
    const previous = referrer ? new URL(referrer) : undefined
    if (previous?.origin === current.origin) return 'unknown'
    const host = previous?.hostname ?? ''
    const campaign = campaignSource(host, current.searchParams)
    if (campaign) return campaign.startsWith('blog-') ? 'blog' : 'github'
    // Invalid guide tags must not bypass the stricter campaign allowlist via the generic blog alias.
    if (current.searchParams.get('utm_campaign') === 'codex_guide_zh' && current.searchParams.get('utm_source') === 'blog') {
      return knownSource(host) ?? (previous ? 'other' : 'unknown')
    }
    return knownSource(host) ?? knownSource(current.searchParams.get('utm_source') ?? '') ?? (previous ? 'other' : 'unknown')
  } catch {
    return 'unknown'
  }
}

function socialLanding(referrer: string, page: string) {
  const params = new URL(page).searchParams
  const source = params.get('utm_source')?.toLowerCase() ?? ''
  const medium = params.get('utm_medium')?.toLowerCase()
  const platform = socialPlatform(source) ?? (referrer && socialPlatform(new URL(referrer).hostname))
  return socialTag({
    platform: platform === 'wechat' && socialPlatform(medium ?? '') === 'wechat_channels' ? 'wechat_channels' : platform,
    medium, campaign: params.get('utm_campaign'), content: params.get('utm_content'),
  })
}

function privateBrowsingSignal(browser: ConversionBrowser) {
  return browser.navigator.globalPrivacyControl === true || ['1', 'yes'].includes(browser.navigator.doNotTrack ?? '')
}

function allowed(browser: ConversionBrowser, scope: ConversionScope) {
  if (!scope.enabled || privateBrowsingSignal(browser)) return false
  if (!scope.testing && !browser.navigator.webdriver) return true
  if (!['localhost', '127.0.0.1', '[::1]'].includes(browser.location.hostname)) return false
  try { return browser.sessionStorage.getItem('conversion-test') === '1' }
  catch { return false }
}

function eventPayload(id: string, event: ClientEvent, attempt?: string): ConversionEvent {
  const { kind, product, plan, cents, round, provider, ms } = event
  return {
    id, kind,
    ...(product && catalogId.test(product) ? { product } : {}),
    ...(plan && catalogId.test(plan) ? { plan } : {}),
    ...(isIntegerWithin(cents, 0, 10_000_000) ? { cents } : {}),
    ...(attempt ? { attempt } : {}),
    ...(isIntegerWithin(round, 1, 1000) ? { round } : {}),
    ...(provider === 'turnstile' || provider === 'altcha' ? { provider } : {}),
    ...(isIntegerWithin(ms, 0, 86_400_000) ? { ms } : {}),
  }
}

export function createConversionTracker(browser: ConversionBrowser | undefined, now = Date.now) {
  const visits = new Map<string, Visit>()
  const displayed = new Map<string, ConversionProduct & { visit: string }>()
  const queue = new Map<string, Batch>()
  const pendingVisits = new Map<string, Visit>()
  let timer: ReturnType<typeof setTimeout> | undefined

  const storageKey = (partner?: string) => 'ymx-conversion-visit:' + (partner ?? '')
  const save = (key: string, visit: Visit) => {
    try { browser?.sessionStorage.setItem(key, JSON.stringify(visit)) } catch { /* The tab retains its in-memory visit. */ }
  }

  const flush = () => {
    clearTimeout(timer)
    timer = undefined
    const batches = [...queue.values()]
    queue.clear()
    const persist = [...pendingVisits]
    pendingVisits.clear()
    if (!browser || privateBrowsingSignal(browser)) return
    for (const [key, visit] of persist) save(key, visit)
    if (!batches.length) return
    let visitorId: string | undefined
    try {
      const existing = browser.localStorage.getItem('ymx-visitor-id')
      if (existing && uuid.test(existing)) visitorId = existing
    } catch { /* Visitor association is optional. */ }
    for (const { events, ...session } of batches) {
      for (let index = 0; index < events.length; index += batchSize) {
        try {
          void browser.fetch('/api/conversions', {
            method: 'POST', credentials: 'same-origin', keepalive: true, priority: 'low',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...session, visitorId, events: events.slice(index, index + batchSize) }),
          }).catch(() => {})
        } catch { /* Never interrupt the purchase when telemetry is unavailable. */ }
      }
    }
  }

  const scheduleFlush = () => { timer ??= setTimeout(flush, 750) }
  const touch = (key: string, session: Visit) => {
    session.lastSeen = now()
    if (visits.get(key) === session) pendingVisits.set(key, session)
    scheduleFlush()
  }

  const enqueue = (session: Visit, partner: string | undefined, event: ClientEvent, attempt?: string) => {
    if (!browser) return
    touch(storageKey(partner), session)
    const batch = queue.get(session.visit) ?? { visit: session.visit, source: session.source, social: session.social, partner, events: [] }
    const payload = eventPayload(browser.crypto.randomUUID(), event, attempt)
    if (payload.kind === 'product' || payload.kind === 'plan') {
      const { product, plan, cents } = payload
      displayed.set(storageKey(partner), { visit: session.visit, product, plan, cents })
    }
    batch.events.push(payload)
    queue.set(session.visit, batch)
  }

  const visitFor = (partner?: string): Visit => {
    const key = storageKey(partner), time = now()
    let visit = visits.get(key)
    if (!visit) {
      try {
        const value = JSON.parse(browser!.sessionStorage.getItem(key) ?? 'null') as Visit | null
        if (value && uuid.test(value.visit) && Number.isSafeInteger(value.lastSeen) && conversionSources.includes(value.source)) {
          visit = { visit: value.visit, source: value.source, lastSeen: value.lastSeen, social: socialTag(value.social) }
        }
      } catch { /* Storage may be inaccessible or its value may be outdated. */ }
    }
    if (visit && time >= visit.lastSeen && time - visit.lastSeen < idleTimeout) {
      visits.set(key, visit)
      return visit
    }
    const referrer = browser!.document.referrer, page = browser!.location.href
    const source = conversionSource(referrer, page)
    visit = { visit: browser!.crypto.randomUUID(), source, lastSeen: time,
      social: source === 'social' ? socialLanding(referrer, page) : undefined }
    visits.set(key, visit)
    enqueue(visit, partner, { kind: 'visit' })
    return visit
  }

  browser?.addEventListener('pagehide', flush)
  return {
    flush,
    event(scope: ConversionScope, event: ClientEvent) {
      try {
        if (!browser || !allowed(browser, scope)) return
        const session = visitFor(scope.partner)
        if (event.kind === 'visit') {
          touch(storageKey(scope.partner), session)
        } else enqueue(session, scope.partner, event)
      } catch { /* Analytics must never affect storefront controls. */ }
    },
    begin(scope: ConversionScope, product: ConversionProduct): ConversionAttempt | undefined {
      try {
        if (!browser || !allowed(browser, scope)) return
        const session = visitFor(scope.partner), attempt = browser.crypto.randomUUID()
        // A tab can keep the same offer on screen across the idle boundary.
        // A warm-up may already have opened the new visit before this click.
        const view = displayed.get(storageKey(scope.partner))
        if (view && view.visit !== session.visit && view.product && view.plan && view.cents !== undefined &&
            view.product === product.product && view.plan === product.plan && view.cents === product.cents) {
          enqueue(session, scope.partner, { ...product, kind: 'product' })
        }
        const sent = new Set<string>()
        let round = 0, closed = false
        const record: ConversionAttempt['record'] = (kind, fields) => {
          try {
            if (closed || !allowed(browser, scope)) return
            if (kind.startsWith('verify_') && !isIntegerWithin(fields?.round, 1, 1000)) return
            const key = `${kind}:${fields?.round ?? ''}`
            if (kind !== 'submit' && sent.has(key)) return
            enqueue(session, scope.partner, { ...product, ...fields, kind }, attempt)
            sent.add(key)
            if (kind === 'close') closed = true
          } catch { /* Analytics must never affect storefront controls. */ }
        }
        record('buy')
        return { record, round: () => ++round, get headers() {
          try {
            if (allowed(browser, scope)) return { 'X-Conversion-Visit': session.visit, 'X-Conversion-Attempt': attempt }
          } catch { /* Missing telemetry headers cannot change whether an order is placed. */ }
        } }
      } catch { /* Analytics must never affect storefront controls. */ }
    },
  }
}

export const conversionTracking = createConversionTracker(typeof window === 'undefined' ? undefined : window)
