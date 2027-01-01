import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../worker/storefront-entry.ts'
import { publicArticles } from '../shared/public-help.ts'
import { customerFixture } from './customer-fixture.ts'
const origin='https://shop.example.invalid'
const shell=readFileSync(new URL('../index.html',import.meta.url),'utf8')
async function setup(allowed=true){
 const s=await customerFixture();let reads=0,limits=0
 const prepare=s.env.INTEREST_DB.prepare.bind(s.env.INTEREST_DB)
 const env={...s.env,STOREFRONT_SEO_ORIGIN:origin,SEO_CATALOG_LIMITER:{limit:async()=>{limits++;return {success:allowed}}},ASSETS:{fetch:async()=>new Response(shell,{headers:{'Content-Type':'text/html','X-Robots-Tag':'noindex, nofollow'}})},INTEREST_DB:{...s.env.INTEREST_DB,prepare(sql:string){reads++;return prepare(sql)}}}
 return {...s,env,get:(path:string)=>worker.fetch(new Request(origin+path),env),stats:()=>({reads,limits})}
}
test('denied dedicated SEO budget performs no D1 reads and preserves the app',async t=>{
 const s=await setup(false);t.after(()=>s.db.close())
 const r=await s.get('/')
 assert.equal(r.status,200)
 assert.equal(r.headers.get('X-Robots-Tag'),'index, follow')
 const html=await r.text()
 assert.ok(html.includes(`rel="canonical" href="${origin}/"`))
 assert.match(html,/data-public-help="true"[^]*<h1/)
 assert.match(html,/<script type="module"/)
 assert.deepEqual(s.stats(),{reads:0,limits:1})
})
test('concurrent pages coalesce one catalog refresh and warm requests only check one revision',async t=>{
 const s=await setup();t.after(()=>s.db.close())
 let apiLimits=0;s.env.API_LIMITER={limit:async()=>{apiLimits++;return{success:false}}}
 const results=await Promise.all(Array.from({length:25},(_,i)=>s.get(i%2?'/product/chatgpt?source='+i:'/')))
 assert.ok(results.every(r=>r.status===200));assert.equal(s.stats().limits,1);assert.equal(s.stats().reads,9)
 for(let i=0;i<10;i++) assert.equal((await s.get('/product/does-not-exist-'+i)).status,404)
 assert.deepEqual(s.stats(),{reads:19,limits:1});assert.equal(apiLimits,0)
})
test('all guides remain standalone without a catalog, limiter or database',async t=>{
 const s=await setup();t.after(()=>s.db.close())
 s.env.INTEREST_DB={prepare(){throw new Error('D1 unavailable')},batch:async()=>{throw new Error('write')}}
 s.env.SEO_CATALOG_LIMITER.limit=async()=>{throw new Error('limit unavailable')}
 for(const path of ['/help/', ...publicArticles.map(article=>'/help/'+article.slug)]){
  const r=await s.get(path);const html=await r.text();assert.equal(r.status,200);assert.match(html,/<h1/)
  const scripts=Array.from(html.matchAll(/<script[^>]+src="([^"]+)"/g),match=>match[1])
  assert.deepEqual(scripts,path==='/help/'?['/storefront-appearance.js','/help-search.js']:['/storefront-appearance.js', ...(html.includes('class="guide-shot"') ? ['/guide-viewer.js'] : []), ...(html.includes('class="guide-example"') ? ['/guide-copy.js'] : [])])
  if(path.endsWith('order-recovery'))assert.match(html,/关闭页面后如何找回订单/)
 }
})

test('all four product guides link to the right product when opened cold without a catalog read', async t => {
  const guides = [
    ['recharge-or-account', '/product/chatgpt'],
    ['codex-credits', '/product/codex-credits'],
    ['renewal-before-expiry', '/product/chatgpt'],
    ['apple-login', '/product/chatgpt'],
  ]
  for (const [slug, path] of guides) {
    const s = await setup(); t.after(() => s.db.close())
    let buyerLimits = 0
    s.env.API_LIMITER.limit = async () => { buyerLimits++; return { success: false } }
    const article = '/help/' + slug
    const landing = await s.get(article)
    assert.equal(landing.status, 200)
    const html = await landing.text()
    const link = html.match(/<a href="([^"]+)">查看商品与教程<\/a>/)?.[1]
    assert.equal(link, path + '?from=help', slug)
    assert.deepEqual(s.stats(), { reads: 0, limits: 0 })
    const product = await s.get(link)
    assert.equal(product.status, 200)
    const productHtml = await product.text()
    assert.ok(productHtml.includes(`rel="canonical" href="${origin + path}"`))
    assert.match(productHtml, /id="storefront-public-catalog"/)
    assert.ok((await (await s.get(article)).text()).includes(`href="${path}?from=help">查看商品与教程`))
    assert.equal(s.stats().limits, 1)
    assert.equal(buyerLimits, 0)
  }
})

