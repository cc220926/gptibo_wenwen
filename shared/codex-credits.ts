// One-time credit packages, separate from subscriptions and Codex SMS service.
// A null price means this pack has no local retail default. A null SKU
// requires an explicit mapping and positive verification from the supplier.
export const CODEX_CREDITS = {
  'codex-credits-150': { points: 150, productCode: null, priceCents: null },
  'codex-credits-250': { points: 250, productCode: 'chatgpt_codex_250_cdk', priceCents: 9900 },
  'codex-credits-500': { points: 500, productCode: 'chatgpt_codex_500_cdk', priceCents: 19900 },
  'codex-credits-1000': { points: 1000, productCode: 'chatgpt_codex_1000_cdk', priceCents: null },
} as const
export const isCodexCreditsPlan = (plan: string): plan is keyof typeof CODEX_CREDITS => Object.hasOwn(CODEX_CREDITS, plan)
