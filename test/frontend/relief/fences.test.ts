import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FENCE_STYLES, fenceRuns, fenceType, spotsAlong, type FenceRun } from '../../../app/frontend/relief/fences.ts'
import { FenceLayer } from '../../../app/frontend/relief/fenceModels.ts'
import { toLngLat, toMercator, type GridMeta } from '../../../app/frontend/relief/grid.ts'

function metaAround(lng: number, lat: number, cols: number, rows: number, cell = 1): GridMeta {
  const [x, y] = toMercator(lng, lat)
  const step = cell / Math.cos((lat * Math.PI) / 180)
  return { west: x, north: y, step, cols, rows, cellSizeM: cell }
}

const meta = metaAround(4.9, 50.34, 100, 100)
const at = (x: number, y: number) => toLngLat(meta, { x, y })

test('a fence line and a paddock that names its fence stand in 3D, by type and height', () => {
  const runs = fenceRuns(meta, [
    { geometry: { type: 'LineString', coordinates: [at(10, 10), at(30, 10)] }, properties: { id: 1, kind: 'fence', fence_type: 'chestnut_paling', height_m: 1.5 } },
    { geometry: { type: 'Polygon', coordinates: [[at(40, 40), at(60, 40), at(60, 60), at(40, 40)]] }, properties: { id: 2, kind: 'paddock', fence_type: 'electric' } },
    // A paddock without a fence named, a draft, a fence taken away: nothing.
    { geometry: { type: 'Polygon', coordinates: [[at(0, 0), at(5, 0), at(5, 5), at(0, 0)]] }, properties: { id: 3, kind: 'paddock' } },
    { geometry: { type: 'LineString', coordinates: [at(0, 0), at(5, 0)] }, properties: { id: 4, kind: 'fence', status: 'draft' } },
    { geometry: { type: 'LineString', coordinates: [at(0, 0), at(5, 0)] }, properties: { id: 5, kind: 'fence', removed_on: '2026-01-01' } },
  ])
  assert.equal(runs.length, 2)
  assert.equal(runs[0].type, 'chestnut_paling')
  assert.equal(runs[0].height, 1.5)
  assert.ok(Math.abs(runs[0].points[1].x - 30) < 0.01)
  assert.equal(runs[1].type, 'electric')
  assert.equal(runs[1].height, 1, 'an electric fence stands lower by default')
  assert.equal(runs[1].points.length, 4)
})

test('an unknown type is a wire mesh, and each type has what runs between its posts', () => {
  assert.equal(fenceType('barbelé'), 'wire_mesh')
  assert.ok(FENCE_STYLES.wire_mesh.panel)
  assert.ok(FENCE_STYLES.chestnut_paling.slats)
  assert.equal(FENCE_STYLES.electric.strands.length, 3)
})

test('posts are spaced evenly along each side, a post at every corner', () => {
  const posts = spotsAlong([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }], 2.5)
  assert.deepEqual(posts.map((p) => [p.x, p.y]), [[0, 0], [2.5, 0], [5, 0], [7.5, 0], [10, 0], [10, 2.5], [10, 5]])
  // Slats run on through the corners, at their own spacing, and a long line is capped.
  const slats = spotsAlong([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0.1, { corners: false })
  assert.equal(slats.length, 11)
  assert.equal(spotsAlong([{ x: 0, y: 0 }, { x: 1000, y: 0 }], 0.1, { corners: false, limit: 500 }).length, 500)
})

test("a climber's supports stand with the fences: a line, a pergola's outline, a single post", () => {
  const runs = fenceRuns(meta, [
    { geometry: { type: 'LineString', coordinates: [at(10, 10), at(14, 10)] }, properties: { id: 7, kind: 'climber_support', support_type: 'wires', height_m: 1.8 } },
    { geometry: { type: 'Polygon', coordinates: [[at(20, 20), at(24, 20), at(24, 23), at(20, 20)]] }, properties: { id: 8, kind: 'climber_support', support_type: 'pergola' } },
    { geometry: { type: 'Point', coordinates: at(30, 30) }, properties: { id: 9, kind: 'climber_support', support_type: 'post', height_m: 9 } },
  ])
  assert.deepEqual(runs.map((r) => r.type), ['support_wires', 'support_pergola', 'support_post'])
  assert.equal(runs[0].height, 1.8)
  assert.equal(runs[1].height, 2, 'a support with no height: 2 m')
  assert.equal(runs[2].height, 6, 'capped at 6 m')
  assert.equal(runs[2].points.length, 1)
  assert.equal(spotsAlong(runs[2].points, FENCE_STYLES[runs[2].type].postSpacing).length, 1, 'one post')
})

test('a dead hedge stands as a mass of branches as wide as it is drawn, not as a single wire', () => {
  const runs = fenceRuns(meta, [
    { geometry: { type: 'LineString', coordinates: [at(10, 10), at(30, 10)] }, properties: { id: 1, kind: 'dead_hedge', height_m: 1.4, width_m: 1 } },
  ])
  assert.ok(runs.length > 1)
  assert.ok(runs.every((run) => run.type === 'dead_hedge' && run.height <= 1.4))
  const ys = runs.map((run) => run.points[0].y)
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.4 && Math.max(...ys) - Math.min(...ys) <= 1.01)
})

test('a whole garden of fences is three meshes: its boxes, its wires and rails, its see-through panels', () => {
  const corner = (x: number): FenceRun['points'] => [{ x, y: 0 }, { x, y: 20 }, { x: x + 20, y: 20 }]
  const types = Object.keys(FENCE_STYLES) as FenceRun['type'][]
  const layer = new FenceLayer(types.map((type, i) => ({ type, height: 1.4, points: corner(i * 30) })), (x) => x / 10)
  layer.place({ x0: 0, z0: 0, zBase: 0, exaggeration: 1 })
  const opaque = layer.group.children.filter((mesh) => !((mesh as THREE.Mesh).material as THREE.Material).transparent)
  assert.equal(opaque.length, 2)
  const band = opaque.find((mesh) => !(mesh as THREE.InstancedMesh).isInstancedMesh) as THREE.Mesh
  // Each keeps its own colour.
  const color = band.geometry.getAttribute('color')
  const shown = new Set(Array.from({ length: color.count }, (_, i) => new THREE.Color().fromBufferAttribute(color, i).getHexString()))
  assert.deepEqual([...shown].sort(), [...new Set(types.flatMap((type) => FENCE_STYLES[type].strands.map((strand) => new THREE.Color(strand.color).getHexString())))].sort())
  layer.dispose()
})
