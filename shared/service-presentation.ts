type ServiceOffer = { id: string; product_id: string; product_name?: string; name: string; supply_kind?: string | null }

export function isMuseOffer(offer: ServiceOffer) {
  return offer.id.startsWith('custom-') && /\bmuse(?:ai)?\b/i.test(`${offer.product_name ?? ''} ${offer.name}`)
}

export function isGptAccountOffer(offer: Omit<ServiceOffer, 'name'>) {
  if (offer.supply_kind) return offer.supply_kind === 'gpt-account'
  return offer.id.startsWith('custom-') && /\bchatgpt\b/i.test(offer.product_name ?? '') && /成品(?:号|账号)|ready.?made account/i.test(offer.product_name ?? '')
}

export function serviceProductRoute(offer: ServiceOffer) {
  return isGptAccountOffer(offer) ? 'product/gpt-plus' : isMuseOffer(offer) ? 'product/muse' : `product/${offer.product_id}`
}

export function museQuota(name: string) {
  const amount = /(\d+)\s*亿/.exec(name)?.[1]
  return amount ? `${amount} 亿 Token` : '以所选规格说明为准'
}
