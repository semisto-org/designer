import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { fixtures, framed, groundTint, hasModel, pointParts, ribbons } from '../../../app/frontend/relief/fixtures.ts'
import { FurnishingLayer } from '../../../app/frontend/relief/furnishingModels.ts'
import { toLngLat, toMercator, type GridMeta } from '../../../app/frontend/relief/grid.ts'

const [x, y] = toMercator(4.9, 50.34)
const meta: GridMeta = { west: x, north: y, step: 1 / Math.cos((50.34 * Math.PI) / 180), cols: 100, rows: 100, cellSizeM: 1 }
const at = (px: number, py: number) => toLngLat(meta, { x: px, y: py })
const OUTLINE: [number, number][] = [[20, 20], [32, 20], [32, 28], [20, 28], [20, 20]]
const GEOMETRY = {
  Point: { type: 'Point' as const, coordinates: at(20, 20) },
  LineString: { type: 'LineString' as const, coordinates: [at(20, 20), at(30, 20), at(38, 26)] },
  Polygon: { type: 'Polygon' as const, coordinates: [OUTLINE.map(([a, b]) => at(a, b))] },
}
type Shape = keyof typeof GEOMETRY
const element = (kind: string, shape: Shape, properties: Record<string, unknown> = {}) => ({ geometry: GEOMETRY[shape], properties: { id: 7, kind, ...properties } })

/** The kinds of the library, with the geometries they take. */
const library = readFileSync(new URL('../../../config/map_elements.yml', import.meta.url), 'utf8')
const kinds = [...library.matchAll(/^ {6}(\w+):\n((?: {8}.*\n)+)/gm)].flatMap(([, kind, body]) => {
  const geometry = body.match(/^ {8}geometry: (.+)$/m)?.[1] ?? ''
  return (['Point', 'LineString', 'Polygon'] as const).filter((shape) => new RegExp(`\\b${shape}\\b`).test(geometry)).map((shape) => ({ kind, shape, pickable: !/pickable: false/.test(body) }))
})

// Raised or dug elsewhere: the relief itself (design.ts, grading.ts), buildings.ts, fences.ts, hedges.ts, plants, pontoons.ts, figures.ts.
const ELSEWHERE = new Set([
  'pond', 'basin', 'wetland', 'dry_pond', 'swale', 'keyline', 'ditch', 'half_moon', 'check_dam', 'fascine', 'beaver_dam_analogue', 'diversion', 'hedge_bank', 'mound', 'raised_bed',
  'terrace', 'graded_terrace', 'graded_profile', 'building', 'wall', 'climber_support', 'shed', 'cabin', 'shelter', 'greenhouse', 'fence', 'paddock', 'dead_hedge', 'hedge', 'windbreak', 'existing_hedge', 'existing_tree',
  'pontoon', 'scale_figure',
])
// Kinds whose surface alone is drawn elsewhere: a building raised by buildings.ts, boards around a bed (furnishings.ts).
const SURFACE_ELSEWHERE = new Set(['fruit_store', 'nursery_bed', 'sandpit'])

test('every element one can pick has its model, or is drawn by the relief itself', () => {
  assert.ok(kinds.length > 90)
  const flat = kinds.filter(({ kind, shape, pickable }) => pickable && !ELSEWHERE.has(kind) && !(shape === 'Polygon' && SURFACE_ELSEWHERE.has(kind)) && !hasModel(kind, GEOMETRY[shape])).map(({ kind, shape }) => `${kind} (${shape})`)
  assert.deepEqual(flat, [])
})

test('what has a model stands, in sound solids, whatever its card says', () => {
  for (const { kind, shape } of kinds) {
    if (!hasModel(kind, GEOMETRY[shape])) continue
    for (const properties of [{}, { width_m: 'x', capacity_l: -4, height_m: null }]) {
      const feature = element(kind, shape, properties)
      const standing = fixtures(meta, [feature])
      assert.ok(standing.length || ribbons(meta, [feature]).length || groundTint(kind, properties), `${kind} (${shape}) shows nothing`)
      for (const { parts } of standing) {
        for (const part of parts) assert.ok(part.size.every((n) => Number.isFinite(n) && n > 0) && part.at.every(Number.isFinite), `${kind}: ${JSON.stringify(part)}`)
      }
    }
  }
})

