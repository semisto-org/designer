import { test } from 'node:test'
import assert from 'node:assert/strict'
import { areaOf, DENSITY, lengthOf, patchCount, rowSpots, softened, softenedRing, spacingOf } from '../../../app/frontend/relief/stroke/planting.ts'
import { daySuns, dayShade, ringAround } from '../../../app/frontend/relief/stroke/halo.ts'
import { sunPosition } from '../../../app/frontend/relief/sun.ts'

test('plants stand at the width of their grown crown, never on top of each other', () => {
  assert.equal(spacingOf(4, 'shrub'), 3.7)
  assert.equal(spacingOf(0.1, 'ground_cover'), 0.25)
  assert.equal(spacingOf(0.2, 'shrub'), 0.6)
})

test('a row keeps its spacing along a bend, and its plants stay put while the line grows', () => {
  const bend = Array.from({ length: 40 }, (_, k) => ({ x: 20 * Math.cos(k / 20), y: 20 * Math.sin(k / 20) }))
  const spots = rowSpots(bend, 3)
  assert.equal(spots.length, Math.floor(lengthOf(bend) / 3) + 1)
  assert.deepEqual(spots[0], bend[0])
  for (let k = 1; k < spots.length; k++) assert.ok(Math.abs(Math.hypot(spots[k].x - spots[k - 1].x, spots[k].y - spots[k - 1].y) - 3) < 0.05)
  const shorter = rowSpots(bend.slice(0, 25), 3)
  shorter.forEach((p, k) => assert.ok(Math.hypot(p.x - spots[k].x, p.y - spots[k].y) < 1e-9))
  assert.equal(rowSpots([{ x: 0, y: 0 }, { x: 1000, y: 0 }], 1).length, 60)
  assert.equal(rowSpots([{ x: 1, y: 2 }], 1).length, 1)
})

test('the tremor of the hand is softened, its ends stay where they were', () => {
  const shaky = Array.from({ length: 81 }, (_, k) => ({ x: k * 0.5, y: k % 2 ? 0.3 : -0.3 }))
  const soft = softened(shaky, 1)
  assert.deepEqual(soft[0], shaky[0])
  assert.ok(Math.abs(soft[soft.length - 1].x - 40) < 1e-9)
  assert.ok(soft.slice(3, -3).every((p) => Math.abs(p.y) < 0.2))
  const ring = softenedRing(ringAround({ x: 0, y: 0 }, 5, 90), 48)
  assert.equal(ring.length, 48)
  assert.ok(Math.abs(areaOf(ring) - Math.PI * 25) < 2)
})

test('a patch counts as the server does', () => {
  // The table itself is read against StrataDensity in test/models/strata_density_and_growth_test.rb.
  assert.equal(patchCount(100, DENSITY.shrub), 63)
  assert.equal(patchCount(11.88, DENSITY.ground_cover), 71)
  assert.equal(patchCount(3, DENSITY.canopy), 0)
})

test('December shades far to the north, June close by', () => {
  const [lat, lng] = [50.3, 4.9]
  const december = daySuns(2026, 12, 21, lat, lng, sunPosition)
  const june = daySuns(2026, 6, 21, lat, lng, sunPosition)
  assert.ok(december.length > 5 && june.length > december.length * 2)
  const foot = { x: 0, y: 0 }
  const [winter, summer] = [december, june].map((suns) => dayShade(foot, 3, 8, suns))
  const north = (ring: { x: number; y: number }[]) => -Math.min(...ring.map((p) => p.y))
  // At noon in December the sun stands at 16°: 8 m of tree shade about 28 m.
  assert.ok(north(winter) > 24 && north(winter) < 60, `${north(winter)}`)
  assert.ok(north(summer) < 12, `${north(summer)}`)
  // Never less than the crown itself, and nothing to the south of it.
  for (const p of [...winter, ...summer]) assert.ok(Math.hypot(p.x, p.y) >= 3 - 1e-9)
  assert.ok(Math.max(...winter.map((p) => p.y)) < 3.5)
  // Downhill to the north, the shadow runs further.
  const steep = dayShade(foot, 3, 8, december, (p) => Math.max(0, -p.y) * 0.1)
  assert.ok(north(steep) > north(winter) * 1.15)
  assert.deepEqual(dayShade(foot, 0, 0, december), [])
})
