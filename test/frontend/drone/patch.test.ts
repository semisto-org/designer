import { test } from 'node:test'
import assert from 'node:assert/strict'
import { intersect, planPatch, TILE_PX } from '../../../app/frontend/drone/patch.ts'

const WORLD = 2 * Math.PI * 6378137
const HALF = WORLD / 2
/** The land under tile x/y at zoom z. */
const tileArea = (z: number, x: number, y: number) => {
  const side = WORLD / 2 ** z
  return { west: x * side - HALF, east: (x + 1) * side - HALF, north: HALF - y * side, south: HALF - (y + 1) * side }
}

test('one tile of land is painted from that tile, whole and at its own size', () => {
  const plan = planPatch(tileArea(18, 134500, 88200), { min: 0, max: 18 }, 4096)
  assert.deepEqual([plan.z, plan.x0, plan.x1, plan.y0, plan.y1], [18, 134500, 134500, 88200, 88200])
  assert.deepEqual([plan.width, plan.height, Math.round(plan.tileSize)], [TILE_PX, TILE_PX, TILE_PX])
  assert.ok(Math.abs(plan.left) < 0.01 && Math.abs(plan.top) < 0.01)
})

test('the finest zoom that holds in the canvas is read, never beyond the flight', () => {
  const area = tileArea(18, 134500, 88200)
  assert.equal(planPatch(area, { min: 0, max: 23 }, 1025).z, 20)
  assert.equal(planPatch(area, { min: 0, max: 19 }, 4096).z, 19)
  const plan = planPatch(area, { min: 0, max: 23 }, 1025)
  assert.ok(Math.max(plan.width, plan.height) <= 1025)
  assert.equal((plan.x1 - plan.x0 + 1) * (plan.y1 - plan.y0 + 1), 16)
})

test('a land too wide for the coarsest zoom is painted smaller', () => {
  const plan = planPatch(tileArea(10, 520, 340), { min: 14, max: 20 }, 1024)
  assert.equal(plan.z, 14)
  assert.equal(plan.width, 1024)
  assert.equal(Math.round(plan.tileSize), 64)
})

test('the first tile starts before the edge of a land that begins inside it', () => {
  const tile = tileArea(20, 538000, 352800)
  const quarter = (tile.east - tile.west) / 4
  const plan = planPatch({ ...tile, west: tile.west + quarter }, { min: 0, max: 20 }, 256)
  assert.equal(plan.x0, 538000)
  assert.ok(Math.abs(plan.left + 64) < 0.01)
  assert.equal(plan.width, 192)
})

test('lands that do not meet share nothing', () => {
  assert.equal(intersect(tileArea(18, 10, 10), tileArea(18, 12, 10)), null)
  assert.equal(intersect(tileArea(18, 10, 10), tileArea(18, 11, 10)), null)
  assert.deepEqual(intersect(tileArea(18, 10, 10), tileArea(17, 5, 5)), tileArea(18, 10, 10))
})