test('a cold guide remains readable and its product uses the storefront fallback when the catalog is denied', async t => {
  const s = await setup(false); t.after(() => s.db.close())
  const article = '/help/apple-login'
  const html = await (await s.get(article)).text()
  const link = html.match(/<a href="([^"]+)">查看商品与教程<\/a>/)?.[1]
  assert.equal(link, '/product/chatgpt?from=help')
  assert.deepEqual(s.stats(), { reads: 0, limits: 0 })
  const product = await s.get(link)
  assert.equal(product.status, 503)
  assert.equal(product.headers.get('Retry-After'), '30')
  assert.equal(product.headers.get('X-Robots-Tag'), null)
  assert.match(await product.text(), /data-public-help="true"/)
  assert.deepEqual(s.stats(), { reads: 0, limits: 1 })
})

test('missing SEO binding and denied refreshes never borrow buyer API quota or start D1 work',async t=>{
 const s=await setup();t.after(()=>s.db.close());Reflect.deleteProperty(s.env,'SEO_CATALOG_LIMITER')
 let api=0;s.env.API_LIMITER={limit:async()=>{api++;return{success:true}}}
 for(let i=0;i<5;i++)assert.equal((await s.get('/?source='+i)).status,200)
 assert.equal(s.stats().reads,0);assert.equal(api,0)
 const client=await worker.fetch(new Request(origin+'/api/orders/client',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'}),s.env)
 assert.equal(client.status,200);assert.equal(api,1)
})

test('expired cache obeys denied refresh budget with backoff instead of repeating reads',async t=>{
 const s=await setup();t.after(()=>s.db.close());await s.get('/')
 const before=s.stats().reads;let clock=Date.now(),denied=0;t.mock.method(Date,'now',()=>clock)
 clock+=15001;s.env.SEO_CATALOG_LIMITER.limit=async()=>{denied++;return{success:false}}
 for(let i=0;i<10;i++)assert.equal((await s.get('/product/chatgpt?source='+i)).status,503)
 assert.equal(s.stats().reads,before);assert.equal(denied,1)
})

test('a denied verification performs no read and does not publish a warm quote', async t => {
  const s = await setup(); t.after(() => s.db.close())
  assert.equal((await s.get('/pricing')).status, 200)
  const before = s.stats()
  s.env.SEO_CATALOG_VERIFY_LIMITER.limit = async () => ({ success: false })
  const response = await s.get('/pricing')
  assert.equal(response.status, 503)
  assert.doesNotMatch(await response.text(), /¥|Offer/)
  assert.deepEqual(s.stats(), before)
})

test('timed-out catalog reads remain coalesced until the actual database work settles', {timeout:6000},async t=>{
 const s=await setup();t.after(()=>s.db.close());let release!:()=>void
 const gate=new Promise<void>(resolve=>{release=resolve}),db=s.env.INTEREST_DB
 s.env.INTEREST_DB={...db,prepare(sql){const q=db.prepare(sql);const wrap=(x:typeof q):typeof q=>({bind(...v){return wrap(x.bind(...v))},async first<T>(){await gate;return x.first<T>()},async all<T>(){await gate;return x.all<T>()},run:()=>x.run()});return wrap(q)}}
 await s.get('/');const first=s.stats()
 await Promise.all(Array.from({length:8},()=>s.get('/product/chatgpt')))
 assert.deepEqual(s.stats(),first,'Response deadlines must not release the underlying in-flight read')
 release();await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve))
 assert.equal((await s.get('/')).status,200)
})

test('successful price edits invalidate only the SEO cache and preserve current purchase pricing',async t=>{
 const s=await setup();t.after(()=>s.db.close());await s.get('/')
 const plus=s.db.prepare("SELECT version FROM catalog_plans WHERE id='plus'").get()!
 const r=await worker.fetch(new Request(origin+'/api/admin/plans/plus',{method:'POST',headers:{Origin:origin,Cookie:s.admin,'Content-Type':'application/json'},body:JSON.stringify({priceCents:14100,enabled:true,version:plus.version,note:'本地价格变动回归'})}),s.env)
 assert.equal(r.status,200,await r.clone().text())
 const html=await (await s.get('/product/chatgpt')).text()
 const bootstrap=html.match(/<script id="storefront-public-catalog" type="application\/json">([^]*?)<\/script>/)
 assert.ok(bootstrap,'A successful price edit must invalidate the warmed SEO cache and supply a fresh purchase catalog')
 const updated=JSON.parse(bootstrap[1])
 assert.equal(updated.origin,origin)
 assert.equal(updated.catalog.plans.find((p:{id:string})=>p.id==='plus').price_cents,14100)
 assert.equal(s.stats().limits,2,'The updated page must refresh the invalidated SEO catalog')
 const current=await (await worker.fetch(new Request(origin+'/api/catalog'),s.env)).json()
 assert.equal(current.plans.find((p:{id:string})=>p.id==='plus').price_cents,14100)
})

