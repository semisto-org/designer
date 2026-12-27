import { test } from 'node:test'
import assert from 'node:assert/strict'
import { footprintOf, footprintPolygon, headingOf } from '../../../app/frontend/map/drawing/footprint.ts'

const metres = ([a, b]: number[], [c, d]: number[]) => Math.hypot((c - a) * 111_320 * Math.cos((50.3 * Math.PI) / 180), (d - b) * 111_320)

test('an element takes the sizes of its card, its kind filling in', () => {
  assert.deepEqual(footprintOf('rect', { length_m: 3 }, { length_m: 2, width_m: 1.6 }), { round: false, length: 3, width: 1.6, heading: 180 })
  assert.deepEqual(footprintOf('disc', { diameter_m: '' }, { diameter_m: 1.2 }), { round: true, length: 1.2, width: 1.2, heading: 180 })
  assert.equal(footprintOf('rect', { dwelling_type: 'yurt', length_m: 6 }).round, true)
  assert.equal(footprintOf('rect', { dwelling_type: 'tent', length_m: 6 }).round, false)
  assert.equal(headingOf({ rotation_deg: -90 }), 270)
})

test('a gas tank is as large as its capacity asks', () => {
  const size = (capacity_l?: number) => footprintOf('tank', { capacity_l }, { capacity_l: 1600 })
  assert.equal(size().width, 1)
  assert.ok(size().length > 2 && size().length < 2.4)
  assert.ok(size(5000).length > size(2750).length && size(5000).width === 1.25)
  assert.ok(size(50_000).width < 2.5)
})

test('the outline has its true size, turned to the side it faces', () => {
  const at = [4.9, 50.3]
  const [a, b, c] = footprintPolygon(at, { round: false, length: 4, width: 1, heading: 0 }).coordinates[0]
  assert.ok(Math.abs(metres(a, b) - 4) < 0.01 && Math.abs(metres(b, c) - 1) < 0.01)
  assert.ok(Math.abs(a[1] - b[1]) < 1e-9, 'facing north, its front runs east to west')
  const [d, e] = footprintPolygon(at, { round: false, length: 4, width: 1, heading: 90 }).coordinates[0]
  assert.ok(Math.abs(d[0] - e[0]) < 1e-9, 'facing east, its front runs north to south')
  const ring = footprintPolygon(at, { round: true, length: 6, width: 6, heading: 0 }).coordinates[0]
  assert.deepEqual(ring[0], ring.at(-1))
  ring.forEach((p) => assert.ok(Math.abs(metres(at, p) - 3) < 0.01))
})
