import type { PublicOffer } from './public-storefront.ts'

// The public alias is not a plan identifier. Never infer an order's tier from its display text.
export const proTiers = [
  { id: 'pro-5x', name: 'Pro 10X', official: 'Pro 100', usd: 100 },
  { id: 'pro-20x', name: 'Pro 20X', official: 'Pro 200', usd: 200 },
  { id: 'pro-25x', name: 'Pro 50X', official: 'Pro 500', usd: 500 },
] as const
export const proTier = (id: string) => proTiers.find(tier => tier.id === id)
export function catalogPlanName(product: string, id: string, name: string) {
  return product === 'chatgpt' ? proTier(id)?.name ?? name : name
}
export const proMapping = proTiers.map(tier => tier.name + ' 对应官方 ' + tier.official).join('，') + '。'
const subscriptionTiers = [{ id: 'plus', name: 'Plus' }, ...proTiers.map(({ id, name }) => ({ id, name }))]

export function catalogSubscriptionPlans(offers: readonly Pick<PublicOffer, 'id' | 'product_id' | 'price_cents' | 'enabled'>[]) {
  return subscriptionTiers.map(tier => {
    const offer = offers.find(o => o.product_id === 'chatgpt' && o.id === tier.id)
    return { ...tier, price: offer && Number.isSafeInteger(offer.price_cents) && offer.price_cents >= 0 ? offer.price_cents / 100 : null, enabled: Boolean(offer?.enabled) }
  })
}
export function catalogStartingPrice(offers: readonly Pick<PublicOffer, 'id' | 'product_id' | 'price_cents' | 'enabled'>[]) {
  const plans = catalogSubscriptionPlans(offers)
  const available = plans.filter(p => p.enabled && p.price !== null)
  // Keep configured prices visible when the whole shop is paused; status is shown separately.
  const prices = (available.length ? available : plans.filter(p => p.price !== null)).map(p => p.price as number)
  return prices.length ? Math.min(...prices) : null
}
export function subscriptionSaleStatus(checkoutEnabled: boolean, planEnabled: boolean) {
  if (!checkoutEnabled) return '暂未开放'
  return planEnabled ? '' : '暂停售卖'
}
export function formatCatalogPrice(price: number) { return Number.isInteger(price) ? String(price) : price.toFixed(2) }
export type DisplaySubscriptionPlan = ReturnType<typeof catalogSubscriptionPlans>[number]

// The front card is clickable. Prefer a purchasable plan without reordering the price links.
export function subscriptionDeck(tiers: DisplaySubscriptionPlan[], catalogOnly: boolean) {
  const visible = tiers.filter(tier => !catalogOnly || tier.price !== null)
  const front = visible.findIndex(tier => tier.enabled && tier.price !== null)
  if (front > 0) visible.unshift(...visible.splice(front, 1))
  return visible.map(tier => tier.id)
}
