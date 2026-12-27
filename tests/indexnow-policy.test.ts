import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { publishChanges } from '../worker/search-publishing.ts'
import { customerFixture } from './customer-fixture.ts'

const shop = 'https://shop.example.invalid'
const blog = 'https://blog.example.invalid'
const start = Date.UTC(2026, 11, 26, 16)
const minute = 60_000
const hour = 60 * minute
const day = 24 * hour
const initial = { '/': 'A' }
const reply = (status: number, retryAfter?: string) => new Response(null, {
  status, headers: retryAfter === undefined ? {} : { 'Retry-After': retryAfter },
})

async function fixture(t: TestContext) {
  const { db, env } = await customerFixture()
  t.after(() => db.close())
  const batches: string[][] = []
  const send = (now: number, next: Record<string, string>, response: Response | Promise<Response>, origin = shop) =>
    publishChanges(env.INTEREST_DB, origin, 'fixture-key-only', next, now, async (_, init) => {
      batches.push(JSON.parse(String(init?.body)).urlList.sort())
      return response
    })
  const row = (site = shop) => {
    const feed = db.prepare('SELECT * FROM search_publications WHERE site=?').get(site)!
    return { ...feed, pending: JSON.parse(String(feed.pending)).sort() }
  }
  return { db, batches, send, row }
}

test('IndexNow honors seconds and HTTP dates independently per site and preserves longer server cooldowns', async t => {
  const { batches, send, row } = await fixture(t)
  const blogDue = start + 90 * minute
  await send(start, initial, reply(429, '600'))
  await send(start, initial, reply(429, new Date(blogDue).toUTCString()), blog)
  assert.equal(row().retry_at, start + 10 * minute)
  assert.equal(row(blog).retry_at, blogDue)
  await send(start + 10 * minute - 1, initial, reply(200))
  await send(blogDue - 1, initial, reply(200), blog)
  assert.equal(batches.length, 2)
  await send(start + 10 * minute, initial, reply(429, '60'))
  assert.equal(row().retry_at, start + 10 * minute + day)
  await send(blogDue, initial, reply(429, '129600'), blog)
  assert.equal(row(blog).retry_at, blogDue + 36 * hour)
  assert.deepEqual(batches, [[shop + '/'], [blog + '/'], [shop + '/'], [blog + '/']])
})

test('IndexNow falls back for invalid retry headers and counts consecutive 429 responses only', async t => {
  const { send, row } = await fixture(t)
  await send(start, initial, reply(429, 'later'))
  assert.equal(row().retry_at, start + hour)
  await send(start + hour, initial, reply(503))
  const retry = Number(row().retry_at)
  assert.equal(retry, start + hour + 20 * minute)
  await send(retry, initial, reply(429))
  assert.equal(row().retry_at, retry + hour)
  await send(retry + hour, initial, reply(429))
  assert.equal(row().retry_at, retry + hour + day)
  await send(retry + hour + day, initial, reply(202))
  assert.equal(row().attempts, 0)
  assert.deepEqual(row().pending, [])
})

test('IndexNow coalesces reversions during cooldown but keeps real changes, additions and removals', async t => {
  const { batches, send, row } = await fixture(t)
  const first = { ...initial, '/a': 'v1', '/b': 'v1' }
  const second = { '/': 'B', '/a': 'v2', '/temporary': 'v1' }
  const final = { ...initial, '/a': 'v3', '/new': 'v1' }
  await send(start, first, reply(202))
  const failedAt = start + 5 * minute
  await send(failedAt, second, reply(429))
  await send(failedAt + 5 * minute, first, reply(200))
  assert.deepEqual(row().pending, [])
  await send(failedAt + 10 * minute, final, reply(200))
  assert.deepEqual(row().pending, ['/a', '/b', '/new'])
  assert.equal(batches.length, 2)
  await send(failedAt + hour, final, reply(200))
  assert.deepEqual(batches.at(-1), [shop + '/a', shop + '/b', shop + '/new'])
  assert.deepEqual(JSON.parse(String(row().accepted_snapshot)), final)
  await send(failedAt + 2 * hour, final, reply(202))
  assert.equal(batches.length, 3)
})

