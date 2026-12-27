import { test } from 'node:test'
import assert from 'node:assert/strict'
import { onPontoon, pontoons } from '../../../app/frontend/relief/pontoons.ts'
import { toLngLat, toMercator, type GridMeta } from '../../../app/frontend/relief/grid.ts'

const [x, y] = toMercator(4.9, 50.34)
const meta: GridMeta = { west: x, north: y, step: 1 / Math.cos((50.34 * Math.PI) / 180), cols: 100, rows: 100, cellSizeM: 1 }
const at = (px: number, py: number) => toLngLat(meta, { x: px, y: py })
const outline = (...points: [number, number][]) => ({ type: 'Polygon' as const, coordinates: [[...points, points[0]].map(([a, b]) => at(a, b))] })
const line = (...points: [number, number][]) => ({ type: 'LineString' as const, coordinates: points.map(([a, b]) => at(a, b)) })
const pond = { geometry: outline([20, 20], [40, 20], [40, 40], [20, 40]), properties: { id: 1, kind: 'pond' } }
const near = (a: number, b: number, by = 0.05) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`)

test('a walkway stands in the pond it runs over, boards across it at its width', () => {
  const [pontoon] = pontoons(meta, [pond, { geometry: line([18, 30], [26, 30]), properties: { id: 2, kind: 'pontoon', width_m: 1.6 } }])
  assert.equal(pontoon.featureId, 2)
  assert.equal(pontoon.pond?.length, 4)
  assert.equal(pontoon.rise, 0.35)
  assert.equal(pontoon.boards.length, 52)
  pontoon.boards.forEach((board) => near(board.length, 1.6))
  assert.equal(pontoon.rails.length, 0)
  assert.ok(onPontoon(pontoon, 22, 30.7))
  assert.ok(!onPontoon(pontoon, 22, 31))
  assert.ok(!onPontoon(pontoon, 27, 30))
})

test('a platform goes on beyond the end of the line; the far side keeps no railing', () => {
  const [pontoon] = pontoons(meta, [pond, { geometry: line([18, 30], [26, 30]), properties: { kind: 'pontoon', platform_width_m: 3, platform_length_m: 2.5, railing: 'both_sides' } }])
  assert.equal(pontoon.outlines.length, 2)
  assert.ok(onPontoon(pontoon, 28, 31.3))
  assert.equal(pontoon.rails.length, 4)
  pontoon.rails.forEach(([a, b]) => near(a.y, b.y))
})

test('a deck drawn as an outline keeps its railing over the water only', () => {
  const [pontoon] = pontoons(meta, [pond, { geometry: outline([18, 28], [24, 28], [24, 32], [18, 32]), properties: { kind: 'pontoon', railing: 'one_side', wood: 'oak' } }])
  assert.equal(pontoon.wood, 'oak')
  assert.equal(pontoon.rails.length, 3)
})

test('a draft, a pontoon taken away and one without a pond', () => {
  const geometry = line([60, 60], [66, 60])
  assert.equal(pontoons(meta, [{ geometry, properties: { kind: 'pontoon', status: 'draft' } }, { geometry, properties: { kind: 'pontoon', removed_on: '2026-01-01' } }]).length, 0)
  assert.equal(pontoons(meta, [pond, { geometry, properties: { kind: 'pontoon' } }])[0].pond, null)
})
