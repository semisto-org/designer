import assert from 'node:assert/strict'
import { test } from 'node:test'
import { densified, distanceToLine, DrawTool, EditTool, geometryOf, inside, measured, pointsOf, type XY } from '../../../app/frontend/relief/shapeTool.ts'

// A view from straight above, ten pixels per metre.
const from = (p: XY) => (q: XY) => Math.hypot(p.x - q.x, p.y - q.y) * 10
const click = (tool: DrawTool, x: number, y: number) => tool.click({ x, y }, from({ x, y }))
const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]

test('a point is drawn in one click', () => {
  const tool = new DrawTool('point')
  assert.equal(click(tool, 3, 4), true)
  assert.deepEqual(tool.points, [{ x: 3, y: 4 }])
})

test('a line ends with a second click on its last point', () => {
  const tool = new DrawTool('linestring')
  assert.equal(click(tool, 0, 0), false)
  // One point is no line yet: a double click there changes nothing.
  assert.equal(click(tool, 0.1, 0), false)
  assert.equal(tool.points.length, 1)
  assert.equal(click(tool, 5, 0), false)
  assert.equal(click(tool, 5.1, 0), true)
  assert.equal(tool.points.length, 2)
})

test('an outline closes on its first point, from three points on', () => {
  const tool = new DrawTool('polygon')
  click(tool, 0, 0)
  click(tool, 10, 0)
  assert.equal(tool.ready, false)
  click(tool, 10, 10)
  assert.equal(tool.ready, true)
  assert.equal(click(tool, 0.5, 0.5), true)
  assert.equal(tool.points.length, 3)
})

test('the last point can be taken back', () => {
  const tool = new DrawTool('linestring')
  click(tool, 0, 0)
  click(tool, 5, 0)
  assert.equal(tool.back(), true)
  assert.equal(tool.points.length, 1)
  assert.equal(tool.back(), true)
  assert.equal(tool.back(), false)
})

test('a point of an outline is dragged, and put back', () => {
  const tool = new EditTool('polygon', square)
  const at = { x: 10.2, y: 0 }
  assert.equal(tool.grab(at, from(at)), true)
  tool.drag({ x: 14, y: -2 })
  assert.equal(tool.drop(), true)
  assert.deepEqual(tool.points[1], { x: 14, y: -2 })
  assert.equal(tool.back(), true)
  assert.deepEqual(tool.points, square)
})

test('the middle of a side becomes a point, the closing side included', () => {
  const tool = new EditTool('polygon', square)
  const at = { x: 0, y: 5 }
  assert.equal(tool.grab(at, from(at)), true)
  tool.drag({ x: -3, y: 5 })
  tool.drop()
  assert.equal(tool.points.length, 5)
  assert.deepEqual(tool.points[4], { x: -3, y: 5 })
})

test('away from the shape, nothing is taken: the pointer turns the view', () => {
  const tool = new EditTool('polygon', square)
  const at = { x: 5, y: 5 }
  assert.equal(tool.grab(at, from(at)), false)
})

test('a tap on a point picks it without changing the shape, then it can go', () => {
  const tool = new EditTool('polygon', square)
  tool.grab(square[2], from(square[2]))
  assert.equal(tool.drop(), false)
  assert.equal(tool.canUndo, false)
  assert.equal(tool.removePicked(), true)
  assert.equal(tool.points.length, 3)
  // A surface keeps three points.
  tool.grab(tool.points[0], from(tool.points[0]))
  tool.drop()
  assert.equal(tool.removePicked(), false)
})

test('a whole surface is carried from inside it', () => {
  const tool = new EditTool('polygon', square, true)
  const at = { x: 5, y: 5 }
  assert.equal(tool.grab(at, from(at)), true)
  tool.drag({ x: 8, y: 4 })
  tool.drop()
  assert.deepEqual(tool.points[0], { x: 3, y: -1 })
  tool.put({ x: 0, y: 0 })
  assert.deepEqual(tool.points[0], { x: -5, y: -5 })
})

test('measures, distances and draping', () => {
  assert.deepEqual(measured('polygon', square), { lengthM: null, areaM2: 100 })
  assert.deepEqual(measured('linestring', square.slice(0, 3)), { lengthM: 20, areaM2: null })
  assert.equal(inside({ x: 5, y: 5 }, square), true)
  assert.equal(inside({ x: 15, y: 5 }, square), false)
  assert.equal(distanceToLine({ x: 5, y: 3 }, square.slice(0, 2)), 3)
  assert.equal(densified([{ x: 0, y: 0 }, { x: 10, y: 0 }], 2.5).length, 5)
})

test('a surface goes to the grid and back with its hole', () => {
  const back = (p: XY): [number, number] => [p.x, p.y]
  const geometry = geometryOf('polygon', square, back, [[{ x: 2, y: 2 }, { x: 4, y: 2 }, { x: 4, y: 4 }]])
  assert.equal(geometry.type, 'Polygon')
  assert.deepEqual(pointsOf(geometry, ([x, y]) => ({ x, y })), square)
  if (geometry.type === 'Polygon') assert.deepEqual(geometry.coordinates[1].length, 4)
})
