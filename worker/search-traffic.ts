// Aggregate only known sources and public paths. Never store raw headers, URLs or identifiers.
export type SearchMetrics = { writeDataPoint(point: { indexes: string[]; blobs: string[] }): void }

export function searchSource(request: Request) {
  const referrer = request.headers.get('referer')
  let host = ''
  try { if (referrer) host = new URL(referrer).hostname } catch { return }
  if (!host) {
    const source = new URL(request.url).searchParams.get('utm_source')
    if (source === 'chatgpt.com' || source === 'chatgpt') return 'chatgpt-utm'
    return
  }
  if (/^(www\.)?google\.(com|com\.hk|co\.jp|co\.uk|com\.tw|com\.sg|ca|de|fr)$/.test(host)) return 'google'
  for (const domain of ['bing.com', 'baidu.com', 'duckduckgo.com', 'chatgpt.com', 'chat.openai.com', 'perplexity.ai', 'claude.ai', 'gemini.google.com', 'copilot.microsoft.com', 'deepseek.com', 'doubao.com', 'kimi.com', 'blog.gptpay1688.com']) {
    if (host === domain || host.endsWith('.' + domain)) return domain
  }
}

export function trackSearch(request: Request, metrics: SearchMetrics | undefined, site: 'shop' | 'blog') {
  if (!metrics || request.method !== 'GET') return
  try {
    const source = searchSource(request)
    if (!source || (site === 'blog' && source === 'blog.gptpay1688.com')) return
    const { pathname } = new URL(request.url)
    metrics.writeDataPoint({ indexes: [site], blobs: [source, pathname] })
  } catch { /* Optional analytics must never interfere with page delivery. */ }
}
