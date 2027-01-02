import { harborMoney, harborShopHref, type HarborShopScope } from './harbor-home-fold.ts'
import { normalizeProductOrder } from './product-order.ts'
import { escapeHtml as escape } from './public-seo-tags.ts'
import type { PublicProduct } from './public-storefront.ts'
import { GPT_ACCOUNT_PRICE_CENTS } from './storefront-sales.ts'
import { subscriptionSaleStatus } from './subscription-catalog.ts'

const extra = (product: PublicProduct) => !['chatgpt', 'codex-credits', 'codex-sms'].includes(product.id)

function sortedProducts(products: PublicProduct[], order: readonly string[]) {
  const ranks = new Map<string, number>(normalizeProductOrder(order).map((id, index) => [id, index]))
  return products.slice().sort((a, b) => (ranks.get(a.id) ?? ranks.size) - (ranks.get(b.id) ?? ranks.size))
}

export function partnerHarborSections(products: PublicProduct[], order: readonly string[]) {
  const groups = sortedProducts(products, order).map(({ id }) => id === 'chatgpt' ? 'chatgpt'
    : id === 'codex-credits' || id === 'codex-sms' ? 'codex' : 'more-products')
  return [...new Set([...groups, 'chatgpt', 'codex', 'more-products'])]
}

type Reminder = { id: string; name: string }
export function renderPartnerMoreProducts(products: PublicProduct[], order: readonly string[],
  { scope, checkoutEnabled, storefront = false, reminders = [], t = (text: string) => text }:
  { scope: HarborShopScope; checkoutEnabled: boolean; storefront?: boolean; reminders?: Reminder[]; t?: (text: string) => string }) {
  const listed = sortedProducts(products.filter(extra), order)
  const cards = listed.map(product => {
    if (product.path === '/product/gpt-plus') {
      const contact = storefront
        ? `<button type="button" data-action="account-support">${escape(t('联系客服'))}</button>`
        : `<a href="${escape(harborShopHref(scope, '/help/after-sales'))}">联系客服</a>`
      return `<div class="harbor-partner-card account-link"><span>${escape(t('ChatGPT Plus 成品号'))}</span>
        <small>${harborMoney(GPT_ACCOUNT_PRICE_CENTS)} · ${escape(t('人工发货'))}</small>${contact}</div>`
    }
    const enabled = product.offers.filter(offer => offer.enabled)
    const prices = (enabled.length ? enabled : product.offers).map(offer => offer.price_cents)
    const amount = harborMoney(Math.min(...prices)) + (new Set(prices).size > 1 ? t(' 起') : '')
    const status = subscriptionSaleStatus(checkoutEnabled, enabled.length > 0)
    const href = harborShopHref(scope, product.path)
    return `<a class="harbor-partner-card" href="${escape(href)}" data-page="${escape(product.path.slice(1))}">
      <span>${escape(product.name)}</span><small>${amount}${status ? ' · ' + escape(t(status)) : ''}</small>
    </a>`
  })
  for (const reminder of reminders) {
    cards.push(`<div class="harbor-partner-card"><span>${escape(reminder.name)}</span><button type="button" data-action="interest:${escape(reminder.id)}">${escape(t('登记上线提醒'))}</button></div>`)
  }
  return { visible: cards.length > 0, content: `<h2 class="harbor-heading" id="t-services">${escape(t('更多服务'))}</h2>
    <div class="harbor-services">${cards.join('')}</div>` }
}
