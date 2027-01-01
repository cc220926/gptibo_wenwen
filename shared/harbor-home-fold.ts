import { escapeHtml as escape } from './public-seo-tags.ts'
import { catalogSubscriptionPlans, subscriptionSaleStatus } from './subscription-catalog.ts'
import { SMS_PURCHASE_URL } from './storefront-sales.ts'
import type { PublicOffer, PublicProduct } from './public-storefront.ts'

export function harborHomeCopy(products: PublicProduct[], branding?: { headline?: string; description?: string } | null, fallbackTitle = '给你的 AI 充个电') {
  const subjects = [
    products.some(product => product.path === '/product/chatgpt') && 'ChatGPT 订阅',
    products.some(product => product.path === '/product/codex-credits') && 'Codex 点数',
  ].filter(Boolean)
  return {
    headline: branding?.headline || fallbackTitle,
    description: branding?.description || (subjects.length ? subjects.join('与 ') + '服务' : '数字商品与服务'),
  }
}

export type HarborShopScope = { base: string; query: string }
export function harborShopHref(scope: HarborShopScope | undefined, path: string, hash = '') {
  return (scope?.base ?? '') + path + (scope?.query ?? '') + hash
}

type FirstPaint = ReturnType<typeof harborHomeCopy> & { offers: PublicOffer[]; checkoutEnabled: boolean; scope?: HarborShopScope }
const planUses: Record<string, string> = { plus: '日常问答、写作与学习', 'pro-5x': '日常编程与创作', 'pro-20x': '高频复杂任务', 'pro-25x': '多项目并行开发' }
export const harborMoney = (cents: number) => '¥' + (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })
const invoiceIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V3h14v18l-3.5-2-3.5 2-3.5-2zM9 8h6m-6 4h4"/></svg>'
const ordersIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M9 3h6v4H9zM8 14l3 3 5-6"/></svg>'
const motionIcon = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 5v10m6-10v10"/><path d="M6 4 15 10 6 16Z"/></svg>'

function subscriptionCards(options?: FirstPaint) {
  const tiers = catalogSubscriptionPlans(options?.offers ?? [])
  return tiers.filter(tier => !options || tier.price !== null).map(tier => {
    const plus = tier.id === 'plus'
    const label = plus ? 'ChatGPT Plus <i>推荐</i>' : tier.name
    const use = planUses[tier.id]
    const status = options ? subscriptionSaleStatus(options.checkoutEnabled, tier.enabled) : ''
    const price = tier.price === null ? '' : harborMoney(Math.round(tier.price * 100))
    const href = options ? harborShopHref(options.scope, '/product/chatgpt', '#plan-' + tier.id) : '#/chatgpt?plan=' + tier.id
    const aria = options ? ` aria-label="${escape([tier.name, use, price + '/月', status || '选择套餐'].join('，'))}"` : ''
    return `<a href="${escape(href)}"${status ? ' data-unavailable' : ''}${aria} data-tier="${tier.id}"><b>${label}</b><span class="plan-use">${use}</span><span class="vessel" aria-hidden="true"></span><em>${options ? price + '<small>/月</small>' : ''}</em><strong>${status}</strong>${plus ? '<span aria-hidden="true" class="plan-cta">' + (status ? '查看详情 →' : '选择 Plus →') + '</span>' : ''}</a>`
  }).join('\n      ')
}