test('concurrent warm visits share the revision read, but a later visit sees external changes', async t => {
  const s = await setup(); t.after(() => s.db.close())
  await s.get('/pricing')
  const before = s.stats()
  const responses = await Promise.all(Array.from({length: 30}, (_, n) => s.get('/pricing?view=' + n)))
  assert.ok(responses.every(r => r.status === 200))
  assert.equal(s.stats().reads, before.reads + 1)
  s.db.exec("UPDATE catalog_plans SET price_cents=12789 WHERE id='plus'")
  assert.match(await (await s.get('/pricing')).text(), /127[.]89/)
})

test('product and sitemap have independent bounded reserves after shared verification runs out', async t => {
  const s = await setup(); t.after(() => s.db.close())
  await s.get('/pricing')
  const before = s.stats().reads
  const seen = new Set<string>()
  s.env.SEO_CATALOG_VERIFY_LIMITER.limit = async () => ({ success: false })
  Object.assign(s.env.SEO_CATALOG_LIMITER, { limit: async ({key}: { key: string }) => {
    const success = !seen.has(key)
    seen.add(key)
    return { success }
  } })
  assert.equal((await s.get('/pricing')).status, 503)
  assert.equal((await s.get('/product/chatgpt')).status, 200)
  assert.equal((await s.get('/product/codex-credits?src=2')).status, 503)
  assert.equal((await s.get('/sitemap.xml')).status, 200)
  assert.equal((await s.get('/sitemap.xml?t=2')).status, 503)
  assert.equal(seen.size, 2)
  assert.equal(s.stats().reads, before + 2)
  seen.clear()
  s.db.exec("UPDATE catalog_plans SET price_cents=14321 WHERE id='plus'")
  const refreshed = await s.get('/product/chatgpt')
  assert.equal(refreshed.status, 200)
  assert.match(await refreshed.text(), /143[.]21/)
  assert.equal(seen.size, 2, 'revision check and full refresh must not share a key')
})

test('a request arriving after a revision read starts cannot reuse that read', async t => {
  const s = await setup(); t.after(() => s.db.close())
  const start = Promise.withResolvers<void>(), resume = Promise.withResolvers<void>()
  const prepare = s.env.INTEREST_DB.prepare
  let pause = false
  s.env.INTEREST_DB.prepare = sql => {
    const q = prepare(sql)
    if (!pause || !sql.includes('FROM public_catalog_revision')) return q
    pause = false
    return { ...q, async first<T>() {
      const result = await q.first<T>()
      start.resolve()
      await resume.promise
      return result
    } }
  }
  await s.get('/pricing')
  pause = true
  const pending = s.get('/pricing')
  await start.promise
  s.db.exec("UPDATE catalog_plans SET price_cents=14231 WHERE id='plus'")
  const later = s.get('/pricing')
  resume.resolve()
  await pending
  assert.match(await (await later).text(), /142[.]31/)
})

test('main shop buying links do not spend catalog budget and both products link back to decisions', async t => {
  const s = await setup()
  t.after(() => s.db.close())
  for (const [slug, product] of [['codex-reset', 'codex-credits'], ['codex-subscription', 'codex-credits'], ['recharge-or-account', 'gpt-plus'], ['codex-top-up-or-upgrade', 'chatgpt']]) {
    const html = await (await s.get('/help/' + slug)).text()
    assert.ok(html.includes('href="/product/' + product + '?from=help"'), slug)
  }
  assert.deepEqual(s.stats(), { reads: 0, limits: 0 })
  for (const [product, slug] of [['chatgpt', 'renewal-before-expiry'], ['codex-credits', 'codex-reset']]) {
    const html = await (await s.get('/product/' + product)).text()
    assert.ok(html.includes('href="/help/' + slug + '"'), product)
    assert.match(html, /提交的 Session 用于核对账号和办理本次充值/)
    assert.doesNotMatch(html, /可能访问你的账号|敏感登录凭据|加密保存|最长 30 天/)
    assert.match(html, /本站不保存用于后续重试的 Session 副本/)
    assert.doesNotMatch(html, /若不接受风险，请勿下单/)
  }
})

test('privacy notice and help remain available without catalog reads', async t => {
  const s = await setup(false)
  t.after(() => s.db.close())
  for (const path of ['/privacy', '/help/save-session', '/help/account-credentials']) {
    const response = await s.get(path)
    assert.equal(response.status, 200)
    const html = await response.text()
    assert.match(html, /本站不保存用于后续重试的 Session 副本/)
    assert.match(html, /履约服务商/)
    assert.doesNotMatch(html, /可能访问你的账号|敏感登录凭据|加密保存|最长 30 天/)
    assert.match(html, /隐私政策/)
    if (path !== '/privacy') assert.match(html, /href="\/privacy"/)
    else {
      assert.match(html, /历史保存副本由系统清理/)
      assert.match(html, /提交的 Session 用于核对账号和办理本次充值/)
      assert.doesNotMatch(html, /禁止共享登录凭据/)
      assert.doesNotMatch(html, /OpenAI/i)
      assert.doesNotMatch(html, /建议使用官方订阅渠道|请勿购买相关服务/)
    }
  }
  assert.deepEqual(s.stats(), { reads: 0, limits: 0 })
})