test('IndexNow only acknowledges the successful batch and retries at most 50 paths at once', async t => {
  const { batches, send, row } = await fixture(t)
  const pages = Object.fromEntries(Array.from({ length: 63 }, (_, i) => ['/posts/p' + i, 'v1']))
  await send(start, pages, reply(200), blog)
  assert.equal(batches[0].length, 50)
  assert.equal(row(blog).pending.length, 13)
  await send(start + 5 * minute, pages, reply(429), blog)
  assert.equal(batches[1].length, 13)
  assert.equal(new Set(batches.flat()).size, 63)
  const retry = start + 5 * minute + hour
  await send(retry, pages, reply(202), blog)
  assert.equal(batches[2].length, 10)
  assert.equal(row(blog).pending.length, 3)
  await send(retry + 30 * minute - 1, pages, reply(200), blog)
  assert.equal(batches.length, 3)
  await send(retry + 30 * minute, pages, reply(200), blog)
  assert.deepEqual([...batches[2], ...batches[3]].sort(), batches[1])
  assert.equal(row(blog).retry_at, 0)
  assert.deepEqual(row(blog).pending, [])
  assert.deepEqual(JSON.parse(String(row(blog).accepted_snapshot)), pages)
})

test('IndexNow overlapping scans cannot lose a late 429 or send twice at the next retry', async t => {
  const { batches, send, row } = await fixture(t)
  const newer = { '/': 'B', '/new': '1' }
  let complete!: (response: Response) => void
  const slow = new Promise<Response>(resolve => { complete = resolve })
  const first = send(start, initial, slow)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(batches.length, 1)
  await send(start + 1000, newer, reply(200))
  complete(reply(429))
  await first
  assert.equal(row().last_status, 429)
  await send(start + 5 * minute, newer, reply(200))
  assert.equal(batches.length, 1)
  await Promise.all([send(start + hour, newer, reply(202)), send(start + hour, newer, reply(202))])
  assert.deepEqual(batches, [[shop + '/'], [shop + '/', shop + '/new']])
  assert.deepEqual(row().pending, [])
})

test('IndexNow upgrades legacy queues without resending known successes or losing unresolved deletions', async t => {
  const { db, batches, send, row } = await fixture(t)
  const snapshot = { ...initial, '/changed': 'v2' }
  db.prepare(`INSERT INTO search_publications(site,snapshot,pending,attempts,retry_at,last_status,last_sent,checked)
    VALUES(?,?,?,1,?,429,?,?)`)
    .run(shop, JSON.stringify(snapshot), JSON.stringify(['/removed', '/changed']), start + hour, start, start)
  await send(start + minute, snapshot, reply(200))
  assert.equal(batches.length, 0)
  assert.deepEqual(row().pending, ['/changed', '/removed'])
  await send(start + hour, snapshot, reply(200))
  assert.deepEqual(batches, [[shop + '/changed', shop + '/removed']])
  await send(start + 2 * hour, snapshot, reply(200))
  assert.equal(batches.length, 1)
})

test('IndexNow an expired lease after interrupted delivery retries only the unacknowledged change', async t => {
  const { db, batches, send, row } = await fixture(t)
  const next = { ...initial, '/new': 'v1' }
  db.prepare(`INSERT INTO search_publications(site,snapshot,pending,attempts,retry_at,checked,accepted_snapshot,lease_until)
    VALUES(?,?,?,0,0,?,?,?)`)
    .run(shop, JSON.stringify(next), '["/new"]', start, JSON.stringify(initial), start + minute)
  await send(start + 1000, next, reply(200))
  assert.equal(batches.length, 0)
  await send(start + 5 * minute, next, reply(202))
  assert.deepEqual(batches, [[shop + '/new']])
  assert.deepEqual(row().pending, [])
  assert.deepEqual(JSON.parse(String(row().accepted_snapshot)), next)
})

