import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { FeatureCollection, Geometry, Polygon } from 'geojson'
import { changeAt, changeIn, communeOf, readChange } from '../../../app/frontend/territories/change/changeSheet.ts'
import { GATHERED, gather } from '../../../app/frontend/territories/change/far.ts'
import { chaptersOf } from '../../../app/frontend/territories/plan/chapters.ts'
import { DARK, FLOATS, GRASS, STONE, damMesh } from '../../../app/frontend/territories/works/dam.ts'
import { boxOf, readDrawing } from '../../../app/frontend/territories/works/drawing.ts'
import type { PlanFigures, PlanKind, PlanPlace, Storm, StormWorks } from '../../../app/frontend/types/territories.ts'

/** A sheet of 4 by 2 squares, about 600 m each, on the equator. */
const COLS = 4
const ROWS = 2
const SIDE = 1 / 2 ** 16
const PLACE = { x: 0.5, y: 0.5, width: COLS * SIDE, height: ROWS * SIDE, cols: COLS, rows: ROWS }
const HECTARES = (40_075_016.686 * SIDE) ** 2 / 10_000
/** The middle of a square, in degrees. */
const middle = (column: number, row: number): [number, number] => {
  const y = PLACE.y + (row + 0.5) * SIDE
  return [(PLACE.x + (column + 0.5) * SIDE) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI]
}
/** Everything a map shows, wider than the sheet. */
const ALL: [number, number][] = [middle(-1, -1), middle(COLS, -1), middle(COLS, ROWS), middle(-1, ROWS)]

/** By square: centimetres more or less, metres of water before, share of it that fell where works may go (128 more: let in on purpose). */
function sheet(squares: Record<number, [cm: number, before: number, share: number]>) {
  const bytes = new Uint8Array(COLS * ROWS * 3)
  Object.entries(squares).forEach(([at, [cm, before, share]]) => {
    [cm + 128, before / 0.02, share].forEach((value, plane) => { bytes[plane * COLS * ROWS + Number(at)] = value })
  })
  return readChange(bytes.buffer, PLACE)
}

test('a click says how high the water stood, how high it would stand, and where it came from', () => {
  const read = sheet({ 1: [-20, 1, 40], 6: [30, 0, 128 + 10] })
  const here = changeAt(read, middle(1, 0))
  assert.ok(here)
  assert.deepEqual([here.before, Number(here.after.toFixed(2)), here.share, here.welcome], [1, 0.8, 0.4, false])
  assert.equal(changeAt(read, middle(2, 1))?.welcome, true)
  assert.equal(changeAt(read, middle(0, 0)), null, 'no water there, with or without')
  assert.equal(changeAt(read, middle(COLS + 2, 0)), null, 'off the sheet')
  assert.throws(() => readChange(new ArrayBuffer(5), PLACE))
})

test('what one sees is counted: freed, lower, let in on purpose, higher', () => {
  const seen = changeIn(sheet({ 0: [-30, 0.3, 100], 1: [-20, 1, 50], 2: [0, 1, 0], 5: [40, 0, 128], 6: [10, 0.5, 0] }), ALL)
  const squares = Object.fromEntries(Object.entries(seen).map(([key, value]) => [key, ['cm', 'share'].includes(key) ? Number(value.toFixed(2)) : Math.round(value / HECTARES)]))
  assert.deepEqual(squares, { wet: 4, freed: 1, lower: 1, cm: 25, welcome: 1, higher: 1, share: 0.38 })
  const nothing = changeIn(sheet({ 0: [-30, 0.3, 100] }), [middle(2, 0), middle(3, 0), middle(3, 1), middle(2, 1)])
  assert.equal(nothing.wet, 0)
})

test('only the commune is counted, its enclave left out', () => {
  const ring = (west: number, north: number, east: number, south: number) => [[west, north], [east, north], [east, south], [west, south], [west, north]].map(([column, row]) => middle(column - 0.5, row - 0.5))
  const commune = communeOf(PLACE, { type: 'MultiPolygon', coordinates: [[ring(0, 0, 3, 2), ring(1, 1, 2, 2)]] })
  assert.deepEqual([...commune], [1, 1, 1, 0, 1, 0, 1, 0])
  const wet = Object.fromEntries(Array.from({ length: COLS * ROWS }, (_, at) => [at, [0, 1, 0] as [number, number, number]]))
  assert.deepEqual([undefined, commune].map((only) => Math.round(changeIn(sheet(wet), ALL, only).wet / HECTARES)), [8, 5])
})

test('from afar, squares say how much of them changes, and how', () => {
  const [cols, rows] = [6, 5]
  const bytes = new Uint8Array(cols * rows * 3)
  const point = (x: number, y: number, cm: number, before: number, share: number) => [cm + 128, before / 0.02, share].forEach((value, plane) => { bytes[plane * cols * rows + y * cols + x] = value })
  point(0, 0, -30, 0.3, 100)
  point(1, 0, -20, 1, 50)
  point(5, 0, 40, 0, 128)
  point(4, 4, 10, 0.5, 0)
  point(0, 4, 1, 0.5, 20)
  point(3, 3, 2, 0.04, 0)
  const far = gather(bytes.buffer, { cols, rows })
  assert.deepEqual([far.cols, far.rows, far.squares.length], [2, 2, 2 * 2 * 8])
  const one = Math.round(255 / GATHERED ** 2)
  const square = (at: number) => [0, 1].flatMap((plane) => [...far.squares.subarray((plane * 4 + at) * 4, (plane * 4 + at) * 4 + 4)])
  assert.deepEqual(square(0), [one, one, 0, 0, 0, 2 * one, Math.round(1.5 * 255 / 16), one], 'a puddle under 10 cm is left out')
  assert.deepEqual(square(1), [0, 0, one, 0, 0, 0, 0, one], 'let in on purpose, where it was dry')
  assert.deepEqual([square(2)[4], square(3)[3]], [one, one], 'as before; higher')
})

