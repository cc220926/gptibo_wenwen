import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { customerFixture } from './customer-fixture.ts'
import worker from '../worker/storefront-entry.ts'
import { attributeOrder, markProduct, searchReport } from '../worker/search-conversions.ts'
import { blogSnapshot, publishChanges, recordPrices, shopSnapshot } from '../worker/search-publishing.ts'
import { publicProducts } from '../shared/public-storefront.ts'

const origin = 'https://shop.example.invalid'
const key = 'example-key-123'
const assets = { fetch: async () => new Response(readFileSync('index.html', 'utf8')) }
const runtime = () => {
  const tasks: Promise<unknown>[] = []
  return { waitUntil(p: Promise<unknown>) { tasks.push(p) }, done: () => Promise.all(tasks) }
}
test('search attribution is scoped to public documents, admin only, deduplicated and net of refunds', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  const env = { ...s.env, STOREFRONT_SEO_ORIGIN: origin, SEO_CATALOG_LIMITER: s.env.INTEREST_LIMITER, ASSETS: assets }
  const ctx = runtime()
  const visit = (path: string, headers: Record<string,string> = {}) => worker.fetch(new Request(origin + path, { headers: {
    'sec-fetch-dest': 'document', referer: 'https://chatgpt.com/c/private', ...headers,
  } }), env, ctx)
  for (const path of ['/orders','/help/?q=private','/unknown','/robots.txt']) assert.equal((await visit(path)).headers.has('set-cookie'),false)
  assert.equal((await visit('/', { 'sec-gpc': '1' })).headers.has('set-cookie'),false)
  const response = await visit('/pricing?test=private')
  const cookie = response.headers.get('set-cookie')!.split(';')[0]
  assert.match(cookie,/^__Host-ymx_search=[0-9a-f]{64}$/)
  await ctx.done()
  const req = new Request(origin + '/api/orders', { headers: { cookie } })
  await markProduct(req, env)
  const add = async (id: string, mode: string, paid: string, isTest = 0, age = 0, partner: string | null = null) => {
    const now = Date.now() + age
    s.db.prepare(`INSERT INTO orders(id,owner_hash,idempotency_key,plan,plan_name,price_cents,created_at,updated_at,last_event_id,mode,payment_status,status,is_test,partner_id)
      VALUES(?, 'owner',?,'plus','Plus',10000,?,?,?,?,?,'pending',?,?)`).run(id,id,now,now,id,mode,paid,isTest,partner)
    for (let i=0;i<2;i++) await attributeOrder(req, Response.json({ order: { id } }), env)
  }
  await add('live','live','paid')
  await add('pending','live','unpaid')
  await add('demo','demo','unpaid')
  await add('test','live','paid',1)
  await add('expired','live','paid',0,31 * 60000)
  await add('partner','live','paid',0,0,(await s.agent('test')).id)
  s.db.prepare("UPDATE orders SET refunded_cents=2000 WHERE id='live'").run()
  assert.notEqual((await s.request('/api/admin/search-report')).status,200)
  const report = await (await s.request('/api/admin/search-report?days=7',undefined,s.admin)).json()
  assert.deepEqual(report.rows,[{source:'chatgpt.com',visits:1,products:1,orders:2,paid:1,buyers:1,gross:10000,refunds:2000}])
  assert.deepEqual(report.pages,[{landing:'/pricing',visits:1}])
  assert.doesNotMatch(JSON.stringify(report),/private|owner|ymx_search/)
  s.db.exec("UPDATE orders SET payment_status='paid' WHERE id='pending'")
  assert.equal((await searchReport(env,new URL(origin))).rows[0].buyers,1)
  s.db.exec('DELETE FROM search_visits')
  assert.equal(s.db.prepare('SELECT count(*) n FROM search_orders').get()!.n,0)
})
test('public brand and history pages are discoverable and show only enabled public snapshots', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  const env = { ...s.env, STOREFRONT_SEO_ORIGIN: origin, SEO_CATALOG_LIMITER: s.env.INTEREST_LIMITER, ASSETS: assets }
  const get = (path:string) => worker.fetch(new Request(origin + path), env)
  const db = env.INTEREST_DB
  const offer = {id:'plus', product_id:'chatgpt', enabled:1, name:'Plus',price_cents:10012}
  const save = (ts:number,price_cents:number,enabled=1) => recordPrices(db,publicProducts({plans:[{...offer,price_cents,enabled}]}),ts)
  await save(1,10012); await save(2,10012); await save(3,12000); await save(4,13000,0); await save(2,9988)
  assert.equal(s.db.prepare('SELECT count(*) n FROM public_price_history').get()!.n,2)
  const history = await (await get('/price-history')).text()
  assert.ok(history.includes('href="/product/chatgpt#plan-plus"'))
  assert.match(history,/¥120[^]*¥100\.12/)
  assert.doesNotMatch(history,/¥130|¥99\.88/)
  assert.match(await (await get('/about')).text(),/AboutPage/)
  for (const path of ['/sitemap.xml','/llms.txt','/pricing']) {
    const html = await (await get(path)).text()
    assert.match(html,/\/price-history/); assert.match(html,/\/about/)
  }
  const other = await worker.fetch(new Request('https://partner.example.invalid/about'), env)
  assert.doesNotMatch(await other.text(),/AboutPage/)
  const hidden = await shopSnapshot({ plans:[offer],hiddenProductIds:['chatgpt'] })
  assert.equal(hidden['/product/chatgpt'],undefined)
})
test('IndexNow queues changes, removals and new products, with retries and idempotent claims', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  const sent:string[][] = []
  const send = async (now:number, next:Record<string,string>,status:number) => publishChanges(s.env.INTEREST_DB,origin,key,next,now,async (_,init) => {
    assert.equal(init?.redirect, 'manual')
    sent.push(JSON.parse(String(init?.body)).urlList)
    return new Response('',{ status })
  })
  const first = {'/':'1','/product/old':'1'}
  await Promise.all([send(1,first,202),send(1,first,202)])
  await send(2,first,200)
  assert.equal(sent.length,1)
  const changed = {'/':'1','/product/new':'1'}
  await send(3,changed,429)
  assert.deepEqual(sent[1],[origin+'/product/old',origin+'/product/new'])
  await send(4,changed,200)
  assert.equal(sent.length,2)
  await send(3600004,changed,200)
  assert.deepEqual(sent[2],sent[1])
  await send(3600005,changed,200)
  assert.equal(sent.length,3)
  assert.equal(s.db.prepare('SELECT pending FROM search_publications').get()!.pending,'[]')
})
test('blog maps reject foreign or incomplete snapshots and include article edits', async () => {
  const read = (host:string,stamp:string) => blogSnapshot(origin,async (url,init) => {
    assert.equal(init?.redirect, 'manual')
    const section=String(url).split('sitemap-')[1].split('.')[0]
    return new Response(`<urlset><url><loc>${host}/${section}/one</loc><lastmod>${stamp}</lastmod></url></urlset>`)
  })
  assert.notDeepEqual(await read(origin,'1'),await read(origin,'2'))
  await assert.rejects(read('https://other.example.invalid','1'))
  await assert.rejects(blogSnapshot(origin,async () => Response.redirect('https://other.example.invalid/')))
  await assert.rejects(blogSnapshot(origin,async () => new Response('<html></html>')))
})

