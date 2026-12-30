import assert from 'node:assert/strict'
import { customerFixture } from '../../../tests/customer-fixture.ts'

// The same UI serves two backends. These features are implemented by the
// Worker only. Admit an exact method and template only after the actual
// handler accepts a local request and returns its expected response field.
export async function verifiedWorkerRoutes() {
  const verified = new Set()
  const previousFetch = globalThis.fetch
  const outbound = []
  globalThis.fetch = async () => {
    outbound.push(true)
    throw new Error('External requests are forbidden during route checks')
  }
  let fixture
  try {
    fixture = await customerFixture()
    const { admin, db, env, request } = fixture
    env.CDK_ENCRYPTION_KEY = Buffer.alloc(32, 37).toString('base64')
    const buyer = (await request('/api/orders/client', {})).headers.get('Set-Cookie').split(';')[0]

    async function check(path, field, data, id, expectedStatus = 200) {
      const url = id === undefined ? path : path.replace('*', id)
      const key = (data === undefined ? 'GET ' : 'POST ') + path.split('?')[0]
      const privileged = path.startsWith('/api/admin/')
      if (privileged) assert.equal((await request(url, data, buyer)).status, 401, key + ' requires admin')
      const response = await request(url, data, privileged ? admin : buyer)
      assert.equal(response.status, expectedStatus, key)
      const body = await response.json()
      assert.ok(Object.hasOwn(body, field), key + ' must return ' + field)
      verified.add(key)
      return body
    }

    await check('/api/chatgpt-sales', 'total')
    await check('/api/customer-history?product=chatgpt', 'emails')
    await check('/api/order-activity', 'orders')
    await check('/api/checkout-presence', 'others', { product: 'chatgpt', tabId: crypto.randomUUID(), active: true })
    await check('/api/admin/conversions', 'funnel')
    await check('/api/admin/search-report', 'rows')
    for (const [path, field] of [
      ['/api/admin/marketing-metric', 'displayCount'],
      ['/api/admin/product-visibility', 'hiddenProductIds'],
    ]) {
      const current = await check(path, field)
      await check(path, field, { ...current, note: '本地契约验证' })
    }

    await check('/api/admin/inventory', 'plans')
    await check('/api/admin/inventory/manual', 'rows')
    await check('/api/admin/inventory/muse', 'configured')
    const product = await check('/api/admin/inventory/products', 'id', { name: '测试商品', category: '测试分类' })
    const plan = await check('/api/admin/inventory/plans', 'id', {
      productId: product.id, name: '测试规格', priceCents: 1000, kind: 'stock', enabled: true, purchaseNote: '购买', instructions: '使用',
    })
    await check('/api/admin/inventory/products/visibility', 'hidden', { id: product.id, version: 0, hidden: false })
    await check('/api/admin/inventory/plans/visibility', 'delisted', { id: plan.id, version: 0, delisted: false })
    const stock = '/api/admin/inventory/*/stock'
    await check(stock, 'imported', { action: 'import', values: 'TEST-STOCK', costCents: 100 }, plan.id, 201)
    await check(stock, 'rows', undefined, plan.id)

    db.exec(`INSERT INTO orders(id,owner_hash,idempotency_key,plan,plan_name,price_cents,status,mode,payment_status,created_at,updated_at,last_event_id)
        VALUES ('YMX-1','demo','key','plus','Test',13900,'session','live','paid',1,1,'event');
      INSERT INTO fulfillment_tasks(order_id,kind,state,product_id,product_name,instructions,expires_at,updated_at)
        VALUES ('YMX-1','manual','queued','test','Test','Example',1,1);`)
    await check('/api/admin/inventory/orders/*', 'ok', { action: 'start', version: 0, note: '开始测试' }, 'YMX-1')
    assert.equal(outbound.length, 0, 'Worker route checks must remain offline')
    return verified
  } finally {
    globalThis.fetch = previousFetch
    fixture?.db.close()
  }
}
