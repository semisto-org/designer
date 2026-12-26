import { test } from 'node:test'
import assert from 'node:assert/strict'
import { between, holdsWater, readSheet, wetSquares } from '../../../app/frontend/territories/storm/sheet.ts'
import { doubtOf } from '../../../app/frontend/territories/storm/doubtful.ts'

const COLS = 20
const ROWS = 10

function packed(surface: Record<number, number>, film: Record<number, number>) {
  const bytes = new ArrayBuffer(COLS * ROWS * 3)
  Object.entries(surface).forEach(([i, value]) => { new Uint16Array(bytes, 0, COLS * ROWS)[Number(i)] = value })
  Object.entries(film).forEach(([i, value]) => { new Uint8Array(bytes, COLS * ROWS * 2)[Number(i)] = value })
  return bytes
}

test('a sheet holds the standing water, then the thin water that runs', () => {
  const sheet = readSheet(packed({ 21: 10_250 }, { 199: 40 }), { cols: COLS, rows: ROWS })
  assert.equal(sheet.surface[21], 10_250)
  assert.equal(sheet.film[199], 40)
  assert.throws(() => readSheet(new ArrayBuffer(12), { cols: COLS, rows: ROWS }))
})

test('dry land is not drawn', () => {
  // Standing water in the first square, water thick enough in the last, too thin elsewhere.
  const sheet = readSheet(packed({ 21: 10_250 }, { 199: 40, 10: 2 }), { cols: COLS, rows: ROWS })
  const wet = wetSquares(sheet, COLS, ROWS, 5)
  assert.deepEqual([...wet], [1, 0, 0, 0, 0, 1])
  assert.equal(holdsWater(wet, COLS, ROWS, [0, 0, 7, 7]), true)
  assert.equal(holdsWater(wet, COLS, ROWS, [8, 0, 15, 9]), false)
  assert.equal(holdsWater(wet, COLS, ROWS, [-50, -50, 90, 90]), true)
})

test('a moment lies between two hours', () => {
  assert.deepEqual(between(3.25, 54), [3, 4, 0.25])
  assert.deepEqual(between(99, 54), [52, 53, 1])
  assert.deepEqual(between(-1, 54), [0, 1, 0])
  assert.deepEqual(between(0, 1), [0, 0, 0])
})

test('a river worked out far from its gauge is named, the farthest first', () => {
  const gauge = (name: string, peak: number) => ({ name, river: name, km2: 50, peak, volume: 1, late: 0, whole: true })
  const check = (...peaks: number[]) => ({ seen_ha: 10, found_share: 0.8, gauges: peaks.map((peak, k) => gauge(`G${k}`, peak)) })
  assert.equal(doubtOf(undefined), null)
  assert.equal(doubtOf(check(0.75, 1.1, 1.4)), null, 'as near as it gets')
  assert.deepEqual([doubtOf(check(1.5, 0.49, 1.05))].map((doubt) => [doubt?.worst.name, doubt?.useless]), [['G1', false]])
  assert.equal(doubtOf(check(3, 0.2))?.useless, true)
})
