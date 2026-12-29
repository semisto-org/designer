import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse } from 'yaml'
import { ContourField } from '../../../app/frontend/relief/contourTrace.ts'
import { toLngLat, type GridMeta } from '../../../app/frontend/relief/grid.ts'
import { CLIMBS, climbOf, profileOf } from '../../../app/frontend/relief/stroke/climb.ts'
import { CurvedLine, paced } from '../../../app/frontend/relief/stroke/curve.ts'
import { DrainField, type Spot } from '../../../app/frontend/relief/stroke/drain.ts'
import { elementOf } from '../../../app/frontend/relief/stroke/element.ts'
import { Fall } from '../../../app/frontend/relief/stroke/fall.ts'
import type { GroundSpot, StrokeLand } from '../../../app/frontend/relief/stroke/land.ts'
import { pathNote, shelterNote, waterNote, worst } from '../../../app/frontend/relief/stroke/notes.ts'
import { PATH_INK, PATHS, PathStroke } from '../../../app/frontend/relief/stroke/pathStroke.ts'
import { boxShadow, contourAt, cornersOf, hullOf, platformOf, squared } from '../../../app/frontend/relief/stroke/shelter.ts'
import { SHELTER, SHELTER_SIZE, ShelterStroke } from '../../../app/frontend/relief/stroke/shelterStroke.ts'
import { WaterStroke, WORKS } from '../../../app/frontend/relief/stroke/waterStroke.ts'
import type { PlantFit } from '../../../app/frontend/relief/plantFit.ts'
import { displayGeometry } from '../../../app/frontend/map/zones/zones.ts'
import { waterFigures } from '../../../app/frontend/relief/stroke/figures.ts'

type Position = [number, number]

/** A slope of `pct` %, falling to the south, on a grid of 1 m. */
function slope(pct: number, n = 120): { land: StrokeLand; at: (x: number, y: number) => GroundSpot; height: (p: Spot) => number } {
  const meta: GridMeta = { cols: n, rows: n, cellSizeM: 1, west: 547_000, north: 6_503_000, step: 1.5677 } as GridMeta
  const height = (p: Spot) => 200 - (p.y * pct) / 100
  const heights = new Float32Array(n * n)
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) heights[r * n + c] = height({ x: c, y: r })
  const field = new ContourField(heights, n, n, 1)
  const land = { meta, heights, location: [4.9, 50.33], contours: () => field, altitude: height } as unknown as StrokeLand
  const at = (x: number, y: number) => { const [lng, lat] = toLngLat(meta, { x, y }); return { x, y, lng, lat, altitude: height({ x, y }) } }
  return { land, at, height }
}
const drained = (land: StrokeLand) => {
  const work = DrainField.build(land.heights, land.meta.cols, land.meta.rows, land.meta.cellSizeM)
  for (;;) { const step = work.next(); if (step.done) return step.value }
}
/** The hand goes over these points, 6 px to the metre. */
function drawn<T extends { add: (px: Spot, ground: GroundSpot, now: number) => void }>(make: (px: Spot, start: GroundSpot) => T, at: (x: number, y: number) => GroundSpot, points: Spot[]): T {
  const stroke = make({ x: points[0].x * 6, y: points[0].y * 6 }, at(points[0].x, points[0].y))
  points.slice(1).forEach((p, i) => stroke.add({ x: p.x * 6, y: p.y * 6 }, at(p.x, p.y), i * 8))
  return stroke
}
const line = (a: Spot, b: Spot, count = 60) => Array.from({ length: count + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / count, y: a.y + ((b.y - a.y) * i) / count }))
const offLine = (p: Spot, way: Spot[]) => Math.min(...way.slice(1).map((b, i) => {
  const a = way[i]
  const length2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
  const t = length2 ? Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length2)) : 0
  return Math.hypot(p.x - a.x - (b.x - a.x) * t, p.y - a.y - (b.y - a.y) * t)
}))

// ---- The curve -----------------------------------------------------------------

