import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { alongYears, between, boundsOf, comingYear, glideMs, headingTo, metresBetween, overview, readingMs, roseOf, scenesOf, yearMark } from '../../../app/frontend/relief/walk/journey.ts'
import { thaw } from '../../../app/frontend/relief/walk/edition.ts'
import type { PublicStop, WalkEdition } from '../../../app/frontend/relief/walk/types.ts'
import { crownAt, drawn, frameOf, outline } from '../../../app/frontend/relief/walk/page/drawing.ts'
import { Time } from '../../../app/frontend/relief/walk/page/time.ts'

const stop = (over: Partial<PublicStop> = {}): PublicStop => ({
  id: 'a', name: 'La mare', sentence: '', view: { center: [4.96, 50.31], zoom: 18, bearing: 10, pitch: 50 },
  year: 5, season: 'summer', today: false, compare: false, sun: null, ...over,
})

// ---- How it plays

test('a year of the calendar is said while it is ahead, never one that is behind', () => {
  const planted = { origin: '2023-11-20', today: '2026-12-31' }
  assert.deepEqual([1, 3, 4, 5, 30].map((y) => comingYear(planted, y)), [null, null, 2027, 2028, 2053])
  const bare = { origin: '2026-12-31', today: '2026-12-31' }
  assert.deepEqual([0, 1, 5].map((y) => comingYear(bare, y)), [null, 2027, 2031])
})

test('a stop kept with « avant » shows the land today first, then its year', () => {
  assert.deepEqual(scenesOf(stop({ compare: true }), 0.4), [{ today: true, year: 0.4 }, { today: false, year: 5 }])
  assert.deepEqual(scenesOf(stop(), 0.4), [{ today: false, year: 5 }])
  assert.deepEqual(scenesOf(stop({ today: true, compare: true }), 0.4), [{ today: true, year: 0.4 }])
})

test('the eye leaves from one view, arrives exactly at the other, and turns the short way round', () => {
  const from = stop().view
  const to = { center: [4.961, 50.311] as [number, number], zoom: 19, bearing: 350, pitch: 60 }
  assert.deepEqual(between(from, to, 0), from)
  const there = between(from, to, 1)
  assert.ok(Math.abs(there.zoom - 19) < 1e-9 && Math.abs(there.center[0] - 4.961) < 1e-12 && there.pitch === 60)
  assert.equal((there.bearing + 360) % 360, 350)
  assert.ok(Math.abs(between(from, to, 0.5).bearing) < 1e-9, 'through north, not all the way round')
  assert.ok(between(from, to, 0.5).zoom < 18.5, 'it steps back on the way')
})

test('a few steps are quick, a whole garden takes longer, never too long', () => {
  const near = glideMs(stop().view, { ...stop().view, bearing: 20 })
  const far = glideMs(stop().view, { ...stop().view, center: [4.965, 50.313], bearing: 190 })
  assert.ok(near < 1600 && far > near && far <= 5200)
  assert.ok(readingMs('Ici, on garde l’eau.') < readingMs('Ici, on garde l’eau au lieu de la chasser, et les grenouilles reviennent.'))
  assert.equal(readingMs('mot '.repeat(400)), 14_000)
})

test('every year of the plan finds its place on the line', () => {
  assert.deepEqual([0, 1, 5, 15, 30, 44].map(alongYears), [19, 30, 50, 70, 90, 90])
  assert.ok(alongYears(3) > 30 && alongYears(3) < 50)
  assert.deepEqual([0, 1, 1.3, 3, 5, 14.7, 24, 30].map(yearMark), [null, 1, 1, null, 5, 15, null, 30])
})

test('someone on the land is told how far and which way', () => {
  const here: [number, number] = [4.96, 50.31]
  assert.ok(Math.abs(metresBetween(here, [4.96, 50.311]) - 110.6) < 0.2)
  assert.equal(roseOf(headingTo(here, [4.96, 50.311])), 'n')
  assert.equal(roseOf(headingTo(here, [4.961, 50.31])), 'e')
  assert.equal(roseOf(headingTo(here, [4.959, 50.3094])), 'sw')
  assert.equal(roseOf(359), 'n')
})

// ---- The frozen copy

const step = 1 / 0.6
const edition = {
  format: 1, made_on: '2026-12-31',
  terrain: { west: 552000, north: 6500000, step, cols: 101, rows: 101, cellSizeM: 1 },
  exaggeration: null,
  land: { boundary: null, location: null, timezone: 'Europe/Brussels', classes: { 10: { color: 'x', height: 0 } } },
  features: [
    { type: 'Feature', geometry: { type: 'LineString', coordinates: [] }, properties: { id: 2, layer: 'access', kind: 'path' } },
  ],
  growth: { today: '2026-12-31', origin: '2024-03-01', plants: [{ id: 9, lng: 0, lat: 0, strata: 'shrub', kept: { height: 2 }, graft: { form: 'bush' } }], patches: [{ id: 5, lines: [{ strata: 'herb', shown: 3 }] }], hedges: [{ id: 6, looks: [{ strata: 'shrub' }] }] },
  stops: [stop()],
} as unknown as WalkEdition
const FILES = { grid: '/g', surface: null, landcover: null, texture: null }

/** WGS84 of a place of that grid, `x` metres east and `y` metres south of its corner. */
const at = (x: number, y: number): [number, number] => {
  const [mx, my] = [552000 + x * step, 6500000 - y * step]
  return [(mx / 6378137) * (180 / Math.PI), (2 * Math.atan(Math.exp(my / 6378137)) - Math.PI / 2) * (180 / Math.PI)]
}

