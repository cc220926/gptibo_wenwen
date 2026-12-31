import { escapeHtml as esc, jsonLdTags, openGraphTags } from '../shared/public-seo-tags.ts'
import { publicPrice, type PublicProduct } from '../shared/public-storefront.ts'
import type { Database } from './platform.ts'
import { priceOffers } from './search-publishing.ts'

export async function searchPage(path: string, origin: string, brand: string, products: PublicProduct[], db: Database, blog?: string) {
  const about = path === '/about'
  const heading = about ? '关于' + brand : 'ChatGPT 与 Codex 历史报价'
  const title = about ? heading + ' · 内容来源与纠错' : heading + ' · ' + brand
  const description = about ? `${brand}是独立第三方服务商。了解谁负责帮助中心的内容，如何核对教程、标价和订单金额，以及怎样反馈错误。`
    : '按规格查看本站公开人民币标价的变化，比较 ChatGPT 订阅和 Codex 点数的历史报价。'
  const url = origin + path
  const organization = { '@type': 'Organization', '@id': origin + '/#organization', name: brand, url: origin + '/', ...(blog ? { sameAs: [blog] } : {}) }
  const entity = about ? { '@type': 'AboutPage', url, name: heading, mainEntity: {
    ...organization, publishingPrinciples: url + '#editorial', correctionsPolicy: url + '#corrections',
  } }
    : { '@type': 'CollectionPage', name: heading, url, publisher: organization }
  const body = `<article class="help-article pricing-page">
    <nav class="help-article-breadcrumb" aria-label="当前位置"><a href="/">${esc(brand)}</a><span>›</span><span aria-current="page">${about ? '关于我们' : '历史报价'}</span></nav>
    <h1>${esc(heading)}</h1>
    ${about ? `<div class="help-article-body">
      <section id="editorial">
        <h2>谁在写这些教程？</h2>
        <p>${esc(brand)}是独立第三方服务商，与 OpenAI 没有授权、代理或合作关系。我们提供 ChatGPT 订阅和 Codex 点数充值服务，也负责编辑和维护<a href="/help/">帮助中心</a>的文章。</p>
        ${blog ? `<p>本站和博客<a href="${esc(blog)}pages/about">文文的 AI 教程笔记</a>由同一方运营。如果你通过教程里的商品链接在本站下单，我们就是这笔交易的卖方。</p>` : ''}
      </section>
      <section>
        <h2>教程和账号页面不一致，怎么核对？</h2>
        <p>帮助中心的操作说明依据本站的下单和售后流程编写。先看文末的「内容核对日期」。如果页面已经改版，请按原订单上的提示操作。</p>
        <p>套餐权益和用量可能变化。文章附有「官方参考」时，可以点开链接查阅原文，再对照自己账号里显示的套餐和剩余额度。</p>
      </section>
      <section>
        <h2>教程里的价格和今天的标价为什么不同？</h2>
        <p>教程举例时用的价格可能已经变了。请打开<a href="/pricing">人民币价格表</a>，找到相同的套餐和订阅周期。比较点数包时也要按相同的点数算。例如要补 500 点，就把两份 250 点的总价和一份 500 点的价格比较。</p>
        <p><a href="/price-history">历史报价</a>只记录本站标价的变化。表里的时间是采集时间，调价可能发生得更早。付款前看结算页合计，已下单请核对原订单金额。</p>
      </section>
      <section id="corrections">
        <h2>发现错误，怎么反馈？</h2>
        <p>如果步骤变了、链接打不开或价格算错了，请<a href="/#store-help">联系商店客服</a>，发来页面网址、需要更正的原句和你实际看到的内容。有对应的官方说明，也可以附上链接。</p>
        <p>查询进度或申请售后，请<a href="/orders">打开或找回原订单</a>，按订单页提示联系支持。</p>
      </section>
    </div>` : `${await historyTables(products, db)}
    <div class="pricing-actions"><a class="pricing-primary" href="/pricing">查看当前价格</a><a href="/help/">购买指南</a></div>`}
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
      sections.push(`<section class="pricing-product"><h2>${esc(plan.product.name)} · ${esc(plan.name)}<a href="${esc(plan.product.path)}#plan-${esc(plan.id)}">查看该规格 ›</a></h2>
        <div class="pricing-table-wrap"><table class="pricing-table"><thead><tr><th scope="col">记录时间（北京时间）</th><th scope="col">标价</th></tr></thead><tbody>
        ${rows.map(row => `<tr><td>${date.format(row.observed)}</td><td class="pricing-price">¥${publicPrice(row.cents)}</td></tr>`).join('')}
        </tbody></table></div></section>`)
    }
  }
  return `<p class="pricing-lead">仅展示当前在售的订阅与点数规格。首次记录后，标价变化时新增一条，每档最多显示最近 10 条。时间为本站采集时间，短时间内的连续调价可能未全部记录。</p>
    ${sections.join('') || '<p class="pricing-notice">暂无可展示的历史报价，可先查看当前价格。</p>'}`
}