// The app supplies its controls and binds data after mount. The Worker fills
// the same markup from the public catalog, using links that work without JS.
export function renderHarborHomeSections(options?: FirstPaint) {
  const showSubscription = !options || options.offers.length > 0
  const instructions = options ? harborShopHref(options.scope, '/product/chatgpt', '#steps') : '#/chatgpt'
  const link = (path: string) => escape(harborShopHref(options?.scope, path))
  const hero = `<section class="harbor-hero" aria-labelledby="harbor-title">
  <span class="harbor-scene" aria-hidden="true">
    <span class="beacon"></span>
    <span class="sail"></span>
    <span class="wake"></span>
    <span class="swell"></span>
  </span>
  <div class="coast-intro">
    <h1 id="harbor-title">${escape(options?.headline ?? '')}</h1>
    <p data-description>${escape(options?.description ?? '')}</p>
    ${showSubscription ? `<div class="phone-ui mobile-actions">
      <a href="${options ? '#chatgpt' : '#/'}" data-chatgpt-link data-jump="chatgpt">查看套餐 ↓</a>
      <a href="${escape(instructions)}" data-chatgpt-link data-scroll="steps"${options ? '' : ' aria-haspopup="dialog" aria-controls="purchase-guide"'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z"/></svg>如何购买
      </a>
    </div>` : ''}
  </div>
  ${options ? `<span class="motion-switch" aria-hidden="true">${motionIcon}</span>`
    : `<button class="motion-switch" type="button" aria-label="暂停首页动效" title="暂停首页动效">${motionIcon}</button>`}
</section>

<div class="coast-trust">
  <span><svg viewBox="0 0 24 24"><path d="M12 2 3 6v6q1 7 9 10 8-3 9-10V6Z M8 12l3 3 5-6"/></svg>独立服务商</span>
  <span><svg viewBox="0 0 24 24"><path d="M19 7V4H5a2 2 0 0 0 0 4h16v12H5a2 2 0 0 1-2-2V6M21 12h-6v4h6"/></svg>支付宝付款</span>
  ${options?.scope ? '' : options ? `<a href="${link('/help/')}">${invoiceIcon}客服开票</a>`
    : `<button type="button" data-action="invoice" aria-haspopup="dialog">${invoiceIcon}客服开票</button>`}
  ${options ? `<a href="${link('/orders')}">${ordersIcon}订单可查</a>`
    : `<button type="button" data-action="orders">${ordersIcon}订单可查</button>`}
</div>
`
  const subscription = showSubscription ? `<section id="chatgpt" aria-labelledby="t-gpt" tabindex="-1">
  <div class="membership">
    <div class="harbor-heading">
      <h2 id="t-gpt" data-brand="chatgpt">${options ? '<span aria-hidden="true" class="mark mark-chatgpt harbor-openai"></span>' : ''}ChatGPT 订阅</h2>
      ${options ? `<a class="plan-guide" href="${link('/help/plus-vs-pro')}">套餐怎么选</a>`
        : '<button class="plan-guide" aria-controls="plan-tips" aria-expanded="false" type="button">套餐怎么选</button>'}

    </div>
    ${options ? '' : `<div hidden class="harbor-answer" id="plan-tips">
      <b>在自己的账号上开通或续费</b>
      <p>平时写作、查资料或偶尔写代码，可以先选 Plus。经常连续编程、碰到用量上限，再考虑 Pro 5×。如果一周还没过完就经常用完额度，再比较 Pro 10× 和 25×。</p>
      <p>倍数不能直接换算成消息条数。下单前请核对套餐详情和账号要求。</p>
      <a href="/help/plus-vs-pro">对比 Plus 和 Pro →</a>
    </div>`}
    <nav class="harbor-plans" id="home-plans" aria-label="选择 ChatGPT 套餐" tabindex="-1">
      ${subscriptionCards(options)}
    </nav>
    <a href="${escape(instructions)}" data-scroll="steps" class="harbor-flow" id="flow">
      <b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>购买流程</b>
      <ol>
        <li><span>01</span>选择套餐</li><li><span>02</span>支付订单</li>
        <li><span>03</span>提交资料</li><li><span>04</span>查看进度</li>
      </ol>
    </a>

  </div>
</section>` : ''
  return { hero, subscription }
}

export function renderHarborHomeFold(options?: FirstPaint) {
  const { hero, subscription } = renderHarborHomeSections(options)
  return hero + subscription
}

export function renderHarborCodex(products?: PublicProduct[], scope?: HarborShopScope) {
  const credits = products?.find(product => product.path === '/product/codex-credits')
  const sms = products?.find(product => product.path === '/product/codex-sms')
  if (products && !credits && !sms) return '<section id="codex" hidden></section>'
  const prices = (credits?.offers ?? []).filter(offer => offer.enabled).map(offer => offer.price_cents)
  const price = prices.length ? `<strong>${harborMoney(Math.min(...prices))}</strong>${prices.length > 1 ? '<small>起</small>' : ''}` : '暂停售卖'
  return `<section id="codex" tabindex="-1" aria-labelledby="t-codex">
  <h2 class="harbor-heading" id="t-codex">
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="18" rx="4"/><path d="m7 9 3 3-3 3m6 0h4"/></svg>Codex 服务
  </h2>
  <div class="harbor-tools">
    ${!products || credits ? `<a class="codex-item" ${products ? `href="${escape(harborShopHref(scope, '/product/codex-credits'))}"` : 'data-action="product/codex-credits"'}>
      <b>Codex 点数</b><span class="rows">${products ? price : ''}</span>
    </a>` : ''}
    ${!products || sms ? `<a class="codex-item" data-sms-shortcut ${products ? `href="${escape(SMS_PURCHASE_URL)}"` : ''} target="_blank" rel="noopener noreferrer" aria-label="Codex 接码，前往外站购买">
      <b>Codex 接码</b><span>${scope ? '本站缺货 · 外部网站 ↗' : '外部网站 ↗'}</span>
    </a>` : ''}
  </div>
</section>`
}
