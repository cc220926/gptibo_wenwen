import { isGptAccountOffer } from './service-presentation.ts'

export const GPT_ACCOUNT_PRICE_CENTS = 9000
export const SMS_PURCHASE_URL = 'https://aisvip1688.com/products/us-sms-verification'

type SalesItem = { id: string; product_id: string; product_name?: string; supply_kind?: string | null }

// Applies to new storefront purchases only. Past orders keep their original
// price, supplier mapping and delivery instructions.
export function storefrontSalesMode(item: SalesItem) {
  if (item.product_id === 'codex-sms' || item.supply_kind === 'codex-sms') return 'external'
  if (isGptAccountOffer(item)) return 'contact'
}

export const accountDescription = `ChatGPT Plus 成品号含 1 个月订阅，售价 ${GPT_ACCOUNT_PRICE_CENTS / 100} 元。请联系客服购买，由客服人工发货。`
export const smsDescription = '本站缺货。可前往外站购买美国短信接码服务，价格、交付和售后以外站为准。'

// Keep listed items discoverable even when the supplier has no stock. Never
// present their old automatic checkout or its purchase instructions to buyers.
export function storefrontOffer<T extends SalesItem>(offer: T) {
  const mode = storefrontSalesMode(offer)
  if (!mode) return offer
  const description = mode === 'contact' ? accountDescription : smsDescription
  return {
    ...offer, enabled: 0, description, purchase_note: description, delivery_instructions: description,
    delivery_provider: null, has_coupons: false,
    ...(mode === 'contact' ? { price_cents: GPT_ACCOUNT_PRICE_CENTS, delivery_type: 'manual' as const } : {}),
  }
}