const feature = (properties: Record<string, unknown>, geometry: Geometry) => ({ type: 'Feature' as const, properties, geometry })

test('a plan reads as shapes for the map, dams, and works that carry a label', () => {
  const file: FeatureCollection = { type: 'FeatureCollection', features: [
    feature({ kind: 'spot', work: 'pond', m3: 800, drained_ha: 8 }, { type: 'Point', coordinates: [4.1, 50.6] }),
    feature({ kind: 'spot', work: 'basin', m3: 9000, houses: 12 }, { type: 'Point', coordinates: [4.2, 50.6] }),
    feature({ kind: 'crest', grounds: [60, 58, 60], top: 60, opening: 1 }, { type: 'LineString', coordinates: [[4.2, 50.6], [4.201, 50.6], [4.202, 50.6]] }),
    feature({ kind: 'hedge' }, { type: 'MultiLineString', coordinates: [[[4.1, 50.6], [4.11, 50.6]]] }),
    feature({ kind: 'pilot', valley: 7 }, { type: 'MultiPolygon', coordinates: [[[[4.1, 50.6], [4.12, 50.6], [4.12, 50.63], [4.1, 50.6]]], [[[4.13, 50.61], [4.14, 50.61], [4.14, 50.62], [4.13, 50.61]]]] }),
  ] }
  const { shapes, crests, spots, valleys } = readDrawing(file)
  assert.deepEqual(valleys.map((valley) => [valley.properties.valley, boxOf(valley)]), [[7, [4.1, 50.6, 4.14, 50.63]]])
  assert.deepEqual(spots.map(({ kind, houses }) => [kind, houses]), [['pond', undefined], ['basin', 12]])
  assert.deepEqual([crests.length, crests[0].top, crests[0].opening], [1, 60, 1])
  const kinds = shapes.features.map(({ properties }) => properties?.kind)
  assert.deepEqual(kinds, ['crest', 'hedge', 'water', 'dot', 'ditch'])

  // 800 m³ a metre deep: some 32 m across, wherever one measures it.
  const [edge] = (shapes.features[2].geometry as Polygon).coordinates
  const across = edge.map(([lng, lat]) => 2 * Math.hypot((lng - 4.1) * 111_320 * Math.cos((50.6 * Math.PI) / 180), (lat - 50.6) * 110_574))
  assert.ok(Math.min(...across) > 18 && Math.max(...across) < 48, `${Math.min(...across)} to ${Math.max(...across)}`)
  assert.deepEqual(edge[0], edge.at(-1))
})

test('a dam stands on the land: grass, stones where it spills, an opening at its foot, no higher than its top', () => {
  const corners = damMesh([[0, 0], [40, 0], [80, 0]], { grounds: [60, 58, 60], top: 60, opening: 1 })
  const points = Array.from({ length: corners.length / FLOATS }, (_, k) => corners.slice(k * FLOATS, (k + 1) * FLOATS))
  assert.equal(points.length % 3, 0)
  assert.deepEqual([...new Set(points.map((point) => point[7]))].sort(), [GRASS, STONE, DARK])
  assert.ok(points.every(([, , ground, over]) => ground >= 58 && ground + over <= 60.21))
  assert.ok(points.every(([, , , , x, y, z]) => Math.abs(Math.hypot(x, y, z) - 1) < 1e-6 && z >= 0), 'lit from above')
  const spill = Math.max(...points.filter((point) => point[7] === STONE).map(([, , ground, over]) => ground + over))
  assert.ok(spill < 60, 'the water goes over the stones first')
  assert.deepEqual(damMesh([[0, 0]], { grounds: [60], top: 61, opening: 0 }), [])
})

test('the story has only the pages the plan can show, and ends on where to start', () => {
  const basin: PlanPlace = { kind: 'basin', lng: 4.2, lat: 50.6 }
  const change = { houses: 9 } as StormWorks['change']
  const works = { visits: [basin] } as unknown as PlanFigures & NonNullable<StormWorks['works']>
  const storm = { storm: '2021-07', ready: true, status: 'ready' } as Storm
  const names = (plan: StormWorks, made: PlanKind[], of = storm) => chaptersOf(plan, of, made).map(({ name }) => name)

  const bare = { status: 'ready', works } as StormWorks
  assert.deepEqual(names(bare, ['basin']), ['flood', 'hold', 'start'], 'computed before places were compared')
  const plan = { ...bare, changes: '/change', change } as StormWorks
  const pages = chaptersOf(plan, storm, ['basin', 'hedge', 'wet', 'orchard'])
  assert.deepEqual(pages.map(({ name }) => name), ['flood', 'origin', 'slopes', 'hold', 'room', 'feed', 'change', 'start'])
  assert.deepEqual([pages[3].at, pages[4].at, pages.at(-1)?.kinds], [basin, null, null])

  const pilots = { summer_mm: 35, valleys: [{ valley: 3 }] } as StormWorks['pilots']
  assert.deepEqual(names({ ...plan, pilots }, []).slice(-2), ['pilot', 'start'], 'the small valley is chosen before the first outings')
  assert.ok(!names({ ...plan, pilots: { summer_mm: 35, valleys: [] } }, []).includes('pilot'), 'none of that size in this commune')

  const neighbours = { ...plan } as StormWorks
  assert.ok(names(plan, [], { ...storm, neighbours }).includes('neighbours'))
  assert.ok(!names(neighbours, [], { ...storm, neighbours }).includes('neighbours'), 'nothing beside itself')
})
