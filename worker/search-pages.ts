import { escapeHtml as esc, jsonLdTags, openGraphTags } from '../shared/public-seo-tags.ts'
import { publicPrice, type PublicProduct } from '../shared/public-storefront.ts'
import type { Database } from './platform.ts'
import { priceOffers } from './search-publishing.ts'

export async function searchPage(path: string, origin: string, brand: string, products: PublicProduct[], db: Database, blog?: string) {
  const about = path === '/about'
  const heading = about ? '关于' + brand : 'ChatGPT 与 Codex 历史报价'
  const title = about ? heading + ' · 商品与教程' : heading + ' · ' + brand
  const description = about ? `${brand}提供 AI 订阅与点数服务。查看公开价格、选购教程、订单查询和联系支持的入口。`
    : '按规格查看本站公开人民币标价的变化，比较 ChatGPT 订阅和 Codex 点数的历史报价。'
  const url = origin + path
  const organization = { '@type': 'Organization', '@id': origin + '/#organization', name: brand, url: origin + '/', ...(blog ? { sameAs: [blog] } : {}) }
  const entity = about ? { '@type': 'AboutPage', url, name: heading, mainEntity: organization }
    : { '@type': 'CollectionPage', name: heading, url, publisher: organization }
  const body = `<article class="help-article pricing-page">
    <nav class="help-article-breadcrumb" aria-label="当前位置"><a href="/">${esc(brand)}</a><span>›</span><span aria-current="page">${about ? '关于我们' : '历史报价'}</span></nav>
    <h1>${esc(heading)}</h1>
    ${about ? `<div class="help-article-body">
      <p>${esc(brand)}是独立第三方服务商，与 OpenAI 没有授权、代理或合作关系。</p>
      <h2>选订阅，还是补点数？</h2>
      <p>想在自己的账号上使用 ChatGPT 会员功能，可以先<a href="/help/plus-vs-pro">比较 Plus 和 Pro</a>。已有订阅、只想补充 Codex 用量，可以先看<a href="/help/codex-credits">点数包的用途</a>。</p>
      <h2>价格和教程从哪里来？</h2>
      <p><a href="/pricing">人民币价格表</a>读取本站公开商品目录。<a href="/price-history">历史报价</a>记录我们观察到的标价变化，不代表官方定价或实际成交价。</p>
      <p>本站<a href="/help/">帮助中心</a>按选购、付款、到账和售后分类，文章末尾标注内容核对日期。${blog ? `<a href="${esc(blog)}#guides">文文的 AI 教程笔记</a>按使用场景整理了选购、编程、订单和预算专题。` : ''}</p>
      <h2>联系支持</h2><p>购买前可从<a href="/">商店首页</a>查看联系方式。已下单请<a href="/orders">打开或找回原订单</a>，查看进度和支持入口。</p>
    </div>` : await historyTables(products, db)}
    <div class="pricing-actions"><a class="pricing-primary" href="/pricing">查看当前价格</a><a href="/help/">购买指南</a></div>
  </article>`
  return { title, description, body, structured: { jsonLd: jsonLdTags(entity), ogTags: openGraphTags('website', url, title, description, brand) } }
}

async function historyTables(products: PublicProduct[], db: Database) {
  const sections: string[] = []
  const date = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const plans = products.filter(p => ['/product/chatgpt', '/product/codex-credits'].includes(p.path))
    .flatMap(p => priceOffers(p).map(o => ({ ...o, product: p })))
  if (plans.length) {
    const result = await db.prepare(`SELECT plan,observed,cents FROM (
      SELECT plan,observed,cents,row_number() OVER (PARTITION BY plan ORDER BY observed DESC) AS rank
      FROM public_price_history WHERE plan IN (SELECT value FROM json_each(?))) WHERE rank<=10 ORDER BY observed DESC`)
      .bind(JSON.stringify(plans.map(p => p.id))).all<{ plan: string; observed: number; cents: number }>()
    for (const plan of plans) {
      const rows = result.results.filter(r => r.plan === plan.id)
      if (!rows.length) continue
      sections.push(`<section class="pricing-product"><h2>${esc(plan.product.name)} · ${esc(plan.name)}<a href="${esc(plan.product.path)}">查看商品 ›</a></h2>
        <div class="pricing-table-wrap"><table class="pricing-table"><thead><tr><th scope="col">记录时间（北京时间）</th><th scope="col">标价</th></tr></thead><tbody>
        ${rows.map(row => `<tr><td>${date.format(row.observed)}</td><td class="pricing-price">¥${publicPrice(row.cents)}</td></tr>`).join('')}
        </tbody></table></div></section>`)
    }
  }
  return `<p class="pricing-lead">仅展示当前在售的订阅与点数规格。首次记录后，标价变化时新增一条，每档最多显示最近 10 条。时间为本站采集时间，短时间内的连续调价可能未全部记录。</p>
    ${sections.join('') || '<p class="pricing-notice">暂无可展示的历史报价，可先查看当前价格。</p>'}`
}