test('a wavy line is kept in few points, close to the hand, and those set never move', () => {
  const way = Array.from({ length: 201 }, (_, i) => ({ x: 10 + i * 0.2, y: 60 + Math.sin(i / 18) * 5 }))
  const curve = new CurvedLine(0.2)
  let before: Spot[] = []
  for (const p of way) {
    curve.add(p)
    const now = curve.to(p)
    // Only the last points, still under the hand, may change.
    before.slice(0, -2).forEach((q, i) => assert.deepEqual(now[i], q))
    before = now
  }
  assert.ok(before.length >= 8 && before.length <= 24, `${before.length} points`)
  assert.deepEqual(before[0], way[0])
  assert.deepEqual(before.at(-1), way.at(-1))
  for (const p of way) assert.ok(offLine(p, before) < 0.6)
})

test('a straight line needs its two ends, a corner is not cut short by the rounding', () => {
  const straight = new CurvedLine(0.2)
  const way = line({ x: 5, y: 5 }, { x: 45, y: 25 }, 200)
  way.forEach((p) => straight.add(p))
  assert.equal(straight.to(way.at(-1)!).length, 2)

  const { land, at } = slope(5)
  const corner = [...line({ x: 20, y: 20 }, { x: 40, y: 20 }), ...line({ x: 40, y: 20 }, { x: 40, y: 40 }).slice(1)]
  const shape = drawn((px, start) => new PathStroke(land, PATH_INK, () => null, 'pen', px, start, 0), at, corner).shape()!
  assert.ok(offLine({ x: 40, y: 20 }, shape.points) < 0.75, `${offLine({ x: 40, y: 20 }, shape.points)}`)
})

test('a line is read at even steps, its own points kept', () => {
  const { points, at } = paced([{ x: 0, y: 0 }, { x: 3.5, y: 0 }, { x: 3.5, y: 2 }], 1)
  assert.equal(at.at(-1), 5.5)
  assert.ok(points.some((p) => p.x === 3.5 && p.y === 0))
  at.slice(1).forEach((s, i) => assert.ok(s > at[i] && s - at[i] <= 1 + 1e-9))
})

// ---- The path --------------------------------------------------------------------

test('a path says its slope, where a barrow gives up, and the length its sheet will give', () => {
  const { land, at } = slope(12)
  const stroke = drawn((px, start) => new PathStroke(land, PATH_INK, () => null, 'mouse', px, start, 0), at, line({ x: 50, y: 20 }, { x: 50, y: 60 }))
  const shape = stroke.shape()!
  assert.equal(stroke.refusal(), null)
  assert.ok(Math.abs(shape.profile.steepest!.pct - 12) < 0.3)
  assert.deepEqual(shape.profile.stretches.map((s) => s.climb), ['hard'])
  const note = pathNote(shape, null)
  assert.deepEqual([note.lengthM, note.steepest!.pct, note.steepest!.climb], [40, 12, 'hard'])

  const { kind, layer, properties, geometry } = elementOf({ kind: shape.kind, geometry: shape.geometry })
  assert.deepEqual([layer, kind, properties.surface, properties.width_m, properties.traced_in], ['access', 'path', 'wood_chips', 1.2, '3d'])
  // As the sheet measures it: on the line as the map draws it.
  assert.ok(Math.abs(waterFigures(displayGeometry({ geometry, properties }), {}).lengthM! - shape.lengthM) < 1e-6)
})

test('across the slope a path is easy; the stretch that climbs is told apart', () => {
  const { height } = slope(20)
  const way = [{ x: 10, y: 50 }, { x: 40, y: 50 }, { x: 40, y: 38 }, { x: 70, y: 38 }]
  const { stretches, steepest } = profileOf('path', way, height)
  assert.deepEqual(stretches.map((s) => s.climb).filter((c, i, all) => c !== all[i - 1])[0], 'easy')
  assert.ok(stretches.some((s) => s.climb === 'steep'))
  assert.ok(Math.abs(steepest!.pct - 20) < 0.5)
  assert.ok(steepest!.lengthM > 6 && steepest!.lengthM < 16, `${steepest!.lengthM}`)
  assert.ok(Math.abs(steepest!.at.x - 40) < 1e-6)
  // Whole: no gap between two stretches.
  stretches.slice(1).forEach((s, i) => assert.deepEqual(s.points[0], stretches[i].points.at(-1)))
})

