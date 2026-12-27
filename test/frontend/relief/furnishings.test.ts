import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { pointParts } from '../../../app/frontend/relief/fixtures.ts'
import { furnishingParts, furnishings, partSpot, standsInRelief } from '../../../app/frontend/relief/furnishings.ts'
import { FurnishingLayer } from '../../../app/frontend/relief/furnishingModels.ts'
import { toLngLat, toMercator, type GridMeta } from '../../../app/frontend/relief/grid.ts'

const [x, y] = toMercator(4.9, 50.34)
const meta: GridMeta = { west: x, north: y, step: 1 / Math.cos((50.34 * Math.PI) / 180), cols: 100, rows: 100, cellSizeM: 1 }
const at = (px: number, py: number) => toLngLat(meta, { x: px, y: py })
const point = (px: number, py: number, properties: Record<string, unknown>) => ({ geometry: { type: 'Point' as const, coordinates: at(px, py) }, properties })
const line = (points: [number, number][], properties: Record<string, unknown>) => ({ geometry: { type: 'LineString' as const, coordinates: points.map(([a, b]) => at(a, b)) }, properties })
const near = (a: number, b: number, by = 0.05) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`)

const library = readFileSync(new URL('../../../config/map_elements.yml', import.meta.url), 'utf8')
const withFootprint = [...library.matchAll(/^ {6}(\w+):\n((?: {8}.*\n)+)/gm)].filter(([, , body]) => /footprint: /.test(body)).map(([, kind]) => kind)

test('every element drawn at its size on the plan has its volume', () => {
  assert.ok(withFootprint.length > 20)
  for (const kind of withFootprint) {
    const parts = pointParts(kind, {})
    assert.ok(parts.length, `${kind} has no volume`)
    for (const part of parts) {
      assert.ok(part.size.every((n) => Number.isFinite(n) && n > 0) && part.at.every(Number.isFinite), `${kind}: ${JSON.stringify(part)}`)
      assert.match(part.color, /^#[0-9a-f]{6}$/)
    }
  }
})

test('a kind the library draws otherwise, or not at all, has none', () => {
  assert.deepEqual(furnishingParts('pond', {}), [])
  assert.deepEqual(furnishingParts('constructor', {}), [])
  assert.ok(!standsInRelief('constructor'))
  assert.ok(standsInRelief('steps') && standsInRelief('bench'))
  assert.ok(!standsInRelief('sandpit'))
})

test('sizes and variants come from the card', () => {
  const top = (props: object) => Math.max(...furnishingParts('light_dwelling', { length_m: 4, width_m: 4, ...props }).map((p) => p.at[2] + p.size[2]))
  assert.ok(top({ dwelling_type: 'tipi' }) > top({ dwelling_type: 'yurt' }))
  assert.equal(furnishingParts('gathering_circle', { seating: 'stones', seats: 9 }).length, 9)
  near(furnishingParts('treehouse', { height_m: 4 }).find((p) => p.size[2] === 0.1)!.at[2], 4)
})

test('homes on wheels keep to their length and stand taller than someone', () => {
  for (const kind of ['tiny_house', 'living_wagon', 'caravan', 'mobile_home']) {
    const parts = furnishingParts(kind, { length_m: 6, width_m: 2.4 })
    assert.ok(standsInRelief(kind) && parts.length > 8, kind)
    const walls = parts.filter((p) => p.shape === 'box')
    assert.ok(Math.max(...walls.map((p) => p.size[0])) <= 6.1, kind)
    assert.ok(Math.max(...walls.map((p) => p.at[2] + p.size[2])) > 1.9, kind)
  }
})

test('an element turns to the side it faces', () => {
  // Ahead of someone facing east is east; their right is south.
  const spot = partSpot({ x: 10, y: 10, heading: 90 }, [1, 2, 0])
  near(spot.x, 12)
  near(spot.y, 11)
})

test('drafts, refused and removed elements do not stand', () => {
  const bench = { id: 1, kind: 'bench' }
  assert.equal(furnishings(meta, [point(5, 5, bench)]).length, 1)
  for (const gone of [{ status: 'draft' }, { status: 'rejected' }, { removed_on: '2026-01-01' }]) {
    assert.equal(furnishings(meta, [point(5, 5, { ...bench, ...gone })]).length, 0)
  }
})

test('steps climb with the ground, a footbridge spans it', () => {
  const [flight] = furnishings(meta, [line([[10, 10], [10, 13.6]], { id: 1, kind: 'steps', material: 'stone' })])
  assert.equal(flight.parts.length, 10)
  near(flight.heading, 180)
  assert.equal(flight.standing, 'each')
  const stretches = furnishings(meta, [line([[10, 10], [14, 10], [14, 14]], { id: 2, kind: 'footbridge' })])
  assert.equal(stretches.length, 2)
  near(stretches[0].span!.end, 0.5)
  near(stretches[1].span!.to.y, 14)
})

test('the meshes stand on the ground, and a ray finds the element', () => {
  const layer = new FurnishingLayer(furnishings(meta, [point(50, 50, { id: 7, kind: 'light_dwelling', dwelling_type: 'yurt', length_m: 6, width_m: 6 })]), (px) => 100 + px / 50)
  layer.place({ x0: 50, z0: 50, zBase: 100, exaggeration: 1 })
  const box = new THREE.Box3().setFromObject(layer.group)
  // Level on the highest ground under it, its base down to the lowest.
  assert.ok(box.min.y < 0.95 && box.max.y > 3.5, `${box.min.y} to ${box.max.y}`)
  assert.equal(layer.pick(new THREE.Raycaster(new THREE.Vector3(0, 50, 0), new THREE.Vector3(0, -1, 0))), 7)
  assert.equal(layer.pick(new THREE.Raycaster(new THREE.Vector3(9, 50, 0), new THREE.Vector3(0, -1, 0))), null)
})

test('a gable is closed: seen from any side, its faces look outward', () => {
  const layer = new FurnishingLayer([{ id: 'a', featureId: 1, kind: 'x', x: 0, y: 0, heading: 0, standing: 'spot', parts: [{ shape: 'prism', at: [0, 0, 0], size: [2, 2, 1], color: '#ffffff' }] }], () => 0)
  layer.place({ x0: 0, z0: 0, zBase: 0, exaggeration: 1 })
  const middle = new THREE.Vector3(0, 0.3, 0)
  for (const side of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
    const way = new THREE.Vector3(...side)
    assert.equal(layer.pick(new THREE.Raycaster(middle.clone().addScaledVector(way, 5), way.clone().negate())), 1, side.join())
  }
})
