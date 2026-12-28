import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toLngLat, toMercator, type GridMeta } from '../../../app/frontend/relief/grid.ts'
import { layRoads, pointAt, resample, roadJoints, roadMarks, smooth, surfaceOf, type RoadData, type XY } from '../../../app/frontend/relief/roads.ts'

function metaAround(lng: number, lat: number, cols: number, rows: number, cell = 1): GridMeta {
  const [x, y] = toMercator(lng, lat)
  return { west: x, north: y, step: cell / Math.cos((lat * Math.PI) / 180), cols, rows, cellSizeM: cell }
}
const meta = metaAround(4.9, 50.34, 201, 201)
const at = (x: number, y: number) => toLngLat(meta, { x, y })

let ids = 0
function road(kind: string, points: Array<[number, number]>, nodes: number[], more: Partial<RoadData> = {}): RoadData {
  return {
    id: `w${++ids}`, kind, name: null, ref: null, points: points.map(([x, y]) => at(x, y)), nodes, width: null, lanes: null,
    oneway: 0, surface: null, maxspeed: null, bridge: false, tunnel: false, ...more,
  }
}
const near = (a: number, b: number, within = 0.05) => assert.ok(Math.abs(a - b) <= within, `${a} is not ${b}`)

test('a road is cut at the edge of the terrain and keeps the nodes it passes', () => {
  const [laid] = layRoads(meta, { roads: [road('tertiary', [[-100, 50], [100, 50], [300, 50]], [1, 2, 3])], edges: [] })
  assert.equal(laid.start, -1)
  assert.equal(laid.end, -1)
  assert.ok(laid.points[0].x >= -3 && laid.points[0].x < 0)
  assert.ok(laid.points[laid.points.length - 1].x > 200)
  assert.deepEqual(laid.nodes.map((n) => n.id), [2])
  near(pointAt(laid, laid.nodes[0].at).x, 100)
  near(laid.half[5], 3)
})

test('ways cut by OpenStreetMap are one road again, unless a street opens there', () => {
  const parts = () => [
    road('residential', [[20, 50], [80, 50]], [1, 2], { maxspeed: 30 }),
    // Drawn the other way round.
    road('residential', [[150, 50], [80, 50]], [3, 2]),
  ]
  const whole = layRoads(meta, { roads: parts(), edges: [] })
  assert.equal(whole.length, 1)
  assert.equal(whole[0].maxspeed, 30)
  near(whole[0].along[whole[0].along.length - 1], 130)
  const crossed = layRoads(meta, { roads: [...parts(), road('residential', [[80, 50], [80, 120]], [2, 9])], edges: [] })
  assert.equal(crossed.length, 3)
  assert.equal(roadJoints(crossed).length, 3)
})

test('a road moves between its measured edges and takes their width', () => {
  const edges = [[at(0, 47), at(200, 47)], [at(0, 53.5), at(200, 53.5)]]
  const [laid] = layRoads(meta, { roads: [road('tertiary', [[0, 51], [200, 51]], [1, 2])], edges })
  const middle = laid.points.length >> 1
  near(laid.points[middle].y, 50.25)
  near(laid.half[middle], 3.25)
  // A gap in the edges (a driveway) changes nothing; no edges at all: the usual width.
  const [gap] = layRoads(meta, { roads: [road('tertiary', [[0, 51], [200, 51]], [1, 2])], edges: [[at(0, 47), at(90, 47)], [at(110, 47), at(200, 47)], edges[1]] })
  near(gap.half[gap.half.length >> 1], 3.25)
  // A width noted on the road wins.
  const [noted] = layRoads(meta, { roads: [road('tertiary', [[0, 51], [200, 51]], [1, 2], { width: 5 })], edges })
  near(noted.half[middle], 2.5)
})

test('what a road is made of: its tag, else what its kind usually is', () => {
  assert.equal(surfaceOf({ kind: 'residential', surface: null }), 'asphalt')
  assert.equal(surfaceOf({ kind: 'residential', surface: 'sett' }), 'paved')
  assert.equal(surfaceOf({ kind: 'track', surface: null }), 'ruts')
  assert.equal(surfaceOf({ kind: 'track', surface: 'asphalt' }), 'asphalt')
  assert.equal(surfaceOf({ kind: 'path', surface: 'gravel' }), 'path')
})

test('tunnels and unknown kinds are not drawn, the wider roads come last', () => {
  const laid = layRoads(meta, { roads: [
    road('secondary', [[0, 100], [200, 100]], [1, 2]), road('track', [[0, 20], [200, 20]], [3, 4]),
    road('primary', [[0, 60], [200, 60]], [5, 6], { tunnel: true }), road('steps', [[0, 60], [200, 60]], [5, 6]),
  ], edges: [] })
  assert.deepEqual(laid.map((r) => r.kind), ['track', 'secondary'])
})

test('painted lines stop where a street opens', () => {
  const laid = layRoads(meta, { roads: [
    road('secondary', [[0, 100], [100, 100], [200, 100]], [1, 2, 3]), road('residential', [[100, 100], [100, 180]], [2, 4]),
  ], edges: [] })
  const main = laid.find((r) => r.kind === 'secondary')!
  const marks = roadMarks(laid).get(main)!
  const index = main.points.findIndex((p) => p.x >= 100)
  // The street opens to the south: right of someone driving east.
  assert.equal(marks.right[index], 0)
  assert.equal(marks.left[index], 1)
  assert.equal(marks.centre[index], 1)
  assert.equal(marks.right[5], 1)
  assert.equal(roadMarks(laid).size, 1, 'a residential street has no painted line')
})

test('resampling keeps the ends and smoothing rounds the corners', () => {
  const corner: XY[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]
  const even = resample(corner, 2)
  assert.equal(even.length, 11)
  assert.deepEqual(even[10], { x: 10, y: 10 })
  const round = smooth(even, 4)
  assert.deepEqual(round[0], { x: 0, y: 0 })
  assert.ok(round[5].x < 9.5 && round[5].y > 0.5)
})
