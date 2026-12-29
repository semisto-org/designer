import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ContourField } from '../../../app/frontend/relief/contourTrace.ts'
import { toLngLat, type GridMeta } from '../../../app/frontend/relief/grid.ts'
import type { ScenePlant } from '../../../app/frontend/relief/growth.ts'
import { notches, PULL_PX, pulled } from '../../../app/frontend/relief/stroke/budYears.ts'
import { DrainField } from '../../../app/frontend/relief/stroke/drain.ts'
import type { GroundSpot, StrokeLand } from '../../../app/frontend/relief/stroke/land.ts'
import { closedLoop } from '../../../app/frontend/relief/stroke/loop.ts'
import { areaOf, patchCount } from '../../../app/frontend/relief/stroke/planting.ts'
import { PlantStroke, type PlantInk } from '../../../app/frontend/relief/stroke/plantStroke.ts'
import { SaveQueue } from '../../../app/frontend/relief/stroke/saves.ts'
import { Sight } from '../../../app/frontend/relief/stroke/sight.ts'
import { bankOf, WaterStroke } from '../../../app/frontend/relief/stroke/waterStroke.ts'

// ---- The eye -----------------------------------------------------------------

/** An eye 100 m above (0, 0), looking straight down, north up, 90° wide. */
const above = (rise = 1) => ({
  // x right, y down the screen, w = 100 - z.
  matrix: [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, -rise, 0, 0, 0, 100], width: 800, height: 600, rise,
})

test('a spot of the ground falls where the picture shows it', () => {
  const sight = new Sight(above())
  assert.deepEqual(sight.at({ x: 0, y: 0, z: 0 }), { x: 400, y: 300 })
  assert.deepEqual(sight.at({ x: 50, y: 50, z: 0 }), { x: 600, y: 450 })
  assert.equal(sight.at({ x: 0, y: 0, z: 120 }), null)
  assert.ok(Math.abs(sight.metre({ x: 0, y: 0, z: 0 }) - 3) < 1e-9)
})

test('what stands on a stretched relief keeps its own height', () => {
  // Twice as steep: 10 m of ground count for 20, a 10 m tree for 10.
  const sight = new Sight(above(2))
  const at = sight.above({ x: 40, y: 0, z: 10 }, 10)!
  assert.ok(Math.abs(at.x - (400 + (40 / 70) * 400)) < 1e-9)
})

test('a line that runs behind the eye is cut there, not folded over the picture', () => {
  const sight = new Sight(above())
  const pieces = sight.path([{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 200 }, { x: 10, y: 0, z: 200 }, { x: 10, y: 0, z: 0 }])
  assert.equal(pieces.length, 2)
  assert.ok(pieces.every((piece) => piece.length === 2))
  assert.equal(sight.area([{ x: 0, y: 0, z: 200 }, { x: 1, y: 0, z: 200 }, { x: 1, y: 1, z: 200 }]).length, 0)
})

// ---- The loop ------------------------------------------------------------------

test('a loop that overshoots its start keeps one clean outline', () => {
  const way = Array.from({ length: 45 }, (_, i) => ({ x: 10 * Math.cos((i / 40) * 2 * Math.PI) + i * 0.02, y: 10 * Math.sin((i / 40) * 2 * Math.PI) }))
  const ring = closedLoop(way)
  assert.ok(Math.abs(areaOf(ring) - Math.PI * 100) < 15)
  const eight = closedLoop([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 12 }])
  // The larger half of a figure of eight.
  assert.ok(areaOf(eight) > 25 && areaOf(eight) < 45)
})

// ---- The strokes, on a slope falling 5 cm per metre to the south ------------------

const N = 200
// At 50.4° north, a metre of ground takes 1.569 m of the Mercator grid.
const meta: GridMeta = { west: 540_000, north: 6_520_000, step: 0.5 * 1.569, cols: N, rows: N, cellSizeM: 0.5 }
const heights = new Float32Array(N * N)
for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) heights[r * N + c] = 100 - r * 0.5 * 0.05 + Math.sin(c / 12) * 0.1
const field = new ContourField(heights, N, N, 0.5)
const land = {
  meta, heights, location: [4.9, 50.3], contours: () => field,
  altitude: (p: { x: number; y: number }) => field.heightAt(p.x / 0.5, p.y / 0.5) ?? 100,
} as unknown as StrokeLand
const spot = (x: number, y: number): GroundSpot => {
  const [lng, lat] = toLngLat(meta, { x, y })
  return { x, y, lng, lat, altitude: land.altitude({ x, y }) }
}
/** One metre takes ten pixels. */
const px = (x: number, y: number) => ({ x: x * 10, y: y * 10 })
const drain = (() => {
  const work = DrainField.build(heights, N, N, 0.5)
  for (;;) { const step = work.next(); if (step.done) return step.value }
})()

