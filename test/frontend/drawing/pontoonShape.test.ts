import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Polygon } from 'geojson'
import { pontoonGeometry, walkwayRing, walkwaySize } from '../../../app/frontend/map/drawing/pontoonShape.ts'

const area = (ring: { x: number; y: number }[]) =>
  Math.abs(ring.reduce((sum, a, i) => { const b = ring[(i + 1) % ring.length]; return sum + a.x * b.y - b.x * a.y }, 0)) / 2
const near = (a: number, b: number, by = 0.01) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`)

test('the walkway and its platform, at their size', () => {
  const line = [{ x: 0, y: 0 }, { x: 6, y: 0 }]
  near(area(walkwayRing(line, walkwaySize({ width_m: 1.5 }))), 9)
  near(area(walkwayRing(line, walkwaySize({ width_m: 1.5, platform_width_m: 3, platform_length_m: 2 }))), 15)
})

test('a platform narrower than the walkway is none, and wrong sizes fall back', () => {
  assert.equal(walkwaySize({ width_m: 2, platform_width_m: 1.5 }).platformWidth, 0)
  assert.deepEqual(walkwaySize({ width_m: 'wide' }), { width: 1.4, platformWidth: 0, platformLength: 2.5 })
})

test('a bend keeps the walkway its width, corners meeting', () => {
  const ring = walkwayRing([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }], walkwaySize({ width_m: 1 }))
  assert.equal(ring.length, 6)
  near(area(ring), 10)
})

test('on the map: a closed outline for a line, an outline left as drawn', () => {
  const walkway = pontoonGeometry({ geometry: { type: 'LineString', coordinates: [[4.9, 50.34], [4.9001, 50.34]] }, properties: { width_m: 2 } }) as Polygon
  assert.equal(walkway.type, 'Polygon')
  assert.deepEqual(walkway.coordinates[0][0], walkway.coordinates[0].at(-1))
  near(Math.abs(walkway.coordinates[0][0][1] - walkway.coordinates[0][3][1]) * 111_320, 2)
  const deck: Polygon = { type: 'Polygon', coordinates: [[[0, 0], [0, 1], [1, 1], [0, 0]]] }
  assert.equal(pontoonGeometry({ geometry: deck, properties: {} }), deck)
})