test('the card changes the model', () => {
  const widest = (properties: object) => Math.max(...pointParts('water_tank', { tank_type: 'above_ground', depth_m: 2, ...properties }).map((p) => p.size[0]))
  assert.ok(widest({ capacity_l: 20_000 }) > widest({ capacity_l: 2000 }) * 2)
  assert.notDeepEqual(pointParts('compost', { compost_type: 'heap' }), pointParts('compost', { compost_type: 'bins' }))
  const top = (tank_type: string) => Math.max(...pointParts('gas_tank', { tank_type, capacity_l: 2750 }).map((p) => p.at[2] + p.size[2]))
  assert.ok(top('above_ground') > 1.2 && top('buried') < 0.5)
  const poles = (properties: object) => fixtures(meta, [element('electric_line', 'LineString', properties)]).filter((f) => f.id.includes('-p')).length
  assert.equal(poles({ buried: true }), 0)
  assert.equal(poles({ buried: false }), 3)
})

test('paths, tracks and rivers are ribbons at their width; stepping stones are stones', () => {
  const [path] = ribbons(meta, [element('path', 'LineString', { width_m: 2, surface: 'gravel' })])
  assert.equal(path.half[0], 1)
  assert.equal(path.surface, 'gravel')
  assert.equal(ribbons(meta, [element('river', 'LineString')])[0].surface, 'water')
  assert.deepEqual(ribbons(meta, [element('path', 'LineString', { surface: 'stepping_stones' })]), [])
})

test('drafts, refused and removed elements do not stand', () => {
  for (const gone of [{ status: 'draft' }, { status: 'rejected' }, { removed_on: '2026-01-01' }]) {
    assert.deepEqual(fixtures(meta, [element('well', 'Point', gone)]), [])
    assert.deepEqual(ribbons(meta, [element('path', 'LineString', gone)]), [])
  }
})

test('a large surface and a long line stay light', () => {
  const wide = { type: 'Polygon' as const, coordinates: [[[0, 0], [900, 0], [900, 900], [0, 900], [0, 0]].map(([a, b]) => at(a, b))] }
  const long = { type: 'LineString' as const, coordinates: [at(0, 0), at(5000, 0)] }
  const count = (kind: string, geometry: object, cover?: string) => fixtures(meta, [{ geometry: geometry as never, properties: { kind, cover } }]).reduce((sum, f) => sum + f.parts.length, 0)
  assert.ok(count('land_cover', wide, 'woodland') < 1200)
  assert.ok(count('water_pipe', long) < 1500)
})

test('an orchard is grass: no tree stands that nobody planted', () => {
  const standing = fixtures(meta, [element('land_cover', 'Polygon', { cover: 'orchard' })])
  const highest = Math.max(...standing.flatMap(({ parts }) => parts.map((p) => p.at[2] + p.size[2])))
  assert.ok(standing.length > 0)
  assert.ok(highest < 0.5, `something stands ${highest} m high`)
})

test('a surface is framed along its longest side', () => {
  const { centre, length, width } = framed(OUTLINE.map(([a, b]) => ({ x: a, y: b })))
  assert.deepEqual([centre.x, centre.y, length, width].map(Math.round), [26, 24, 12, 8])
})

test('a ray finds the element at the top of its mast', () => {
  const layer = new FurnishingLayer(fixtures(meta, [element('pump', 'Point', { pump_power: 'wind' })]), () => 100)
  layer.place({ x0: 0, z0: 0, zBase: 100, exaggeration: 1 })
  layer.group.updateMatrixWorld(true)
  const ray = new THREE.Raycaster(new THREE.Vector3(20, 6.1, 60), new THREE.Vector3(0, 0, -1))
  assert.equal(layer.pick(ray), 7)
  layer.dispose()
})
