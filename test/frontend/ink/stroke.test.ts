import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inkPolygons, perfectShape, simplify, strokeOutline, strokesOf, withoutStroke, withStroke, type InkStroke } from '../../../app/frontend/map/ink/stroke.ts'
import { strokeGeometry } from '../../../app/frontend/map/ink/convertGeometry.ts'
import { landmarkTransform, placeStrokes, toHex } from '../../../app/frontend/map/ink/svgImport.ts'

const line = [[4.87, 50.33], [4.8701, 50.33005], [4.8702, 50.3301], [4.8703, 50.33012]]

test('a stroke is painted as a closed outline around its centre line', () => {
  const ring = strokeOutline(line, { b: 'pencil', w: 0.3, p: [20, 60, 90, 40] })
  assert.ok(ring && ring.length > 8)
  assert.deepEqual(ring[0], ring[ring.length - 1])
  // The outline stays within a stroke's width of the line (in degrees, ~0.3 m).
  const lngs = ring.map((p) => p[0])
  assert.ok(Math.min(...lngs) > 4.87 - 0.00001 && Math.max(...lngs) < 4.8703 + 0.00001)
})

test('more pressure, a wider pencil line', () => {
  const width = (p: number) => {
    // A pen gives many samples along a stroke.
    const samples = Array.from({ length: 12 }, (_, i) => [4.87 + i * 0.00005, 50.33])
    const ring = strokeOutline(samples, { b: 'pencil', w: 0.5, p: samples.map(() => p) })!
    const lats = ring.map((q) => q[1])
    return Math.max(...lats) - Math.min(...lats)
  }
  assert.ok(width(90) > width(20) * 1.5)
})

test('an imported filled shape is its own outline', () => {
  const ring = [[0, 0], [1, 0], [1, 1]]
  assert.deepEqual(strokeOutline(ring, { b: 'marker', w: 0.01, o: true }), [[0, 0], [1, 0], [1, 1], [0, 0]])
})

test('strokes are read only when they match the lines', () => {
  const strokes: InkStroke[] = [{ b: 'pencil', w: 0.1 }]
  assert.deepEqual(strokesOf({ strokes }, 1), strokes)
  assert.deepEqual(strokesOf({ strokes: JSON.stringify(strokes) }, 1), strokes)
  assert.equal(strokesOf({ strokes }, 2), null)
  assert.equal(strokesOf({ strokes: [{ b: 'brush', w: 1 }] }, 1), null)
  assert.equal(strokesOf({}, 1), null)
})

test('a stroke joins a sketch and leaves it', () => {
  const first = withStroke(null, null, line, { b: 'pencil', w: 0.1 })
  assert.equal(first.geometry.type, 'LineString')
  const second = withStroke(first.geometry, first.strokes, line.slice(0, 2), { b: 'wash', w: 0.4 })
  assert.equal(second.geometry.type, 'MultiLineString')
  assert.deepEqual(second.strokes.map((s) => s.b), ['pencil', 'wash'])
  const back = withoutStroke(second.geometry, second.strokes, 0)!
  assert.equal(back.geometry.type, 'LineString')
  assert.deepEqual(back.strokes!.map((s) => s.b), ['wash'])
  assert.equal(withoutStroke(back.geometry, back.strokes, 0), null)
})

test('an old sketch without strokes gets an even line when the pen adds one', () => {
  const old = { type: 'LineString' as const, coordinates: line }
  const next = withStroke(old, null, line, { b: 'marker', w: 0.1 })
  assert.equal(next.strokes.length, 2)
})

test('ink polygons carry the sketch and how to paint it', () => {
  const feature = { type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: line }, properties: { id: 7, kind: 'sketch', strokes: [{ b: 'wash', w: 0.4 }], notes: 'x' } }
  const [polygon] = inkPolygons(feature, '#2a6fdb', 1)
  assert.equal(polygon.properties!.id, 7)
  assert.equal(polygon.properties!.ink_color, '#2a6fdb')
  assert.equal(polygon.properties!.ink_opacity, 0.32)
  assert.equal(polygon.properties!.notes, undefined)
})

