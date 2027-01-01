import assert from 'node:assert/strict'
import test from 'node:test'
import { encode } from 'fast-png'
import { customerFixture } from './customer-fixture.ts'

const path = '/api/partner/branding'
const empty = { name: '', logo: '', pageTitle: '', description: '', version: 0 }
const shop = { ...empty, name: ' 远山商店 ', pageTitle: '远山 · 订阅服务', description: '按需选购\n欢迎咨询' }
const png = encode({ width: 2, height: 2, data: new Uint8Array(16).fill(255), text: { private: 'remove metadata' } })
const image = 'data:image/png;base64,' + Buffer.from(png).toString('base64')

test('partner branding is scoped to an active partner, validates writes and has a read-only admin preview', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  const a = await s.agent('默认店名')
  const preview = '/api/admin/partners/' + a.id + '/branding'
  assert.equal((await s.request(path)).status, 401)
  for (const endpoint of [path, path + '/logo']) {
    const input = { ...shop, logo: image }
    assert.equal((await s.request(endpoint, input)).status, 401)
    assert.equal((await s.request(endpoint, input, a.cookie, 'https://foreign.invalid')).status, 403)
    assert.equal((await s.request(endpoint, { ...shop, logo: 'https://other.invalid/icon.svg' }, a.cookie)).status, 400)
    assert.equal((await s.request(endpoint, { ...shop, logo: 'data:image/png;base64,AAAA' }, a.cookie)).status, 400)
  }
  assert.equal((await s.request(preview, undefined, a.cookie)).status, 401)
  assert.equal((await s.request(preview, shop, s.admin)).status, 405)
  for (const patch of [{ name: '字'.repeat(33) }, { pageTitle: 'a'.repeat(81) }, { pageTitle: '标题\n' },
    { description: '字'.repeat(201) }, { description: '\u0000' }, { version: -1 }, { version: null }]) {
    assert.equal((await s.request(path, { ...shop, ...patch }, a.cookie)).status, 400)
  }
  assert.equal((await s.request(path, { ...shop, version: 1 }, a.cookie)).status, 409)
  assert.deepEqual(await (await s.request(path, undefined, a.cookie)).json(), empty)
  s.db.prepare('UPDATE partners SET active=0 WHERE id=?').run(a.id)
  assert.equal((await s.request(path, shop, a.cookie)).status, 401)
})

test('partner branding publishes only after saving, stays isolated and resets to the original name', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  const a = await s.agent('甲店'), b = await s.agent('乙店')
  const slug = (id: string) => s.db.prepare('SELECT slug FROM partners WHERE id=?').get(id)!.slug
  const catalog = async (id: string) => (await s.request('/api/catalog?partner=' + slug(id))).json()
  const before = await catalog(a.id)
  const other = await catalog(b.id)
  const main = await (await s.request('/api/catalog')).json()
  const upload = await s.request(path + '/logo', { logo: image }, a.cookie)
  assert.equal(upload.status, 200)
  const { logo } = await upload.json()
  assert.equal(Buffer.from(logo.split(',')[1], 'base64').includes(Buffer.from('private')), false)
  assert.deepEqual((await catalog(a.id)).partner, before.partner)
  const saved = await s.request(path, { ...shop, logo, partnerId: b.id }, a.cookie)
  assert.equal(saved.status, 200)
  const expected = { ...shop, name: '远山商店', logo, version: 1 }
  assert.deepEqual(await saved.json(), expected)
  assert.deepEqual(await (await s.request(path, undefined, a.cookie)).json(), expected)
  assert.deepEqual(await (await s.request('/api/admin/partners/' + a.id + '/branding', undefined, s.admin)).json(), expected)
  assert.deepEqual((await catalog(a.id)).partner, {
    name: expected.name, slug: before.partner.slug, logo, pageTitle: shop.pageTitle, description: shop.description,
  })
  assert.equal((await catalog(a.id)).platformBranding, null)
  assert.deepEqual((await catalog(b.id)).partner, other.partner)
  assert.deepEqual(await (await s.request(path, undefined, b.cookie)).json(), empty)
  assert.deepEqual((await (await s.request('/api/catalog')).json()).platformBranding, main.platformBranding)
  assert.equal((await (await s.request('/api/partner/dashboard', undefined, a.cookie)).json()).partner.name, '甲店')
  assert.equal((await s.request(path, empty, a.cookie)).status, 409)
  const competing = await Promise.all(['新名称', '另一名称'].map(name => s.request(path, { ...expected, name }, a.cookie)))
  assert.deepEqual(competing.map(r => r.status).sort(), [200, 409])
  assert.equal((await s.request(path, { ...empty, version: 2 }, a.cookie)).status, 200)
  assert.deepEqual((await catalog(a.id)).partner, before.partner)
  const audit = s.db.prepare("SELECT target_id,note FROM admin_audit WHERE action='partner-branding'").all()
  assert.equal(audit.length, 3)
  assert.ok(audit.every(row => row.target_id === a.id && !String(row.note).includes('base64')))
})
