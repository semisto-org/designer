import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lineProfile, profilePath, profileScale, profileSlopes, sampleAt } from '../../../app/frontend/map/drawing/profile.ts'
import { applyDesigns } from '../../../app/frontend/relief/design.ts'
import { toLngLat, toMercator, type GridMeta } from '../../../app/frontend/relief/grid.ts'

const [west, north] = toMercator(4.9, 50.3)
const meta: GridMeta = { west, north, step: 1 / Math.cos((50.3 * Math.PI) / 180), cols: 101, rows: 41, cellSizeM: 1 }
/** 100 m wide, going down 5 % to the east. */
const slope = Float32Array.from({ length: meta.cols * meta.rows }, (_, i) => 200 - (i % meta.cols) * 0.05)
const line = (...points: [number, number][]) => points.map(([x, y]) => toLngLat(meta, { x, y }))

test('reads the ground along the line, corners included', () => {
  const profile = lineProfile(meta, line([10, 20], [50, 20], [50, 30]), slope)
  assert.ok(profile)
  assert.ok(Math.abs(profile.lengthM - 50) < 0.05)
  assert.ok(Math.abs((sampleAt(profile, 0).z as number) - 199.5) < 0.01)
  assert.ok(Math.abs((sampleAt(profile, 40).z as number) - 197.5) < 0.02)
  // Across the slope after the corner: level.
  assert.ok(Math.abs((sampleAt(profile, 50).z as number) - 197.5) < 0.02)
  assert.equal(profile.change, null)
})

test('off the relief there is no ground, never the height of its edge', () => {
  const profile = lineProfile(meta, line([90, 20], [120, 20]), slope)
  assert.ok(profile)
  assert.equal(sampleAt(profile, 30).z, null)
  assert.ok(profileSlopes(profile.samples))
  const outside = lineProfile(meta, line([200, 20], [220, 20]), slope)
  assert.ok(outside)
  assert.equal(profileSlopes(outside.samples), null)
  assert.equal(profileScale(outside, { left: 0, right: 100, top: 0, bottom: 50 }), null)
})

test('the project digs a swale and heaps its berm along the line', () => {
  const swale = { id: 1, type: 'swale' as const, points: [{ x: 40, y: 0 }, { x: 40, y: 40 }], width: 4, depth: 0.5, berm: 0.4 }
  const { heights } = applyDesigns(slope, meta.cols, meta.rows, meta.cellSizeM, [swale])
  const profile = lineProfile(meta, line([10, 20], [70, 20]), slope, heights)
  assert.ok(profile?.change)
  assert.ok(profile.change.lowest < -0.3)
  assert.ok(profile.change.highest > 0.1)
  // Beside the works, nothing moves.
  const beside = lineProfile(meta, line([60, 20], [90, 20]), slope, heights)
  assert.equal(beside?.change, null)
})

// The same ground and figures as test/services/relief/profile_test.rb.
test('gives the rise, the mean slope and where the steepest stretch lies', () => {
  const bank = Array.from({ length: 41 }, (_, d) => ({ d, z: 100 - Math.max(0, Math.min(5, d - 20)) * 0.2 }))
  const slopes = profileSlopes(bank)
  assert.ok(slopes)
  assert.equal(slopes.riseM, -1)
  assert.equal(slopes.meanPct, -2.5)
  assert.ok(Math.abs(slopes.steepest.pct + 20) < 1e-6)
  assert.deepEqual([slopes.steepest.from, slopes.steepest.to], [20, 25])
})

test('a flat meadow stays flat on the drawing, and the line breaks off the relief', () => {
  const flat = lineProfile(meta, line([0, 5], [130, 5]), new Float32Array(meta.cols * meta.rows).fill(100).map((z, i) => z + (i % 2) * 0.05))
  assert.ok(flat)
  const scale = profileScale(flat, { left: 0, right: 130, top: 0, bottom: 100 })
  assert.ok(scale)
  assert.ok(Math.abs(scale.y(100) - scale.y(100.05)) < 3)
  assert.equal(profilePath(flat.samples, scale, 'z').match(/M/g)?.length, 1)
})

test('a line of no length has no profile', () => {
  assert.equal(lineProfile(meta, line([10, 10], [10, 10]), slope), null)
})
