import assert from 'node:assert/strict'
import { test } from 'node:test'
import { kindsDrawn, nextSpeed, rainPhase, rainProgress, sunDayOfSeason, sunPath, waterShares } from '../../../app/frontend/relief/panel/logic.ts'
import { aspectColor, groundPreviews } from '../../../app/frontend/relief/panel/previews.ts'

test('the shares of the rain are whole percents that add up to a hundred', () => {
  const shares = waterShares({ infiltrated: 1, stored: 1, outflow: 1 })
  assert.equal(shares.reduce((sum, s) => sum + s.percent, 0), 100)
  assert.deepEqual(waterShares({ infiltrated: 62, stored: 27, outflow: 11 }).map((s) => s.percent), [62, 27, 11])
})

test('before the first drop, and with a rounding below zero, nothing is divided by nothing', () => {
  assert.deepEqual(waterShares({ infiltrated: 0, stored: 0, outflow: 0 }).map((s) => s.percent), [0, 0, 0])
  assert.deepEqual(waterShares({ infiltrated: 5, stored: -0.001, outflow: 0 }).map((s) => s.percent), [100, 0, 0])
})

test('a shower is set, falls, waits, then runs off', () => {
  assert.equal(rainPhase(null, false), 'idle')
  assert.equal(rainPhase({ time: 0, raining: true }, false), 'idle')
  assert.equal(rainPhase({ time: 0, raining: true }, true), 'raining')
  assert.equal(rainPhase({ time: 60, raining: true }, true), 'raining')
  assert.equal(rainPhase({ time: 60, raining: true }, false), 'paused')
  assert.equal(rainPhase({ time: 4000, raining: false }, true), 'after')
  assert.equal(rainPhase({ time: 4000, raining: false }, false), 'after')
})

test('the shower\'s progress stops at its end', () => {
  assert.equal(rainProgress(900, 30), 0.5)
  assert.equal(rainProgress(9000, 30), 1)
})

test('the speeds go round', () => {
  assert.equal(nextSpeed([1, 4, 12], 4), 12)
  assert.equal(nextSpeed([1, 4, 12], 12), 1)
})

test('the sun follows the season, and stays on today while it is today\'s season', () => {
  assert.equal(sunDayOfSeason('winter', 'today', 'winter'), 'today')
  assert.equal(sunDayOfSeason('summer', 'today', 'winter'), 'summer')
  assert.equal(sunDayOfSeason('autumn', 'summer', 'winter'), 'equinox')
  assert.equal(sunDayOfSeason('spring', 'winter', 'winter'), 'equinox')
})

test('the winter sun stays lower than the one of summer, and moves from left to right', () => {
  const yvoir: [number, number] = [4.88, 50.33]
  const winter = sunPath(new Date('2026-12-20T23:00:00Z'), yvoir, { min: 520, max: 995 })
  const summer = sunPath(new Date('2026-06-20T22:00:00Z'), yvoir, { min: 330, max: 1320 })
  const highest = (arc: typeof winter, from: number, to: number) => Math.min(...Array.from({ length: 40 }, (_, i) => arc.at(from + ((to - from) * i) / 39)[1]))
  assert.ok(highest(winter, 520, 995) > highest(summer, 330, 1320) + 20)
  assert.ok(winter.at(600)[0] < winter.at(900)[0])
  assert.match(winter.path, /^M[\d.]+ [\d.]+L/)
})

test('what is drawn is counted by kind, without the boundary', () => {
  const feature = (kind: string | null) => ({ properties: { kind } })
  assert.deepEqual(
    kindsDrawn([feature('pond'), feature('bench'), feature('bench'), feature('boundary'), feature(null)], new Set(['boundary'])),
    [['bench', 2], ['pond', 1]],
  )
})

// A valley of 60 × 40 cells: a slope to the south, and one to the north.
const cols = 60
const rows = 40
const heights = Float32Array.from({ length: cols * rows }, (_, i) => Math.abs(Math.floor(i / cols) - 20) * 2)
const land = { heights, surface: null, landcover: null, landcoverColor: (): [number, number, number] => [10, 20, 30], cols, rows, cell: 2 }

test('each ground gets a picture of this very place', () => {
  const previews = groundPreviews({ ...land, surface: heights.map((h) => h + 10), landcover: new Uint8Array(cols * rows) })
  assert.deepEqual(Object.keys(previews).sort(), ['altitude', 'aspect', 'blocks', 'canopy', 'frost', 'landcover', 'wetness'])
  for (const { cols: c, rows: r, rgb } of Object.values(previews)) assert.equal(rgb.length, c * r * 3)
})

test('without a surface model nor a land cover, their pictures are left out', () => {
  const previews = groundPreviews(land)
  assert.equal(previews.canopy, undefined)
  assert.equal(previews.landcover, undefined)
  assert.ok(previews.blocks)
})

test('a flat place gives pictures too', () => {
  const { altitude } = groundPreviews({ ...land, heights: new Float32Array(cols * rows) })
  assert.ok(altitude!.rgb.some((v) => v > 0))
})

test('a slope to the south is warmer than one to the north', () => {
  const south = aspectColor(Math.PI, 0.3)
  const north = aspectColor(0, 0.3)
  assert.ok(south[0] > north[0] && south[2] < north[2])
})
