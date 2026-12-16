import test from 'node:test'
import assert from 'node:assert/strict'
import { DECK_CYCLE_MS, deckFrame, deckPlayback, deckTimeline, fanFrame } from '../src/lib/subscription-motion.ts'

test('live catalogue changes rebind cards and prefer a purchasable tier without resetting on every poll', () => {
  const plus = { id: 'plus', name: 'Plus', price: 139, enabled: true }
  const pro = { id: 'pro-5x', name: 'Pro 5×', price: 699, enabled: true }
  const replacement = { id: 'pro-20x', name: 'Pro 10×', price: 1400, enabled: true }
  const pair = deckPlayback([plus, pro], false)
  assert.equal(pair.rotate, true)
  assert.equal(pair.first, 0)
  assert.deepEqual(deckPlayback([{ ...plus, price: 145 }, { ...pro }], false), pair)
  assert.notEqual(deckPlayback([plus, replacement], false).tiers, pair.tiers)
  assert.notEqual(deckPlayback([pro, plus], false).tiers, pair.tiers)
  assert.notEqual(deckPlayback([plus, { ...pro, enabled: false }], false).tiers, pair.tiers)
  assert.equal(deckPlayback([{ ...plus, enabled: false }, pro], false).first, 1)
  assert.equal(deckPlayback([{ ...plus, enabled: false }, { ...pro, enabled: false }], false).first, 0)
  assert.equal(deckPlayback([plus, pro], true).rotate, false)
  assert.equal(deckPlayback([], false).rotate, false)
  const single = deckPlayback([pro], false)
  assert.equal(single.rotate, false)
  assert.notEqual(single.tiers, pair.tiers)
  assert.notEqual(single.tiers, deckPlayback([pro, replacement], false).tiers)
})

test('empty decks have no frames and one tier stays centred and readable for every phase', () => {
  assert.deepEqual(fanFrame(254, 174, 185, 0), [])
  const single = [{ position: [8, 0, 0], scale: 1, z: 1, visible: true }]
  assert.deepEqual(fanFrame(254, 174, 185, 1), single)
  for (const time of [0, 3000, 3200, 4200, 5200, 5500, DECK_CYCLE_MS - 1]) {
    const { progress, phase } = deckTimeline(time)
    assert.deepEqual(deckFrame(0, progress, 174, phase, 0), [])
    assert.deepEqual(deckFrame(0, progress, 174, phase, 1), single)
  }
})

for (const count of [2, 3, 4]) {
  test(`${count} tiers reveal the next card before movement and wrap without an empty slot`, () => {
    for (let index = 0; index < count; index++) {
      const next = (index + 1) % count
      const rest = deckFrame(index, 0, 174, 'hold', count)
      assert.deepEqual(rest.map(p => p.visible), Array.from({ length: count }, (_, i) => i === index))
      for (const time of [3000, 3179, 3180, 3600, 4400, 5000, 5429, 5430, 5589, 5590, DECK_CYCLE_MS - 1]) {
        const { progress, phase } = deckTimeline(time)
        const frame = deckFrame(index, progress, 174, phase, count)
        assert.equal(frame.length, count)
        assert.equal(frame[next].visible, true)
        assert.equal(frame[index].visible, time < 5590)
        if (time < 3180) assert.deepEqual(frame.map(p => p.position), rest.map(p => p.position), 'text prepares while cards are still')
        if (!frame[index].visible) assert.equal(progress, 1, 'outgoing text cannot disappear before docking')
      }
      const end = deckFrame(index, 1, 174, 'hide', count), start = deckFrame(next, 0, 174, 'hold', count)
      end.forEach((p, i) => {
        p.position.forEach((v, axis) => assert.ok(Math.abs(v - start[i].position[axis]) < 1e-6))
        assert.equal(p.visible, start[i].visible)
        assert.equal(p.z, start[i].z)
      })
    }
  })

  test(`${count} tiers stay visible without overlap when expanded or motion is reduced`, () => {
    for (const width of [190, 220, 254, 294, 443]) {
      const fan = fanFrame(width, 174, 185, count)
      assert.equal(fan.length, count)
      assert.equal(fan.filter(p => p.visible).length, count)
      assert.equal(new Set(fan.map(p => p.position.join(','))).size, count)
      if (count === 2) assert.ok(fan.every(p => p.position[1] === 0), 'two cards share a centred row')
      if (count === 3) assert.equal(fan[2].position[0], 8, 'the last card is centred in its own row')
      const bounds = fan.map(({ position: [x, y, rotation], scale }) => {
        const angle = rotation * Math.PI / 180
        const halfWidth = (174 * Math.abs(Math.cos(angle)) + 110 * Math.abs(Math.sin(angle))) * scale / 2
        const halfHeight = (110 * Math.abs(Math.cos(angle)) + 174 * Math.abs(Math.sin(angle))) * scale / 2
        assert.ok(scale > 0 && scale <= .7, 'shrink the whole card, including its original typography')
        const left = width / 2 - 8 + x - halfWidth, top = 185 / 2 + y - halfHeight
        const right = left + 2 * halfWidth, bottom = top + 2 * halfHeight
        assert.ok(left >= 12 && right <= width - 12 + 1e-6, 'cards stay inside horizontal gutters')
        assert.ok(top >= 4 - 1e-6 && bottom <= 181 + 1e-6, 'cards stay inside the original 185px height')
        return { left, right, top, bottom }
      })
      assert.ok(bounds[1].left - bounds[0].right >= 12 - 1e-6, 'columns do not overlap')
      if (count > 2) assert.ok(bounds[2].top - bounds[0].bottom >= 12 - 1e-6, 'rows do not overlap')
      assert.equal(deckFrame(0, 0, 174, 'hold', count)[0].scale, 1, 'the resting stack retains its original size')
    }
  })
}
