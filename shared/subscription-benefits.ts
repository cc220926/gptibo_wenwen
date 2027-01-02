import { proTier } from './subscription-catalog.ts'
import { escapeHtml } from './public-seo-tags.ts'

// OpenAI Help Center, checked 2027-01-02. IDs here are storefront plan IDs.
const sources = [
  ['Plus', 'https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus'],
  ['Pro', 'https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers'],
  ['ChatGPT / Codex', 'https://help.openai.com/en/articles/20001275-agentic-tools-in-chatgpt'],
  ['Images', 'https://help.openai.com/en/articles/11084440-images-in-chatgpt'],
  ['dots', 'https://help.openai.com/en/articles/20001530-getting-started-with-your-dot'],
  ['语音', 'https://help.openai.com/en/articles/20001274-chatgpt-voice'],
  ['定时任务', 'https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt'],
] as const

const codex = 'GPT-6.3 Astra · GPT-6.2 Sol'
const proChat = ['GPT-6.3 Astra · Pro 推理档', '高级推理与 Codex 共用每周额度'] as const
const fast = 'GPT-6.3 Astra 可在支持时启用 Fast 加速'
const more = ['Images 2.6 · dots · 深度研究', '语音与视频共享 · 定时任务（依账号与地区开放）'] as const
type Benefit = readonly [string, string]
const rows: Readonly<Partial<Record<string, readonly [Benefit, Benefit, Benefit]>>> = {
  plus: [['GPT-6.2 Sol · GPT-6.3 Astra', 'Instant 纯文字对话不占共享额度'], [codex, fast], more],
  'pro-5x': [proChat, [codex, fast], more],
  'pro-20x': [proChat, [codex, 'GPT-6.2 Sol 可开启 Ultrafast，周额度高于 Pro 100'], more],
  'pro-25x': [proChat, [codex, 'GPT-6.2 Sol、GPT-6.1 Sol 等支持 Ultrafast，周额度为三档最高'], more],
}

export function subscriptionReference(id: string) {
  const tier = proTier(id)
  return tier ? tier.official + ' · US$' + tier.usd : id === 'plus' ? 'US$20' : ''
}

export function subscriptionBenefits(id: string) {
  const labels = ['ChatGPT', 'Codex', '更多']
  const benefits = Object.hasOwn(rows, id) ? rows[id] : undefined
  if (!benefits) return ''
  return '<span class="tier-benefits">' + benefits.map(([title, detail], i) =>
    '<span class="tier-benefit"><span class="benefit-label">' + labels[i] + '</span><span><strong>' +
    escapeHtml(title) + '</strong><small>' + escapeHtml(detail) + '</small></span></span>',
  ).join('') + '</span>'
}

export function subscriptionConditions() {
  const links = sources.map(([label, url]) => '<a href="' + url + '">' + label + '</a>')
  return '<details class="benefit-conditions"><summary>权益适用条件与官方说明</summary><p>模型与加速模式以账号选择器为准。Instant 纯文字聊天受防滥用规则约束，高级推理与生成图像会消耗额度。dots 面向支持地区的 18 岁及以上用户。视频共享需使用支持的手机应用。深度研究及定时任务依账号、地区与设置开放。</p><p>' + links.join(' · ') + '</p></details>'
}