test('what was left out of the frozen copy because it was empty gets its empty value back', () => {
  const garden = thaw(edition, FILES)
  const [plant] = garden.growing.plants
  assert.equal(plant.name, null)
  assert.deepEqual(plant.flowering, [])
  assert.deepEqual({ ...plant.kept }, { height: 2, width: null })
  assert.equal(plant.graft?.form, 'bush')
  assert.equal(plant.graft?.vigor, null)
  assert.equal(garden.growing.patches[0].lines[0].shown, 3)
  assert.equal(garden.growing.hedges[0].looks[0].strata, 'shrub')
  assert.equal(garden.terrain.files.grid, '/g')
  assert.equal(garden.classes[10].label, '', 'no word comes from the server')
})

test('the drawn plan shows the land as it is, then the garden, in metres', () => {
  const ring = [at(10, 10), at(30, 10), at(30, 30), at(10, 30), at(10, 10)]
  const garden = thaw({
    ...edition,
    land: { ...edition.land, boundary: { type: 'MultiPolygon', coordinates: [[[at(5, 5), at(95, 5), at(95, 95), at(5, 95), at(5, 5)]]] } },
    features: [
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 1, layer: 'water', kind: 'pond', planned: true } },
      { type: 'Feature', geometry: { type: 'LineString', coordinates: [at(0, 50), at(100, 50)] }, properties: { id: 2, layer: 'existing', kind: 'existing_hedge' } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: at(3, 3) }, properties: { id: 3, layer: 'structures', kind: 'bench' } },
    ],
    growth: { ...edition.growth, plants: [], patches: [], hedges: [] },
  } as unknown as WalkEdition, FILES)
  assert.deepEqual(drawn(garden, true).shapes.map((s) => s.look), ['hedge'])
  const { shapes } = drawn(garden, false)
  assert.deepEqual(shapes.map((s) => s.look), ['water', 'hedge'], 'a small thing without a surface is left to the relief')
  assert.match(shapes[0].d, /^M10 10L30 10L30 30L10 30/)
  const frame = frameOf(garden)
  assert.ok(Math.abs(frame.x + 3) < 0.01 && Math.abs(frame.width - 106) < 0.02)
  assert.match(outline(garden), /Z$/)
  assert.equal(frameOf(garden, { center: at(20, 20), widthM: 10 }).width, 10)
})

test('a crown has no width before its tree is there', () => {
  const garden = thaw({ ...edition, features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: at(50, 50) }, properties: { id: 9, layer: 'plants', kind: 'plant' } }], growth: { ...edition.growth, plants: [{ id: 9, lng: at(50, 50)[0], lat: at(50, 50)[1], strata: 'canopy', heightM: 12, spreadM: 8, maturityYears: 30, planned: true, plantedYear: 2028 }], patches: [], hedges: [] } } as unknown as WalkEdition, FILES)
  const { crowns } = drawn(garden, false)
  assert.equal(crowns.length, 1)
  const start = crowns[0].start
  assert.equal(crownAt(crowns[0], start - 1), null)
  assert.ok(crownAt(crowns[0], start + 20)! > crownAt(crowns[0], start + 2)!)
})

test('the first view holds the whole land', () => {
  const wide = boundsOf(null, [stop(), stop({ view: { ...stop().view, center: [4.964, 50.31] } })])
  assert.ok(Math.abs(wide.widthM - 284) < 2)
  const small = overview([stop()], { center: [4.96, 50.31], widthM: 60 })
  assert.ok(small.zoom > overview([stop()], wide).zoom)
  assert.equal(small.bearing, 10, 'turned as the first stop')
  assert.deepEqual(boundsOf(null, []).center, [0, 0])
})

// ---- The years pass

let now = 0
let frames: ((t: number) => void)[] = []
const real = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame }
beforeEach(() => {
  now = 1; frames = []
  globalThis.requestAnimationFrame = ((f: (t: number) => void) => frames.push(f)) as typeof requestAnimationFrame
  globalThis.cancelAnimationFrame = (() => { frames = [] }) as typeof cancelAnimationFrame
})
afterEach(() => { globalThis.requestAnimationFrame = real.raf; globalThis.cancelAnimationFrame = real.caf })
const images = (ms: number) => { for (const end = now + ms; now < end;) { now += 50; const due = frames; frames = []; due.forEach((f) => f(now)) } }

test('the years pass to the one asked for, and nothing asks for an image after it', async () => {
  const time = new Time(0)
  const seen: number[] = []
  time.follow((year) => seen.push(year))
  const there = time.pass(15, false)
  images(1000)
  assert.ok(time.passing && time.year > 0 && time.year < 15)
  images(6000)
  await there
  assert.equal(time.year, 15)
  assert.equal(frames.length, 0)
  assert.ok(seen.every((year, i) => i === 0 || year > seen[i - 1]))
})

test('another year asked on the way lets the first one go', async () => {
  const time = new Time(0)
  const first = time.pass(30, false)
  images(500)
  const second = time.pass(1, false)
  await first
  images(6000)
  await second
  assert.equal(time.year, 1)
})

test('someone who asked for less movement sees the year at once', async () => {
  const time = new Time(0)
  await time.pass(30, true)
  assert.equal(time.year, 30)
  assert.equal(frames.length, 0)
})
