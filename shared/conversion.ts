// Only these event names can cross the public ingestion endpoint. Payment and
// order results are deliberately absent; only the commerce worker trusts them.
export const conversionKinds = [
  'visit', 'product', 'plan', 'buy', 'open', 'form', 'submit', 'close',
  'warm_start', 'warm_ok', 'warm_error', 'verify_start', 'verify_challenge',
  'verify_ok', 'verify_error', 'verify_wait3', 'verify_wait8', 'verify_slow', 'verify_timeout', 'verify_expired',
  'verify_retry', 'verify_skipped', 'verify_interactive',
] as const

export type ConversionKind = typeof conversionKinds[number]
export type ConversionEvent = {
  id: string
  kind: ConversionKind
  product?: string
  plan?: string
  cents?: number
  attempt?: string
  round?: number
  provider?: 'altcha' | 'turnstile'
  ms?: number
}

export const conversionSources = ['bing', 'google', 'baidu', 'blog', 'github', 'chatgpt', 'other_ai', 'social', 'other', 'unknown'] as const
export type ConversionSource = typeof conversionSources[number]