test('background shop scan seeds the public price page and sends no unchanged URLs', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  const { commerce } = await import('../worker/commerce.ts')
  const { syncShop } = await import('../worker/search-publishing.ts')
  const env = { ...s.env, STOREFRONT_SEO_ORIGIN: origin, INDEXNOW_KEY:key }
  const calls: string[][] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init:RequestInit) => {
    assert.equal(new URL(url).hostname, 'api.indexnow.org')
    calls.push(JSON.parse(String(init.body)).urlList)
    return new Response('',{status:202})
  })
  const catalog = await commerce(new Request(origin + '/api/catalog'), env)
  const initial = Object.keys(await shopSnapshot(await catalog.json())).map(path => origin + path)
  const batches = Math.ceil(initial.length / 50)
  for (let tick = 1; tick <= batches; tick++) await syncShop(env, tick, commerce)
  assert.equal(calls.length, batches)
  assert.deepEqual(calls.flat().sort(), initial.sort())
  assert.ok(initial.includes(origin + '/price-history'))
  assert.ok(initial.includes(origin + '/help/chatgpt-network-error'))
  await syncShop(env, batches + 1, commerce)
  assert.equal(calls.length, batches)
  s.db.exec("UPDATE catalog_plans SET price_cents=price_cents+50 WHERE id='plus'")
  await syncShop(env, batches + 2, commerce)
  assert.equal(calls.length, batches + 1)
  assert.deepEqual(calls[batches].sort(),['/','/price-history','/pricing','/product/chatgpt'].map(path=>origin+path))
  assert.equal(s.db.prepare("SELECT count(*) n FROM public_price_history WHERE plan='plus'").get()!.n,2)
})