test('the water ink makes a swale of a line, on its level, with the figures of its sheet', () => {
  const stroke = new WaterStroke(land, () => drain, 'mouse', px(20, 60), spot(20, 60), 0)
  for (let x = 20.5; x <= 45; x += 0.5) stroke.add(px(x, 60 + (x - 20) * 0.1), spot(x, 60 + (x - 20) * 0.1), (x - 20) * 40)
  assert.equal(stroke.loop, false)
  assert.equal(stroke.refusal(), null)
  const swale = stroke.shape(true)!
  assert.equal(swale.kind, 'swale')
  assert.equal(swale.geometry.type, 'LineString')
  for (const p of swale.points) assert.ok(Math.abs(p.z - swale.level!) < 0.07)
  assert.ok(swale.figures.lengthM! > 20 && swale.figures.lengthM! < 30)
  assert.ok(Math.abs(swale.figures.holdsM3! - swale.figures.lengthM! * 0.2) < 1e-9)
  // It gathers the slope above it: 25 m wide, up to the edge 60 m higher.
  const gathers = stroke.gathers()!
  assert.ok(gathers.areaM2 > 900 && gathers.beyond)
})

test('the swale follows the hand a moment behind, and lands', () => {
  const stroke = new WaterStroke(land, () => null, 'mouse', px(20, 60), spot(20, 60), 0)
  stroke.add(px(30, 60), spot(30, 60), 16)
  assert.equal(stroke.step(16, false), true)
  assert.ok((stroke.shape()?.figures.lengthM ?? 0) < 8)
  assert.ok(stroke.pencil(16, false).length > 0)
  let now = 16
  while (stroke.step((now += 16), false)) assert.ok(now < 1000)
  assert.ok(Math.abs(stroke.shape()!.figures.lengthM! - stroke.shape(true)!.figures.lengthM!) < 1e-9)
  // Motion asked to be quiet: at once.
  const calm = new WaterStroke(land, () => null, 'mouse', px(20, 60), spot(20, 60), 0)
  calm.add(px(30, 60), spot(30, 60), 16)
  calm.step(16, true)
  assert.ok(calm.shape()!.figures.lengthM! > 8)
  assert.equal(calm.pencil(16, true).length, 0)
})

test('the water ink makes a pond of a loop, and says why when it makes nothing', () => {
  const pond = new WaterStroke(land, () => drain, 'touch', px(54, 50), spot(54, 50), 0)
  for (let a = 6; a <= 360; a += 6) {
    const [x, y] = [50 + 4 * Math.cos((a * Math.PI) / 180), 50 + 4 * Math.sin((a * Math.PI) / 180)]
    pond.add(px(x, y), spot(x, y), a * 4)
  }
  assert.equal(pond.loop, true)
  const shape = pond.shape(true)!
  assert.equal(shape.geometry.type, 'Polygon')
  assert.ok(Math.abs(shape.figures.areaM2! - Math.PI * 16) < 3)
  assert.ok(Math.abs(shape.figures.holdsM3! - shape.figures.areaM2! / 2) < 1e-9)
  assert.equal(pond.refusal(), null)

  const tap = new WaterStroke(land, () => drain, 'mouse', px(20, 20), spot(20, 20), 0)
  assert.equal(tap.refusal(), 'tap')
  tap.add(px(21, 20), spot(21, 20), 20)
  assert.equal(tap.refusal(), 'short')
})

test('the bank stands on the lower side of the swale', () => {
  const line = [20, 22, 24, 26].map((x) => ({ x, y: 60, z: 97 }))
  for (const p of bankOf(line, land.altitude)) assert.ok(p.y > 60)
  for (const p of bankOf([...line].reverse(), land.altitude)) assert.ok(p.y > 60)
})

