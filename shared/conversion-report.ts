import type { SocialPlatform } from './social-attribution.ts'

export type SocialPost = {
  platform: SocialPlatform | null
  medium: string | null
  campaign: string | null
  content: string | null
  visits: number
  orders: number
  paidOrders: number
  paid: number
  grossCents: number
}

export type ConversionSummary = {
  visits: number
  product: number
  buy: number
  open: number
  form: number
  verified: number
  submit: number
  created: number
  paid: number
  orders: number
  paidOrders: number
}

export type ConversionBreakdown = ConversionSummary & { key: string }

export type VerificationStats = {
  warm: number
  warmOK: number
  warmError: number
  started: number
  attempts: number
  challenges: number
  firstPassed: number
  passed: number
  failed: number
  expired: number
  timeouts: number
  retries: number
  over3s: number
  over8s: number
  p50: number | null
  p95: number | null
  passedNoSubmit: number
  skipped: number
  serverRejected: number
  serverUnavailable: number
}

export type ConversionProduct = {
  product: string
  name: string
  plan: string | null
  planName: string | null
  cents: number | null
  firstSeen: number | null
  lastSeen: number | null
  paidWithView: number
  views: number
  buy: number
  created: number
  paid: number
  orders: number
  paidOrders: number
}

export type ConversionReport = {
  from: string
  to: string
  asOf: number
  coverageStart: number | null
  current: ConversionSummary
  funnel: ConversionSummary
  today: ConversionSummary
  yesterday: ConversionSummary | null
  week: (ConversionSummary | null)[]
  verification: VerificationStats
  products: ConversionProduct[]
  socialPosts: SocialPost[]
  devices: ConversionBreakdown[]
  sources: ConversionBreakdown[]
  audiences: ConversionBreakdown[]
}
