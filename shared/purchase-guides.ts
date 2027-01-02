import { retentionNotice, sessionNotice } from './privacy.ts'
import { creditUnitPrice, type PublicOffer } from './public-storefront.ts'
import { proMapping } from './subscription-catalog.ts'
import { escapeHtml } from './public-seo-tags.ts'

// Static editorial text only. Never interpolate catalog or customer data here.
export const purchaseGuides = new Map([
  ['/product/chatgpt', {
    title: '开通、续费还是升级？',
    detailTitle: '本站名称和官方档位怎么对应？',
    detail: proMapping + '这些名称不代表固定的使用次数。旧订单和部分账单可能沿用原名。原 Pro 5×、10×、25× 依次对应 Pro 100、200、500，原 Pro 10× 即现在的 Pro 20X。',
    text: '日常写作和问答可以先比较 Plus。经常在工作中碰到额度上限，再对照 Pro 各档的月费。已有订阅时，先核对登录邮箱、到期日和原来的自动续费渠道，避免重复付款。',
    links: [['/help/renewal-before-expiry', '没到期能否续费'], ['/help/plus-to-pro', '从 Plus 升级 Pro'], ['/pricing', '比较套餐月费']],
  }],
  ['/product/codex-credits', {
    title: '这次任务需要补多少点？',
    detailTitle: '点数能用多久？',
    detail: '点数包是一次性用量，不会延长订阅，也不会增加 API 余额。模型和任务复杂度会影响消耗，无法换算成固定的任务次数。比如过去 7 天同类任务共扣了 350 点，平均每天 50 点。用量相近时，250 点约能用 5 天。',
    text: '先看用量页的重置时间。任务可以等，就等额度恢复。今天必须完成时，用预计消耗减去可用余额，再对照点数包总价。若提示的是权限不足，先检查账号和工作区，补点无法解决权限问题。',
    links: [['/help/codex-reset', '查看额度重置规则'], ['/help/codex-top-up-or-upgrade', '补点还是升 Pro'], ['/pricing', '比较每百点成本']],
  }],
])

export function creditCostText(offers: readonly PublicOffer[], locale: 'zh-CN' | 'en' = 'zh-CN') {
  const packs = offers.map(creditUnitPrice).filter(pack => pack !== null).sort((a, b) => a.points - b.points)
  if (locale === 'en') return packs.length ? packs.map(({ points, unit }) => points + ' credits · ' + unit + ' per 100 credits').join('; ') + '. Based on the full pack price.' : ''
  return packs.length ? packs.map(({ points, unit }) => points + ' 点 · 每 100 点 ' + unit).join('；') + '。按整包价格折算，仅供比较。' : ''
}

export function relatedReading(path: string, blog?: string) {
  return blog && /^https:\/\/[a-z0-9.-]+\/$/i.test(blog)
    ? path === '/product/chatgpt'
      ? [[blog + 'posts/choose-chatgpt-plan', '了解各订阅档位的区别']]
      : [[blog + 'posts/codex-credit-duration', '用 7 天记录估算点数'], [blog + 'posts/subscription-or-api', '区分订阅用量与 API 计费']]
    : []
}

export function purchaseGuideMarkup(path: string, offers: readonly PublicOffer[] = [], blog?: string) {
  const guide = purchaseGuides.get(path)
  if (!guide) return ''
  const credits = path === '/product/codex-credits'
  const costs = credits ? creditCostText(offers) : ''
  const links = [...guide.links, ...relatedReading(path, blog)]
  return `<section class="purchase-reading"><h2>${guide.title}</h2><p>${guide.text}</p><h2>${guide.detailTitle}</h2><p>${guide.detail}</p>${costs ? `<p>${escapeHtml(costs)}</p>` : ''}<p>${sessionNotice}${retentionNotice} <a href="/privacy">隐私政策</a></p><p>${links.map(([href, label]) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`).join(' · ')}</p></section>`
}
