import { test } from 'node:test'
import assert from 'node:assert/strict'
import { feature, Glass, lngLat, px, wait } from '../support/glass.ts'
import { BUTTON, seatsOf } from '../../../app/frontend/relief/repair/arc.ts'
import { clearOf } from '../../../app/frontend/relief/stroke/clear.ts'
import type { Px } from '../../../app/frontend/relief/stroke/recognise.ts'

const ROOMS = {
  'an iPad lying down': { left: 80, top: 70, right: 1180, bottom: 760 },
  'an iPad standing up': { left: 80, top: 70, right: 820, bottom: 1080 },
  'a Mac': { left: 100, top: 70, right: 1400, bottom: 860 },
}
const under = (spots: readonly Px[], p: Px, air = 0) => spots.some((s) => Math.abs(p.x - s.x) < BUTTON.side + air && p.y > s.y - BUTTON.up - air && p.y < s.y + BUTTON.down + air)
/** The handles of a patch `long` pixels wide around `at`: its corners and the middle of its sides. */
const patch = (at: Px, long: number, tall: number): Px[] => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((k) => (i || k ? [{ x: at.x + (i * long) / 2, y: at.y + (k * tall) / 2 }] : [])))

for (const [name, room] of Object.entries(ROOMS)) {
  test(`no button on a handle, on ${name}: wherever the patch lies and whatever its size`, () => {
    for (let x = room.left + 60; x < room.right - 60; x += 90) for (let y = room.top + 60; y < room.bottom - 60; y += 90) {
      for (const [long, tall] of [[30, 20], [120, 70], [260, 130], [420, 180]]) {
        const at = { x, y }
        const half = Math.hypot(long, tall) / 2 + 14
        // Too large for a ring around it, it is held by a small one where it was touched.
        const radius = half > 150 ? 54 : Math.max(46, half)
        const knob = { x: x + Math.cos(Math.PI / 4) * (radius + 2), y: y + Math.sin(Math.PI / 4) * (radius + 2) }
        const { spots } = seatsOf({ at, radius }, 4, room, [...patch(at, long, tall), knob])
        for (const p of [...patch(at, long, tall), knob]) assert.ok(!under(spots, p), `${long}×${tall} at ${x},${y}: a button on ${p.x},${p.y}`)
        for (const s of spots) assert.ok(s.x >= room.left && s.x <= room.right && s.y >= room.top && s.y <= room.bottom)
        for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= 48 || Math.abs(a.y - b.y) >= 48, `two buttons on one another at ${x},${y}`)
      }
    }
  })
}

test('above when nothing is in the way, and they stay on their side while it serves', () => {
  const room = ROOMS['a Mac']
  const [at, radius] = [{ x: 700, y: 400 }, 60]
  const free = seatsOf({ at, radius }, 4, room, [])
  assert.ok(free.spots.every((s) => s.y < at.y))
  assert.deepEqual(free.spots.map((s) => s.x), free.spots.map((s) => s.x).sort((a, b) => a - b))
  const below = seatsOf({ at, radius }, 4, room, [{ x: 700, y: 290 }]).side
  assert.notEqual(below, free.side)
  assert.equal(seatsOf({ at, radius }, 4, room, [], below).side, below)
})

const ring = (x: number, y: number, half: number) => [[x - half, y - half], [x + half, y - half], [x + half, y + half], [x - half, y + half], [x - half, y - half]].map(([a, b]) => lngLat({ x: a, y: b }))

test('seen from afar, a small pond is carried by its middle, a large one still pulled by its corners', async () => {
  const pond = (half: number) => feature(1, { type: 'Polygon', coordinates: [ring(50, 50, half)] }, 'pond', 'water')
  const drag = async (half: number, from: Px) => {
    const glass = new Glass([pond(half)], { under: () => [1] })
    glass.hand.take([1])
    await wait(40)
    const pen = { pointerType: 'pen' }
    glass.down(1, from, pen)
    for (let k = 1; k <= 6; k++) glass.move(1, { x: from.x + k * 10, y: from.y }, pen)
    glass.up(1, { x: from.x + 60, y: from.y }, pen)
    const did = glass.did.map((one) => one.label)
    glass.dispose()
    return did.join()
  }
  const middle = px(50, 50)
  assert.match(await drag(2, { x: middle.x + 2, y: middle.y - 1 }), /déplacement/)
  assert.doesNotMatch(await drag(8, px(58, 58)), /déplacement/)
})

test('a card finds the one free place of a crowded picture, off the handles', () => {
  const frame = { left: 0, top: 0, right: 1000, bottom: 700 }
  const card = { w: 300, h: 120 }
  const handles: Px[] = []
  for (let x = 0; x <= 1000; x += 60) for (let y = 0; y <= 700; y += 60) if (!(x > 560 && x < 960 && y > 380 && y < 600)) for (let k = 0; k < 8; k++) handles.push({ x, y })
  const at = clearOf(card, frame, { x: 200, y: 200 }, handles)
  assert.ok(handles.every((p) => p.x < at.x || p.x > at.x + card.w || p.y < at.y || p.y > at.y + card.h), JSON.stringify(at))
})

test('a question about another element leaves the handles of what is in hand free', async () => {
  const glass = new Glass([feature(1, { type: 'Polygon', coordinates: [ring(50, 50, 8)] }, 'pond', 'water')], { under: () => [1] })
  assert.deepEqual(glass.hand.handles(), [])
  glass.hand.take([1])
  await wait(40)
  glass.hand.step(performance.now())
  const handles = glass.hand.handles()
  const { turn } = glass.hand.at!.knobs
  assert.ok(turn && handles.filter((p) => p.x === turn.x && p.y === turn.y).length > 1, 'a knob weighs more than a point of the ring')
  const card = { w: 200, h: 90 }
  const at = clearOf(card, { left: 0, top: 0, right: 1400, bottom: 900 }, turn, handles)
  assert.ok(handles.every((p) => p.x < at.x || p.x > at.x + card.w || p.y < at.y || p.y > at.y + card.h), JSON.stringify(at))
  glass.dispose()
})
