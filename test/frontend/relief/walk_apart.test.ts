import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apart, FINGER_PX, folded, type Spot } from '../../../app/frontend/relief/walk/page/apart.ts'

const phone = { width: 390, height: 420 }
const closest = (spots: Spot[]) => Math.min(...spots.flatMap((a, i) => spots.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))))

test('numbers with room stay on their place', () => {
  const places = [{ x: 60, y: 60 }, { x: 160, y: 60 }, { x: 60, y: 200 }]
  assert.deepEqual(apart(places, phone), places)
})

test('two places nearly the same keep two numbers 44 px wide that never overlap', () => {
  const spots = apart([{ x: 200, y: 200 }, { x: 206, y: 203 }], phone)
  assert.ok(closest(spots) >= 44, String(closest(spots)))
  // Each a little way from its own place, on its own side.
  assert.ok(spots[0].x < spots[1].x)
  assert.ok(Math.hypot(spots[0].x - 200, spots[0].y - 200) < FINGER_PX)
})

test('one on the other: side by side, in the order of the walk', () => {
  const spots = apart([{ x: 200, y: 200 }, { x: 200, y: 200 }], phone)
  assert.ok(spots[0].x < spots[1].x)
  assert.ok(closest(spots) >= 44)
})

test('a handful together, and near the edge of a phone', () => {
  const crowd = apart([{ x: 200, y: 200 }, { x: 210, y: 204 }, { x: 196, y: 215 }, { x: 214, y: 220 }, { x: 205, y: 190 }], phone)
  assert.ok(closest(crowd) >= 44, String(closest(crowd)))
  const edge = apart([{ x: 3, y: 5 }, { x: 8, y: 9 }], phone)
  assert.ok(closest(edge) >= 44, String(closest(edge)))
  assert.ok(edge.every(({ x, y }) => x >= FINGER_PX / 2 - 0.5 && y >= FINGER_PX / 2 - 0.5), JSON.stringify(edge))
})

test('a place out of the picture is not pulled into it', () => {
  assert.deepEqual(apart([{ x: -80, y: 40 }], phone), [{ x: -80, y: 40 }])
})

test('words fold where they would hide a number, or one another', () => {
  const paper = { left: 100, top: 100, right: 280, bottom: 170 }
  assert.deepEqual(folded([paper], [{ x: 200, y: 140 }]), [true])
  assert.deepEqual(folded([paper], [{ x: 200, y: 240 }]), [false])
  assert.deepEqual(folded([paper, { left: 260, top: 150, right: 380, bottom: 200 }], []), [true, true])
  assert.deepEqual(folded([], [{ x: 0, y: 0 }]), [])
})
