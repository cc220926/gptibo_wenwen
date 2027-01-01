import { escapeHtml as escape } from '../shared/public-seo-tags.ts'
import type { PublicCatalog } from '../shared/public-storefront.ts'

const headset = 'M3 14v-3a9 9 0 0 1 18 0v6a4 4 0 0 1-4 4h-2M3 13h3v5H3zm15 0h3v5h-3z'
const menu = 'M4 6h16M4 12h16M4 18h16'
const search = 'M21 21l-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z'
const moon = 'M20.98 12.72a9 9 0 1 1-9.7-9.7 7 7 0 0 0 9.7 9.7Z'
const sun = 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z'
const icon = (path: string, size: number, css = '') => `<svg ${css ? `class="${css}" ` : ''}width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`

export function publicHomeHeader(branding: NonNullable<PublicCatalog['platformBranding']>, hasPlans: boolean, hasCodex: boolean, blog?: string) {
  const mark = branding.logo && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(branding.logo)
    ? `<span class="shop-brand-avatar"><img class="shop-brand-logo" src="${escape(branding.logo)}" alt="" width="32" height="32"></span>`
    : '<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M9 24V13c0-4 3-7 7-7M16 26V13c0-4 3-7 7-7M23 24V15" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>'
  return `<a href="#main-content" class="skip-link">跳转至内容</a>
    <header class="site-header shop-header"><div class="header-inner">
      <a class="brand" href="/" aria-label="${escape(branding.name || 'GPTibo')} 首页">${mark}<span class="shop-brand-name">${branding.name ? escape(branding.name) : 'Recharge <span class="brand-ai">AI</span>'}</span></a>
      <nav id="shop-nav" aria-label="主导航" data-open="false">
        <a href="/" aria-current="page">全部商品</a>
        ${hasPlans ? '<a class="desktop-only category-nav" href="#chatgpt">ChatGPT 订阅</a>' : ''}
        ${hasCodex ? '<a class="category-nav" href="#codex">Codex</a>' : ''}
        <a class="category-nav" href="#more-products">更多服务</a>
        <a class="desktop-only nav-orders" href="/orders">我的订单</a>
        <a href="/help/">帮助中心</a>
        ${blog ? `<a href="${escape(blog)}">教程笔记</a>` : ''}
        <button class="header-search" type="button" disabled aria-label="搜索商品">${icon(search, 20)}</button>
        <button type="button" disabled aria-label="切换主题">${icon(moon, 19, 'home-moon')}${icon(sun, 19, 'home-sun')}</button>
        <button class="language-button" type="button" lang="en" disabled>EN</button>
      </nav>
      <div class="shop-actions">
        <a class="shop-orders mobile-only" href="/orders">我的订单</a>
        <a class="shop-support" href="/help/after-sales" aria-label="联系客服">${icon(headset, 20)}<span class="desktop-only">联系客服</span></a>
        <a class="shop-menu" href="#more-products" aria-label="浏览商品目录">${icon(menu, 22)}</a>
      </div>
    </div></header>`
}