test('a car is asked less than a barrow before it is hard, and flat ground is flat', () => {
  assert.equal(climbOf('path', 9), 'hard')
  assert.equal(climbOf('track', 9), 'easy')
  for (const { easy, hard } of Object.values(CLIMBS)) assert.ok(easy < hard)
  const { land, at } = slope(1)
  const shape = drawn((px, start) => new PathStroke(land, PATH_INK, () => null, 'mouse', px, start, 0), at, line({ x: 20, y: 20 }, { x: 20, y: 60 })).shape()!
  assert.equal(pathNote(shape, null).steepest!.climb, 'flat')
})

test('a path across the slope meets the water of the land above it', () => {
  const { land, at } = slope(6)
  const field = drained(land)
  const stroke = drawn((px, start) => new PathStroke(land, PATH_INK, () => field, 'mouse', px, start, 0), at, line({ x: 30, y: 60 }, { x: 70, y: 60 }))
  const crossing = stroke.crossing()!
  assert.ok(crossing.areaM2 > 40 * 55 && crossing.areaM2 < 45 * 65, `${crossing.areaM2}`)
})

test('a walk that comes back is joined, a tap or a crumb makes nothing', () => {
  const { land, at } = slope(4)
  const round = Array.from({ length: 80 }, (_, i) => ({ x: 60 + Math.cos((i / 79) * 6.2) * 15, y: 60 + Math.sin((i / 79) * 6.2) * 15 }))
  const make = (px: Spot, start: GroundSpot) => new PathStroke(land, PATH_INK, () => null, 'touch', px, start, 0)
  const walk = drawn(make, at, round).shape()!
  const { coordinates } = walk.geometry as unknown as { coordinates: Position[] }
  assert.deepEqual(coordinates[0], coordinates.at(-1))
  assert.equal(drawn(make, at, [{ x: 10, y: 10 }]).refusal(), 'tap_path')
  assert.equal(drawn((px, start) => new PathStroke(land, PATH_INK, () => null, 'mouse', { x: px.x * 5, y: px.y * 5 }, start, 0), at, [{ x: 10, y: 10 }, { x: 11, y: 10 }]).refusal(), 'short')
})

// ---- The shelter --------------------------------------------------------------------

test('a loop is squared the way it was drawn, its sides to the decimetre', () => {
  const angle = 0.4
  const box = cornersOf({ middle: { x: 50, y: 50 }, angle, length: 6, width: 4 })
  const loop = box.flatMap((p, i) => line(p, box[(i + 1) % 4], 12).slice(0, -1)).map((p, i) => ({ x: p.x + Math.sin(i * 7) * 0.05, y: p.y + Math.cos(i * 5) * 0.05 }))
  const made = squared(loop, null)!
  assert.ok(Math.abs(made.length - 6) <= 0.2 && Math.abs(made.width - 4) <= 0.2, `${made.length} × ${made.width}`)
  assert.ok(Math.abs(Math.sin(made.angle - angle)) < 0.06)
  assert.equal(made.length, Math.round(made.length * 10) / 10)
  assert.equal(squared([{ x: 0, y: 0 }, { x: 5, y: 0 }], null), null)
})

test('a round loop lies along the slope', () => {
  const ring = Array.from({ length: 40 }, (_, i) => ({ x: 50 + Math.cos(i / 6.4) * 3, y: 50 + Math.sin(i / 6.4) * 3 }))
  const contour = contourAt({ x: 50, y: 50 }, slope(10).height)!
  assert.ok(Math.abs(Math.sin(contour)) < 1e-6)
  assert.ok(Math.abs(Math.sin(2 * (squared(ring, contour)!.angle - contour))) < 1e-6)
  assert.equal(contourAt({ x: 50, y: 50 }, () => 200), null)
})

