export type MarketingMetric = { enabled: boolean; displayText: string; displayCount: number }

export function formatMarketingMetric(metric: MarketingMetric | null | undefined, locale: string) {
  if (!metric?.enabled || !Number.isSafeInteger(metric.displayCount) || metric.displayCount < 0) return null
  const template = /^累计开通成功\s*\{count\}\s*单$/.test(metric.displayText)
    ? (locale === 'en' ? 'Successful activations: {count}' : '累计开通成功 {count} 单')
    : metric.displayText
  const [before, after] = template.split('{count}')
  return { before, count: metric.displayCount.toLocaleString(locale), after }
}