test('held still: straight line, closed shape or smoothed line', () => {
  const straight = Array.from({ length: 20 }, (_, i) => [i * 10, i * 0.3, 0.5])
  assert.equal(perfectShape(straight)!.shape, 'line')
  const circle = Array.from({ length: 40 }, (_, i) => [100 + 50 * Math.cos((i / 39) * 2 * Math.PI), 100 + 50 * Math.sin((i / 39) * 2 * Math.PI), 0.5])
  const closed = perfectShape(circle)!
  assert.equal(closed.shape, 'closed')
  assert.deepEqual(closed.points[0], closed.points[closed.points.length - 1])
  const wave = Array.from({ length: 40 }, (_, i) => [i * 5, 30 * Math.sin(i / 4), 0.5])
  assert.equal(perfectShape(wave)!.shape, 'open')
  assert.equal(perfectShape([[0, 0, 0.5], [1, 1, 0.5]]), null)
})

test('simplify keeps the corners', () => {
  assert.deepEqual(simplify([[0, 0], [1, 0.01], [2, 0], [2, 2]], 0.1), [[0, 0], [2, 0], [2, 2]])
})

test('a stroke becomes a line or a closed surface with fewer points', () => {
  const wobbly = Array.from({ length: 60 }, (_, i) => [4.87 + i * 0.00001, 50.33 + (i % 2) * 0.0000002])
  const path = strokeGeometry(wobbly, false)!
  assert.equal(path.type, 'LineString')
  assert.ok((path as { coordinates: unknown[] }).coordinates.length < 5)
  const loop = Array.from({ length: 50 }, (_, i) => [4.87 + 0.0002 * Math.cos((i / 49) * 2 * Math.PI), 50.33 + 0.0001 * Math.sin((i / 49) * 2 * Math.PI)])
  const surface = strokeGeometry(loop, true) as { type: string; coordinates: number[][][] }
  assert.equal(surface.type, 'Polygon')
  assert.deepEqual(surface.coordinates[0][0], surface.coordinates[0][surface.coordinates[0].length - 1])
})

test('two landmarks scale, turn and place the drawing', () => {
  // 100 units of the drawing, left to right, laid on 20 m due north.
  const places = [[4.87, 50.33], [4.87, 50.33 + 20 / 110574]] as [number[], number[]]
  const transform = landmarkTransform([[0, 0], [100, 0]], places)!
  assert.ok(Math.abs(transform.metresPerUnit - 0.2) < 1e-6)
  const [lng, lat] = transform.place([100, 0])
  assert.ok(Math.abs(lng - places[1][0]) < 1e-7 && Math.abs(lat - places[1][1]) < 1e-7)
  // The drawing's y goes down: a point below the first landmark lands to its east (turned with the line).
  const below = transform.place([0, 50])
  assert.ok(below[0] > 4.87)
  assert.equal(landmarkTransform([[0, 0], [0, 0]], places), null)
})

test('imported strokes keep their line weight on the ground, one sketch per colour', () => {
  const transform = landmarkTransform([[0, 0], [100, 0]], [[4.87, 50.33], [4.87 + 10 / (111320 * Math.cos((50.33 * Math.PI) / 180)), 50.33]])!
  const groups = placeStrokes({
    strokes: [
      { points: [[0, 0], [50, 0]], width: 2, outline: false, color: '#1b1712' },
      { points: [[0, 0], [10, 0], [10, 10]], width: 0, outline: true, color: '#3d7d42' },
      { points: [[0, 10], [50, 10]], width: 4, outline: false, color: '#1b1712' },
    ],
    total: 3,
    bbox: [0, 0, 50, 10],
  }, transform)
  assert.deepEqual(groups.map((g) => g.color), ['#1b1712', '#3d7d42'])
  // 2 units × 0.1 m = 0.2 m, painted by a marker twice its width.
  assert.equal(groups[0].strokes[0].w, 0.1)
  assert.equal(groups[1].strokes[0].o, true)
})

test('colours as the browser computes them', () => {
  assert.equal(toHex('rgb(27, 23, 18)'), '#1b1712')
  assert.equal(toHex('rgba(0, 0, 0, 0)'), null)
  assert.equal(toHex('#ABC'), '#aabbcc')
  assert.equal(toHex('none'), null)
})