test('the winter shadow goes north, longer down a slope that falls that way', () => {
  const corners = cornersOf({ middle: { x: 0, y: 0 }, angle: 0, length: 4, width: 3 })
  const sun = { azimuth: Math.PI, altitude: (16 * Math.PI) / 180 }
  const reach = (ring: Spot[]) => -Math.min(...ring.map((p) => p.y)) - 1.5
  const flat = reach(boxShadow(corners, 2.5, sun, () => 0))
  assert.ok(Math.abs(flat - 2.5 / Math.tan(sun.altitude)) < 0.01)
  // North is up the grid (y smaller): there the ground lies lower.
  assert.ok(reach(boxShadow(corners, 2.5, sun, (p) => -p.y * 0.1)) > flat * 1.3)
  assert.ok(reach(boxShadow(corners, 2.5, sun, (p) => p.y * 0.1)) < flat * 0.85)
  assert.deepEqual(boxShadow(corners, 2.5, { azimuth: Math.PI, altitude: 0 }, () => 0), [])
})

test('a level floor takes as much earth out as it brings in, more on a steeper slope', () => {
  const corners = cornersOf({ middle: { x: 60, y: 60 }, angle: 0, length: 6, width: 4 })
  const ten = platformOf(corners, slope(10).height)!
  // Under the building alone: a wedge 2 m wide, 0.2 m high, 6 m long on each side, 1.2 m³; its talus adds a little.
  assert.ok(ten.cutM3 > 1.1 && ten.cutM3 < 1.9, `${ten.cutM3}`)
  assert.ok(Math.abs(ten.cutM3 - ten.fillM3) < 0.25)
  assert.ok(Math.abs(ten.level - (200 - 6)) < 0.03)
  assert.ok(platformOf(corners, slope(20).height)!.cutM3 > ten.cutM3 * 1.9)
  assert.ok(platformOf(corners, slope(0).height)!.cutM3 < 0.001)
  assert.equal(platformOf(corners, () => null), null)
})

test('the shelter ink: a tap sets a small one along the slope, a loop its own size, a line nothing', () => {
  const { land, at } = slope(10)
  const make = (px: Spot, start: GroundSpot) => new ShelterStroke(land, 'pen', px, start, 0)
  const tap = drawn(make, at, [{ x: 60, y: 60 }])
  assert.equal(tap.refusal(), null)
  const small = tap.shape()!
  assert.deepEqual([small.rectangle.length, small.rectangle.width], [SHELTER_SIZE.length, SHELTER_SIZE.width])
  assert.ok(Math.abs(Math.sin(small.rectangle.angle)) < 1e-6)
  assert.ok(Math.abs(small.areaM2 - 12) < 0.1, `${small.areaM2}`)

  const corners = cornersOf({ middle: { x: 60, y: 60 }, angle: 0.3, length: 8, width: 5 })
  const loop = drawn(make, at, [...corners.flatMap((p, i) => line(p, corners[(i + 1) % 4], 12).slice(0, -1)), corners[0]])
  const note = shelterNote(loop.shape()!)
  assert.deepEqual([note.length, note.width], [8, 5])
  assert.ok(note.cutM3! > 1 && note.shadowM > 4, `${note.cutM3} m³, ${note.shadowM} m`)
  assert.equal((loop.shape()!.geometry as unknown as { coordinates: Position[][] }).coordinates[0].length, 5)

  assert.equal(drawn(make, at, line({ x: 40, y: 40 }, { x: 60, y: 44 })).refusal(), 'loop_shelter')
  const { layer, kind, properties } = elementOf({ kind: 'shelter', geometry: small.geometry })
  assert.deepEqual([layer, kind, properties], ['structures', 'shelter', { height_m: 2.5, traced_in: '3d' }])
})

test('the outline of some points goes round them', () => {
  assert.equal(hullOf([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 0, y: 2 }]).length, 4)
})

