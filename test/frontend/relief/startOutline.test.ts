import assert from 'node:assert/strict'
import { test } from 'node:test'
import { areaOnGlobe } from '../../../app/frontend/relief/start/area.ts'
import { contains, cornersOf, crossesAt, draped, flatArea, geometryOf, gripAt, middleOf, pulled, redrawn, roomLeft, shapeOf, without, type Shape } from '../../../app/frontend/relief/start/outline.ts'
import { toMercator, type GridMeta } from '../../../app/frontend/relief/grid.ts'

const [west, north] = toMercator(4.96, 50.32)
const COS = Math.cos((50.32 * Math.PI) / 180)
const meta: GridMeta = { west, north, step: 1 / COS, cols: 301, rows: 301, cellSizeM: 1 }
const square = (): Shape => [[[{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }, { x: 100, y: 200 }]]]
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`)

test('the area is the one PostGIS writes down', () => {
  const polygon = (...rings: number[][][]) => ({ type: 'Polygon' as const, coordinates: rings })
  // ST_Area(…::geography), PostGIS 3
  near(areaOnGlobe(polygon([[4.96, 50.318], [4.9625, 50.3179], [4.963, 50.3192], [4.9611, 50.3199], [4.96, 50.318]])), 30421.46991878748, 0.01)
  near(areaOnGlobe(polygon([[4.9615, 50.3187], [4.9616, 50.3187], [4.9616, 50.3188], [4.9615, 50.3188], [4.9615, 50.3187]])), 79.22239252924919, 0.001)
  const holed = polygon([[5, 43], [5.02, 43.001], [5.021, 43.015], [5.001, 43.012], [5, 43]], [[5.005, 43.004], [5.008, 43.004], [5.008, 43.006], [5.005, 43.006], [5.005, 43.004]])
  near(areaOnGlobe(holed), 2282513.417499125, 5)
  near(areaOnGlobe({ type: 'MultiPolygon', coordinates: [holed.coordinates, polygon([[4.9615, 50.3187], [4.9616, 50.3187], [4.9616, 50.3188], [4.9615, 50.3187]]).coordinates] }), 2282513.4 + 39.6, 5)
  assert.equal(areaOnGlobe(null), 0)
})

test('a corner nobody touched keeps the coordinates it came with', () => {
  const ring = [[4.9612345678, 50.3187654321], [4.9625, 50.3179], [4.963, 50.3192], [4.9612345678, 50.3187654321]]
  const shape = shapeOf(meta, { type: 'Polygon', coordinates: [ring] })
  assert.equal(shape[0][0].length, 3)
  const moved = pulled(shape, { is: 'corner', place: { polygon: 0, ring: 0, index: 1 } }, { x: 150, y: 220 })
  const back = geometryOf(meta, moved)!.coordinates[0][0]
  assert.deepEqual(back[0], ring[0])
  assert.deepEqual(back[2], ring[2])
  assert.deepEqual(back[3], back[0])
  assert.notDeepEqual(back[1], ring[1])
})

test('the hand takes the nearest corner, or makes one on a side', () => {
  const shape = square()
  const corner = gripAt(shape, { x: 104, y: 103 }, 8)!
  assert.equal(corner.is, 'corner')
  assert.equal(corner.place.index, 0)
  const side = gripAt(shape, { x: 203, y: 150 }, 8)!
  assert.deepEqual([side.is, side.place.index, side.at], ['side', 1, { x: 200, y: 150 }])
  assert.equal(gripAt(shape, { x: 150, y: 150 }, 8), null)
  const more = pulled(shape, side, { x: 230, y: 150 })
  assert.equal(more[0][0].length, 5)
  near(flatArea(more[0][0]), 10_000 + 1500, 1e-6)
  assert.equal(shape[0][0].length, 4)
})

test('a corner goes, but never the last three', () => {
  const three = without(square(), { polygon: 0, ring: 0, index: 2 })!
  assert.equal(three[0][0].length, 3)
  assert.equal(without(three, { polygon: 0, ring: 0, index: 0 }), null)
})

test('an outline that crosses itself is seen at the corner that does it', () => {
  const place = { polygon: 0, ring: 0, index: 0 }
  assert.equal(crossesAt(square(), place), false)
  assert.equal(crossesAt(pulled(square(), { is: 'corner', place }, { x: 260, y: 150 }), place), true)
})

test('a loop of the hand becomes the few corners it goes by', () => {
  // A square walked by a hand that trembles by half a metre, started in the middle of a side.
  const way = []
  const ring = [[150, 100], [200, 100], [200, 200], [100, 200], [100, 100], [148, 100]]
  for (let i = 1; i < ring.length; i++) {
    for (let k = 0; k < 40; k++) way.push({ x: ring[i - 1][0] + ((ring[i][0] - ring[i - 1][0]) * k) / 40 + Math.sin(k * 7 + i) * 0.5, y: ring[i - 1][1] + ((ring[i][1] - ring[i - 1][1]) * k) / 40 + Math.cos(k * 5 + i) * 0.5 })
  }
  const corners = cornersOf(way, 2)!
  assert.ok(corners.length >= 4 && corners.length <= 6, `${corners.length} corners`)
  near(flatArea(corners), 10_000, 250)
  assert.equal(cornersOf([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }], 0.5), null)
})

test('one side drawn again replaces that side only', () => {
  const line = [{ x: 199, y: 130 }, { x: 215, y: 131 }, { x: 230, y: 150 }, { x: 215, y: 169 }, { x: 201, y: 170 }]
  const next = redrawn(square(), line, 6, 1)!
  assert.ok(flatArea(next[0][0]) > 10_000)
  near(flatArea(next[0][0]), 10_000 + 40 * 15 + 15 * 19, 60)
  for (const corner of square()[0][0]) assert.ok(next[0][0].some((p) => p.x === corner.x && p.y === corner.y))
  // Bitten the other way, across a corner.
  const bite = redrawn(square(), [{ x: 199, y: 170 }, { x: 170, y: 172 }, { x: 171, y: 201 }], 6, 1)!
  near(flatArea(bite[0][0]), 10_000 - 900, 60)
  assert.equal(redrawn(square(), [{ x: 150, y: 150 }, { x: 160, y: 160 }], 6, 1), null)
})

test('what lies inside, how far the edge of the relief is, points to lay the line on the ground', () => {
  assert.equal(contains(square(), { x: 150, y: 150 }), true)
  assert.equal(contains(square(), { x: 90, y: 150 }), false)
  const holed: Shape = [[square()[0][0], [{ x: 140, y: 140 }, { x: 160, y: 140 }, { x: 160, y: 160 }, { x: 140, y: 160 }]]]
  assert.equal(contains(holed, { x: 150, y: 150 }), false)
  assert.equal(roomLeft(meta, square()), 100)
  assert.equal(roomLeft(meta, [[[{ x: -12, y: 4 }, { x: 20, y: 4 }, { x: 20, y: 30 }]]]), -12)
  const laid = draped(square()[0][0], 5)
  assert.equal(laid.length, 80)
  assert.deepEqual(middleOf(square()), { x: 150, y: 150 })
})
