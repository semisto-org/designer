import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cellsOf, count, STORM, sunOn, type SunLand, type Told } from '../../../app/frontend/relief/ideas/figures.ts'
import { pairPlaces, placesOf } from '../../../app/frontend/relief/ideas/places.ts'
import { heldAfter, type RainLand } from '../../../app/frontend/relief/rainRun.ts'
import { applyDesigns, type Design } from '../../../app/frontend/relief/design.ts'
import type { GridMeta } from '../../../app/frontend/relief/grid.ts'
import type { ScenePlant } from '../../../app/frontend/relief/growth.ts'

const COLS = 80
const ROWS = 80
const LAT = 50.3
const LNG = 4.96
const R = 6378137
const RAD = Math.PI / 180
const west = R * LNG * RAD
const north = R * Math.log(Math.tan(Math.PI / 4 + (LAT * RAD) / 2))
const meta = { cols: COLS, rows: ROWS, west, north, step: 1 / Math.cos(LAT * RAD), cellSizeM: 1 } as unknown as GridMeta
/** A corner of the ground, metres from the grid's own. */
const lngLat = (x: number, y: number): [number, number] => {
  const [mx, my] = [west + x * meta.step, north - y * meta.step]
  return [mx / R / RAD, (2 * Math.atan(Math.exp(my / R)) - Math.PI / 2) / RAD]
}
const square = (x: number, y: number, side: number) => ({ type: 'Polygon' as const, coordinates: [[[x, y], [x + side, y], [x + side, y + side], [x, y + side], [x, y]].map(([a, b]) => lngLat(a, b))] })

const flat = new Float32Array(COLS * ROWS).fill(100)
const sunLand = (plants: ScenePlant[]): SunLand => ({
  meta, base: flat, plants, altitudes: Float32Array.from(plants, () => 100), lat: LAT, lng: LNG,
  days: { summer: { start: Date.UTC(2026, 5, 20, 22), month: 6 }, winter: { start: Date.UTC(2026, 11, 20, 23), month: 12 } },
})
/** A tall tree just south of the bed. */
const tree = (x: number, y: number, foliage = 'deciduous'): ScenePlant => ({ x, y, form: 'tree', strata: 'canopy', heightM: 14, spreadM: 12, maturityYears: 15, training: 'free', start: 0, foliage } as unknown as ScenePlant)

test('a place is its cells, a point the one it stands on, and nothing off the land', () => {
  assert.equal(cellsOf(meta, square(20, 20, 10)).length >= 90, true)
  assert.deepEqual(cellsOf(meta, { type: 'Point', coordinates: lngLat(12, 34) }), [34 * COLS + 12])
  assert.deepEqual(cellsOf(meta, { type: 'Point', coordinates: lngLat(-40, 34) }), [])
})

test('open ground has all the sun of the day; a tree south of the bed takes some, in December only if it keeps its leaves', async () => {
  const places = [{ key: 'bed', cells: cellsOf(meta, square(36, 30, 6)) }]
  const open = await sunOn(sunLand([]), places, 15, 'summer')
  assert.ok(Math.abs(open.hours.bed - open.daylight) < 0.5, `${open.hours.bed} of ${open.daylight}`)
  assert.ok(open.daylight > 15 && open.daylight < 17)

  const on = async (plants: ScenePlant[], day: 'summer' | 'winter') => (await sunOn(sunLand(plants), places, 15, day)).hours.bed
  assert.ok(await on([tree(39, 42)], 'summer') < open.hours.bed - 0.5)
  const bare = await on([], 'winter')
  assert.equal(await on([tree(39, 42)], 'winter'), bare)
  assert.ok(await on([tree(39, 42, 'evergreen')], 'winter') < bare - 1)
})

const swale: Design = { id: 'swale', type: 'swale', points: [{ x: 10, y: 60 }, { x: 70, y: 60 }], width: 1.2, depth: 0.4, berm: 0.4, capacity: 14.4 }
const pond: Design = { id: 'pond', type: 'pond', ring: Array.from({ length: 24 }, (_, k) => ({ x: 40 + 6 * Math.cos((k * Math.PI) / 12), y: 30 + 6 * Math.sin((k * Math.PI) / 12) })), depth: 1.2, berm: 0.3, capacity: 67, filled: true }
const rainLand = (designs: Design[]): RainLand => {
  // A steady fall to the south: 4 cm a metre.
  const heights = Float32Array.from({ length: COLS * ROWS }, (_, i) => 110 - Math.floor(i / COLS) * 0.04)
  return {
    meta, factor: 2, heights, landcover: null, landcoverClasses: {}, designs, footprints: applyDesigns(heights, COLS, ROWS, 1, designs).footprints, strips: [], effects: new Map(), features: [],
    soil: { uniformRate: 2, storage: 40, rateFactor: 1, storageFactor: 1, percolation: 1 } as never,
  }
}

test('bare ground keeps nothing in works, and the storm is the one said', async () => {
  const { held, before, rained } = await heldAfter(rainLand([]), STORM)
  assert.deepEqual([held, before], [0, 0])
  // 30 mm in an hour on 80 × 80 m.
  assert.ok(Math.abs(rained - 0.03 * 80 * 80) < 2, String(rained))
})

test('a swale across the slope keeps what its card says; a full pond keeps nothing more, and says what it had', async () => {
  const dug = await heldAfter(rainLand([swale]), STORM)
  assert.ok(Math.abs(dug.held - 14.4) < 1.5, String(dug.held))
  assert.equal(dug.before, 0)
  const wet = await heldAfter(rainLand([pond]), STORM)
  assert.ok(wet.held < 1, String(wet.held))
  assert.ok(Math.abs(wet.before - 67) < 0.01, String(wet.before))
})

test('the first year looked at is counted first, then the water, then the other years', async () => {
  const told: Told[] = []
  await count({ sun: sunLand([]), rain: rainLand([]), places: [{ key: 'bed', geometry: square(36, 30, 6) }], first: 15 }, (one) => told.push(one))
  assert.deepEqual(told.map((one) => (one.is === 'sun' ? `${one.year}${one.day}` : one.is)), ['15summer', '15winter', 'water', '5summer', '5winter', '30summer', '30winter', 'end'])
})

test('places: the vegetable garden first, never a network, the same place on one line in both', () => {
  const place = (id: number, kind: string, name: string | null, layer = 'structures') => ({ geometry: square(id, id, 4), properties: { id, kind, name, layer, status: 'active' } })
  const common = [place(1, 'terrace', 'La terrasse'), place(2, 'zone', 'Potager'), place(3, 'greenhouse', null), place(4, 'zone', 'Gaz', 'networks')]
  const first = placesOf(common)
  assert.deepEqual(first.map((one) => one.id), [2, 1, 3])
  const second = placesOf([common[0], place(9, 'zone', 'Potager'), place(5, 'raised_bed', null), place(6, 'raised_bed', null)])
  const pairs = pairPlaces(first, second)
  assert.deepEqual(pairs.map((pair) => [pair.first?.id ?? null, pair.second?.id ?? null]), [[2, 9], [1, 1], [3, null]])
})