// ---- Water down the slope -------------------------------------------------------------

test('a line of water down the slope is a ditch where it was drawn, across it a swale', () => {
  const { land, at } = slope(8)
  const make = (px: Spot, start: GroundSpot) => new WaterStroke(land, () => null, 'pen', px, start, 0)
  const down = drawn(make, at, line({ x: 50, y: 30 }, { x: 56, y: 60 }))
  const ditch = down.shape(true)!
  assert.equal(ditch.kind, 'ditch')
  assert.equal(down.refusal(), null)
  assert.ok(Math.abs(ditch.fallM! - 2.4) < 0.1)
  assert.ok(Math.abs(ditch.points[0].y - 30) < 0.01 && Math.abs(ditch.points.at(-1)!.y - 60) < 0.01)
  const note = waterNote(ditch, null)
  assert.deepEqual([note.kind, elementOf({ kind: ditch.kind, geometry: ditch.geometry, level: ditch.level }).properties], ['ditch', { ...WORKS.ditch, traced_in: '3d' }])

  // Drawn up the slope, its water still goes down.
  const up = drawn(make, at, line({ x: 50, y: 60 }, { x: 50, y: 30 })).shape(true)!
  assert.ok(up.points[0].z > up.points.at(-1)!.z)

  const across = drawn(make, at, line({ x: 30, y: 50 }, { x: 70, y: 52 })).shape(true)!
  assert.deepEqual([across.kind, across.moved], ['swale', false])
  // Askew, yet more across than down: on the contour, and it says so.
  const askew = drawn(make, at, line({ x: 30, y: 45 }, { x: 65, y: 57 })).shape(true)!
  assert.deepEqual([askew.kind, askew.moved], ['swale', true])
})

test('the intent holds while the hand wavers, and nothing is read of flat ground', () => {
  const steep = slope(10).height
  const fall = new Fall({ x: 50, y: 20 }, steep)
  for (let k = 1; k <= 40; k++) fall.add({ x: 50, y: 20 + k * 0.5 })
  assert.equal(fall.down, true)
  // A bend across, not long enough to change its mind.
  for (let k = 1; k <= 16; k++) fall.add({ x: 50 + k * 0.5, y: 40 })
  assert.equal(fall.down, true)
  for (let k = 17; k <= 60; k++) fall.add({ x: 50 + k * 0.5, y: 40 })
  assert.equal(fall.down, false)
  const flat = new Fall({ x: 50, y: 20 }, slope(0.8).height)
  for (let k = 1; k <= 40; k++) flat.add({ x: 50, y: 20 + k * 0.5 })
  assert.equal(flat.down, false)
})

test('a row says why it suits less, and whether all of it does', () => {
  const [good, path] = [{ level: 'good', notes: [{ key: 'sun', tone: 'good' }], checks: [] }, { level: 'poor', notes: [{ key: 'on_path', tone: 'bad' }], checks: [] }] as PlantFit[]
  assert.deepEqual(worst([good, path, good]), { level: 'poor', about: 'on_path', partly: true })
  assert.deepEqual(worst([path, path]), { level: 'poor', about: 'on_path', partly: false })
  assert.deepEqual(worst([good, good]), { level: 'good', about: null, partly: false })
})

// ---- One library -------------------------------------------------------------------------

test('what the inks make is what the library makes', () => {
  type Kinds = Record<string, { defaults?: object }>
  const { layers } = parse(readFileSync(new URL('../../../config/map_elements.yml', import.meta.url), 'utf8')) as { layers: Record<string, { elements: Kinds }> }
  const library = Object.assign({}, ...Object.values(layers).map((layer) => layer.elements)) as Kinds
  assert.deepEqual(library.path.defaults, PATHS.path)
  assert.deepEqual(library.track.defaults, PATHS.track)
  assert.deepEqual(library.ditch.defaults, WORKS.ditch)
  assert.deepEqual(library.shelter.defaults, SHELTER)
})
