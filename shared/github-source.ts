import { proTiers } from './subscription-catalog.ts'

// Use the same closed set for link classification, funnel fallback and reporting.
// Never record arbitrary UTM values, repository paths or raw referrers.
export const readmeEntries = {
  'readme-top-price': '首屏 · 现价', 'readme-top-history': '首屏 · 历史',
  'readme-shop-price': '商城段 · 现价', 'readme-shop-history': '商城段 · 历史',
}
export const subscriptionEntries = {
  ...readmeEntries,
  plus: 'Plus', ...Object.fromEntries(proTiers.map(tier => [tier.id, tier.name])),
  'codex-credits-250': 'Codex 250 点', 'codex-credits-500': 'Codex 500 点',
  'after-sales': '售后与退款', 'order-recovery': '找回订单', invoice: '发票与报销',
}
export const subscriptionAssists = {
  'subscription-top': '计算器 · 首屏', 'subscription-example': '计算器 · 示例表', 'subscription-tools': '计算器 · 工具段',
}
export const calculatorEntries = {
  'calculator-price': '输入区 · 现价', 'calculator-history': '输入区 · 历史',
  'calculator-result-history': '结果 · 历史',
  'calculator-result-plus': '结果 · Plus',
  ...Object.fromEntries(proTiers.map(tier => ['calculator-result-' + tier.id, '结果 · ' + tier.name])),
  'calculator-result-codex-credits-250': '结果 · 250 点', 'calculator-result-codex-credits-500': '结果 · 500 点',
}
export const guideEntries = {
  'guide-compare': '套餐对比', 'guide-start': '订阅入门', 'guide-limits': '用量上限', 'guide-credits': '点数规格',
  'guide-upgrade': '升级选择', 'guide-pro': 'Pro 档位', 'guide-balance': '余额与充值', 'guide-safety': '安全提示',
}
export const blogEntries = {
  'blog-home': '博客首页',
  'blog-topic-codex': 'Codex 专题',
  'blog-topic-budget': '预算专题',
  'blog-topic-chatgpt': 'ChatGPT 专题',
  'blog-pro-plan-workload': 'Pro 与工作量',
  'blog-apple-web-renewal': 'Apple 和网页续费',
  'blog-subscription-seller-check': '核对第三方卖家',
  'blog-upgrade-plus-pro-bill': '升级补款',
  'blog-plus-cost-rmb': 'Plus 人民币价格',
  'blog-choose-chatgpt-plan': '选择 ChatGPT 套餐',
  'blog-chatgpt-subscription-steps': '开通 ChatGPT',
  'blog-compare-ai-subscription-cost': '比较 AI 订阅费用',
  'blog-student-ai-budget': '学生预算',
  'blog-codex-cli-review': 'CLI 代码审查',
  'blog-codex-first-project': '第一个项目',
  'blog-codex-project-rules-and-handoff': '项目交接',
  'blog-codex-best-skills-weekly-report': '周报 Skill',
  'blog-codex-obsidian-knowledge-base': 'Obsidian 资料库',
  'blog-ai-presentation-workflow': 'PPT 工作流',
  'blog-codex-video-production-workflow': '视频工作流',
  'blog-path': '学习路线', 'blog-budget': '补点还是升级', 'blog-duration': '点数用量',
  'blog-limits': '用量页', 'blog-usage': '中断升级', 'blog-billing': '账单', 'blog-tutorial': '其他教程',
}
export const calculatorAssists = {
  'readme-top': 'README · 首屏', 'readme-example': 'README · 示例表', 'readme-tools': 'README · 计算器段',
  'readme-faq': 'README · 常见问题', 'guide-plans': '实战 · 计算方法', release: '版本发布页',
  'pages-home': 'Pages 首页', offline: '离线工具页',
  ...Object.fromEntries(Object.entries(guideEntries).map(([key, label]) => [key, '指南 · ' + label])),
  ...Object.fromEntries(Object.entries(blogEntries).map(([key, label]) => [key, '博客 · ' + label])),
}
export const allCalculatorAssists = { ...calculatorAssists, ...subscriptionAssists }

export const blogDomain = 'blog.gptpay1688.com'
export function isGuideReferral(source: string) {
  return source === 'github' || source.startsWith('github-') || source === blogDomain || source.startsWith('blog-')
}

export function campaignSource(host: string, params: URLSearchParams) {
  const fromGitHub = host === 'github.com' || host.endsWith('.github.com') || host === 'cc220926.github.io'
  const source = params.get('utm_source')
  const campaign = params.get('utm_medium') === 'referral' ? params.get('utm_campaign') : null
  const content = params.get('utm_content') ?? ''
  if (campaign === 'codex_guide_zh' && (!host || host === blogDomain) && Object.hasOwn(blogEntries, content)) {
    if (source === 'blog') return content
    if (source === 'github') return 'github-' + content
  }
  if (host && !fromGitHub) return
  // GitHub Pages and downloaded calculator files may send no referrer.
  if (source !== 'github') return fromGitHub ? 'github' : undefined
  if (campaign === 'chatgpt_subscription_guide' && Object.hasOwn(subscriptionEntries, content)) {
    return 'github-subscription-' + content
  }
  if (campaign === 'codex_guide_zh') {
    if (content === 'readme' || content === 'calculator' ||
        Object.hasOwn(readmeEntries, content) || Object.hasOwn(guideEntries, content)) return 'github-' + content
    if (Object.hasOwn(calculatorEntries, content)) {
      const term = params.get('utm_term') ?? ''
      return 'github-' + content + (Object.hasOwn(allCalculatorAssists, term) ? ':' + term : '')
    }
  }
  return 'github'
}
