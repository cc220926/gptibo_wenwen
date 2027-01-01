import { escapeHtml as escape } from '../shared/public-seo-tags.ts'
import { harborShopHref, type HarborShopScope } from '../shared/harbor-home-fold.ts'
import type { PublicCatalog } from '../shared/public-storefront.ts'

const headset = 'M3 14v-3a9 9 0 0 1 18 0v6a4 4 0 0 1-4 4h-2M3 13h3v5H3zm15 0h3v5h-3z'
const menu = 'M4 6h16M4 12h16M4 18h16'
const search = 'M21 21l-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z'
const moon = 'M20.98 12.72a9 9 0 1 1-9.7-9.7 7 7 0 0 0 9.7 9.7Z'
const sun = 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z'
const icon = (path: string, size: number, css = '') => `<svg ${css ? `class="${css}" ` : ''}width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`

export function publicHomeHeader(branding: Pick<NonNullable<PublicCatalog['platformBranding']>, 'name' | 'logo'>,
  { hasPlans, hasCodex, hasMore = true, blog, scope }: { hasPlans: boolean; hasCodex: boolean; hasMore?: boolean; blog?: string; scope?: HarborShopScope }) {
  const link = (path: string) => escape(harborShopHref(scope, path))
  const hasLogo = branding.logo && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(branding.logo)
  const mark = hasLogo && branding.logo
    ? `<span class="shop-brand-avatar"><img class="shop-brand-logo" src="${escape(branding.logo)}" alt="" width="32" height="32"></span>`
    : scope ? icon('M15 21v-4a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v4M17.8 9.9a2.8 2.8 0 0 1-3.86 0 2.8 2.8 0 0 1-3.88 0 2.8 2.8 0 0 1-3.86 0 2.4 2.4 0 0 1-4.2-1.6V7l3-4h14l3 4v1.3a2.4 2.4 0 0 1-4.2 1.6ZM3 10.9V19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8.1M2 7h20', 24)
      : '<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M9 24V13c0-4 3-7 7-7M16 26V13c0-4 3-7 7-7M23 24V15" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>'
  return `<a href="#main-content" class="skip-link">跳转至内容</a>
    <header class="site-header shop-header"><div class="header-inner">
      <a class="brand"${scope && hasLogo ? ' data-show-logo="true"' : ''} href="${link(scope ? '' : '/')}" aria-label="${escape(branding.name || 'GPTibo')} 首页">${mark}<span class="shop-brand-name">${branding.name ? escape(branding.name) : 'Recharge <span class="brand-ai">AI</span>'}</span></a>
      <nav id="shop-nav" aria-label="主导航" data-open="false">
        <a href="${link(scope ? '' : '/')}" aria-current="page">全部商品</a>
        ${hasPlans ? '<a class="desktop-only category-nav" href="#chatgpt">ChatGPT 订阅</a>' : ''}
        ${hasCodex ? '<a class="category-nav" href="#codex">Codex</a>' : ''}
        ${hasMore ? '<a class="category-nav" href="#more-products">更多服务</a>' : ''}
        <a class="desktop-only nav-orders" href="${link('/orders')}">我的订单</a>
        <a href="${link('/help/')}">帮助中心</a>
        ${blog ? `<a href="${escape(blog)}">教程笔记</a>` : ''}
        <button class="header-search" type="button" disabled aria-label="搜索商品">${icon(search, 20)}</button>
        <button type="button" disabled aria-label="切换主题">${icon(moon, 19, 'home-moon')}${icon(sun, 19, 'home-sun')}</button>
        <button class="language-button" type="button" lang="en" disabled>EN</button>
      </nav>
      <div class="shop-actions">
        <a class="shop-orders mobile-only" href="${link('/orders')}">我的订单</a>
        <a class="shop-support" href="${link('/help/after-sales')}" aria-label="联系客服">${icon(headset, 20)}<span class="desktop-only">联系客服</span></a>
        <a class="shop-menu" href="${hasMore ? '#more-products' : hasPlans ? '#chatgpt' : hasCodex ? '#codex' : link('/help/')}" aria-label="浏览商品目录">${icon(menu, 22)}</a>
      </div>
    </div></header>`
}
