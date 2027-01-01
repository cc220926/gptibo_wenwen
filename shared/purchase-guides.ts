import { retentionNotice, sessionNotice } from './privacy.ts'
// Static editorial text only. Never interpolate catalog or customer data here.
export const purchaseGuides = new Map([
  ['/product/chatgpt', {
    title: '开通、续费还是升级？',
    text: '日常写作和问答可以先比较 Plus。经常在工作中碰到额度上限，再对照 Pro 各档的月费。已有订阅时，先核对登录邮箱、到期日和原来的自动续费渠道，避免重复付款。',
    links: [['/help/renewal-before-expiry', '没到期能否续费'], ['/help/plus-to-pro', '从 Plus 升级 Pro'], ['/pricing', '比较套餐月费']],
  }],
  ['/product/codex-credits', {
    title: '这次任务需要补多少点？',
    text: '先看用量页的重置时间。任务可以等，就等额度恢复。今天必须完成时，用预计消耗减去可用余额，再对照点数包总价。若提示的是权限不足，先检查账号和工作区，补点无法解决权限问题。',
    links: [['/help/codex-reset', '查看额度重置规则'], ['/help/codex-top-up-or-upgrade', '补点还是升 Pro'], ['/pricing', '比较每百点成本']],
  }],
])

export function purchaseGuideMarkup(path: string) {
  const guide = purchaseGuides.get(path)
  if (!guide) return ''
  return `<section class="purchase-reading"><h2>${guide.title}</h2><p>${guide.text}</p><p>${sessionNotice}${retentionNotice} <a href="/privacy">隐私政策</a></p><p>${guide.links.map(([href, label]) => `<a href="${href}">${label}</a>`).join(' · ')}</p></section>`
}
