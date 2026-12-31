// One-time credit packages, separate from subscriptions and Codex SMS service.
export const CODEX_CREDITS = {
  'codex-credits-250': { points: 250, productCode: 'chatgpt_codex_250_cdk', priceCents: 9900 },
  'codex-credits-500': { points: 500, productCode: 'chatgpt_codex_500_cdk', priceCents: 19900 },
  // Catalog-only packs have no retail default. The 150 SKU depends on the authorized region.
  'codex-credits-150': { points: 150, productCode: null, priceCents: null },
  'codex-credits-1000': { points: 1000, productCode: 'chatgpt_codex_1000_cdk', priceCents: null },
} as const
export const isCodexCreditsPlan = (plan: string) => Object.hasOwn(CODEX_CREDITS, plan)