test('IndexNow delayed cron leases from actual dispatch and Retry-After starts at receipt', async t => {
  const { db, env } = await customerFixture()
  t.after(() => db.close())
  let at = start + 4 * minute
  let lease: unknown
  await publishChanges(env.INTEREST_DB, shop, 'fixture-key-only', initial, start, async () => {
    lease = db.prepare('SELECT lease_until FROM search_publications').get()?.lease_until
    at += 6000
    return reply(503, '7200')
  }, () => at)
  assert.equal(lease, start + 5 * minute)
  const row = db.prepare('SELECT retry_at, last_sent, lease_until FROM search_publications').get()!
  assert.equal(row.last_sent, at)
  assert.equal(row.retry_at, at + 2 * hour)
  assert.equal(row.lease_until, 0)
})

test('IndexNow waits at least ten minutes after a 429 even with a short Retry-After', async t => {
  const { batches, send, row } = await fixture(t)
  await send(start, initial, reply(429, '15'))
  assert.equal(row().retry_at, start + 10 * minute)
  await send(start + 5 * minute, initial, reply(200))
  assert.equal(batches.length, 1)
  await send(start + 10 * minute, initial, reply(200))
  assert.deepEqual(row().pending, [])
})

test('IndexNow probes one change per throttled host and drains 22 and 51 changes independently', async t => {
  const { batches, send, row } = await fixture(t)
  const pages = (folder: string, count: number) => ({
    ...initial, ...Object.fromEntries(Array.from({ length: count - 1 }, (_, i) => [folder + i, 'v2'])),
  })
  const storePages = pages('/help/h', 22)
  const blogPages = pages('/posts/p', 51)
  const due = start + hour + day
  for (const [origin, next] of [[shop, storePages], [blog, blogPages]] as const) {
    await send(start, next, reply(429), origin)
    await send(start + hour, next, reply(429), origin)
    await send(due - 1, next, reply(200), origin)
    assert.equal(row(origin).retry_at, due)
    assert.equal(row(origin).pending.length, Object.keys(next).length)
  }
  assert.deepEqual(batches.map(batch => batch.length), [22, 10, 50, 10])
  await send(due, storePages, reply(429), shop)
  await send(due, blogPages, reply(202), blog)
  assert.deepEqual(batches[4], [shop + '/help/h0'])
  assert.deepEqual(batches[5], [blog + '/posts/p0'])
  assert.deepEqual(row().pending, Object.keys(storePages).sort())
  assert.equal(row().retry_at, due + day)
  assert.deepEqual(JSON.parse(String(row(blog).accepted_snapshot)), { '/posts/p0': 'v2' })
  assert.equal(row(blog).pending.length, 50)
  for (let i = 1; i <= 5; i++) {
    const at = due + i * 30 * minute
    assert.equal(row(blog).retry_at, at)
    await send(at - 1, blogPages, reply(200), blog)
    await send(at, storePages, reply(200))
    assert.equal(batches.length, 5 + i)
    await send(at, blogPages, reply(200), blog)
    assert.equal(batches.at(-1)!.length, 10)
  }
  assert.deepEqual(batches.slice(5).flat().sort(), Object.keys(blogPages).map(path => blog + path).sort())
  assert.equal(row(blog).retry_at, 0)
  assert.deepEqual(row(blog).pending, [])
  assert.deepEqual(JSON.parse(String(row(blog).accepted_snapshot)), blogPages)
  await send(due + day, storePages, reply(200))
  assert.deepEqual(batches.at(-1), [shop + '/help/h0'])
  assert.equal(row().pending.length, 21)
  await send(due + day, {}, reply(200), blog)
  assert.equal(batches.at(-1)!.length, 50)
})

test('IndexNow skips removed articles for the probe, then drops reverted edits without duplicating the probe', async t => {
  const { batches, send, row } = await fixture(t)
  const before = { '/posts/old': '1', '/posts/edit': '1' }
  const after = { '/posts/edit': '2' }
  await send(start, before, reply(200))
  await send(start + minute, after, reply(429))
  await send(start + minute + hour, after, reply(429))
  const probeAt = start + minute + hour + day
  await send(probeAt, after, reply(200))
  assert.deepEqual(batches.at(-1), [shop + '/posts/edit'])
  assert.deepEqual(row().pending, ['/posts/old'])
  await send(probeAt + minute, { ...before, ...after }, reply(200))
  assert.equal(batches.length, 4)
  assert.deepEqual(row().pending, [])
  assert.equal(row().retry_at, 0)
})