const apple: PlantInk = {
  kind: 'plant', key: '1', speciesId: 1, varietyId: null, name: 'Pommier', spacing: 4,
  plant: { x: 0, y: 0, heightM: 5, spreadM: 4.3 } as ScenePlant, needs: { exposures: [], soilMoisture: [] } as unknown as PlantInk['needs'],
}

test('the plant ink: a tap sets one, a line a row, a loop a patch', () => {
  const tap = new PlantStroke(land, apple, 'mouse', px(10, 10), spot(10, 10), 0)
  const one = tap.shape()
  assert.ok(one.kind === 'plants' && one.spots.length === 1)

  const row = new PlantStroke(land, apple, 'mouse', px(10, 10), spot(10, 10), 0)
  const seen: Array<{ x: number; y: number }> = []
  for (let x = 10.5; x <= 40; x += 0.5) {
    row.add(px(x, 10 + Math.sin(x) * 0.4), spot(x, 10 + Math.sin(x) * 0.4), (x - 10) * 30)
    const shape = row.shape()
    assert.equal(shape.kind, 'plants')
    if (shape.kind !== 'plants') return
    // A plant shown keeps its place while the row grows.
    shape.spots.slice(0, -1).forEach((p, i) => { if (seen[i] && i < seen.length - 1) assert.ok(Math.hypot(p.x - seen[i].x, p.y - seen[i].y) < 0.6) })
    seen.splice(0, seen.length, ...shape.spots)
  }
  assert.equal(seen.length, 8)
  // Held still, it goes straight.
  assert.equal(row.settle(30 * 30 + 500, false), true)
  const straight = row.shape()
  assert.ok(straight.kind === 'plants' && straight.spots.every((p) => Math.abs(p.y - 10) < 0.5))

  const loop = new PlantStroke(land, apple, 'pen', px(60, 50), spot(60, 50), 0)
  for (let a = 5; a <= 360; a += 5) {
    const [x, y] = [50 + 10 * Math.cos((a * Math.PI) / 180), 50 + 10 * Math.sin((a * Math.PI) / 180)]
    loop.add(px(x, y), spot(x, y), a * 4)
  }
  const patch = loop.shape()
  assert.ok(patch.kind === 'patch')
  assert.equal(patch.count, patchCount(patch.areaM2, 4))
  assert.equal(patch.spots.length, patch.count)
})

// ---- Nothing drawn is lost in silence ---------------------------------------------

test('strokes are saved in order, one at a time; one that fails waits for the person', async () => {
  const log: string[] = []
  let online = false
  const queue = new SaveQueue(() => {}, (error) => ({ refused: (error as Error).message === 'no', message: (error as Error).message }))
  queue.add(1, async () => { log.push('1') })
  queue.add(2, async () => { if (!online) throw new Error('lost'); log.push('2') })
  queue.add(3, async () => { throw new Error('no') })
  queue.add(4, async () => { log.push('4') })
  await queue.settled()
  assert.deepEqual(log, ['1', '4'])
  assert.deepEqual(queue.failed.map((f) => [f.id, f.failure.refused]), [[2, false], [3, true]])
  assert.equal(queue.unsaved, 2)
  // The network is back: what it lost goes again, what was refused waits.
  online = true
  queue.again(true)
  await queue.settled()
  assert.deepEqual(log, ['1', '4', '2'])
  assert.deepEqual(queue.failed.map((f) => f.id), [3])
  queue.drop(3)
  assert.equal(queue.unsaved, 0)
})

// ---- The bud ------------------------------------------------------------------

test('pulled up, the bud goes from today to the thirtieth year and settles on the years one looks for', () => {
  assert.equal(pulled(0, 0), 0)
  assert.equal(pulled(0, PULL_PX), 30)
  assert.equal(pulled(0, PULL_PX * 2), 30)
  // Near year 15, it is year 15.
  assert.equal(pulled(0, (14.3 / 30) * PULL_PX), 15)
  assert.equal(pulled(0, (12.2 / 30) * PULL_PX), 12)
  let last = 0
  for (let px = 0; px <= PULL_PX; px++) {
    assert.ok(pulled(3, px) >= last, `the years never go back (${px} px)`)
    last = pulled(3, px)
  }
})

test('a garden already three years old has its first notch at year 5', () => {
  assert.deepEqual(notches(3).map((n) => n.year), [5, 15, 30])
  assert.equal(notches(3).at(-1)?.share, 1)
  assert.deepEqual(notches(30), [])
})
