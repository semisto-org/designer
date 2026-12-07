import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fingerTap, onShape, turn, turnShape, TAP_MS, TAP_SLOP } from '../../../app/frontend/map/editor/touchGestures.ts'

const still = (id: number, x = 100, y = 100) => ({ id, from: { x, y }, at: { x, y } })

test('a quick tap with two fingers undoes, with three redoes', () => {
  assert.equal(fingerTap({ maxFingers: 2, startedAt: 0, endedAt: 120, fingers: [still(1), still(2, 160)] }), 'undo')
  assert.equal(fingerTap({ maxFingers: 3, startedAt: 0, endedAt: 120, fingers: [still(1), still(2), still(3)] }), 'redo')
})

test('one finger, a long press or a pinch is not a tap', () => {
  assert.equal(fingerTap({ maxFingers: 1, startedAt: 0, endedAt: 100, fingers: [still(1)] }), null)
  assert.equal(fingerTap({ maxFingers: 2, startedAt: 0, endedAt: TAP_MS + 1, fingers: [still(1), still(2)] }), null)
  const pinched = { id: 2, from: { x: 200, y: 100 }, at: { x: 200 + TAP_SLOP + 5, y: 100 } }
  assert.equal(fingerTap({ maxFingers: 2, startedAt: 0, endedAt: 100, fingers: [still(1), pinched] }), null)
})

test('two fingers turn by the change of the line between them, the short way round', () => {
  const quarter = turn({ from: [{ x: 0, y: 0 }, { x: 10, y: 0 }], to: [{ x: 5, y: -5 }, { x: 5, y: 5 }] })
  assert.ok(Math.abs(quarter.angle - Math.PI / 2) < 1e-9)
  assert.deepEqual(quarter.pivot, { x: 5, y: 0 })
  const across = turn({ from: [{ x: 0, y: 0 }, { x: -10, y: 1 }], to: [{ x: 0, y: 0 }, { x: -10, y: -1 }] })
  assert.ok(Math.abs(across.angle) < 0.3, `turned ${across.angle}`)
})

// A flat screen: one unit of position is one pixel.
const project = (p: number[]) => ({ x: p[0], y: p[1] })
const unproject = (p: { x: number; y: number }) => [p.x, p.y]

test('a shape under two fingers turns around their middle and follows it', () => {
  const square = { type: 'Polygon' as const, coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]] }
  // Fingers on two corners, turned a quarter around the centre.
  const turned = turnShape(square, { from: [{ x: 0, y: 0 }, { x: 10, y: 10 }], to: [{ x: 10, y: 0 }, { x: 0, y: 10 }] }, project, unproject)
  const round = (ring: number[][]) => ring.map((p) => p.map((c) => Math.round(c * 1e6) / 1e6 + 0))
  assert.deepEqual(round(turned.coordinates[0]), [[10, 0], [10, 10], [0, 10], [0, 0], [10, 0]])
  // Carried without turning: every point moves with the fingers.
  const carried = turnShape(square, { from: [{ x: 0, y: 0 }, { x: 10, y: 0 }], to: [{ x: 5, y: 5 }, { x: 15, y: 5 }] }, project, unproject)
  assert.deepEqual(round(carried.coordinates[0]), [[5, 5], [15, 5], [15, 15], [5, 15], [5, 5]])
})

test('a finger is on a polygon inside it, on a line beside it', () => {
  const square = { type: 'Polygon' as const, coordinates: [[[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]] }
  assert.equal(onShape(square, { x: 50, y: 50 }, project), true)
  assert.equal(onShape(square, { x: 300, y: 50 }, project), false)
  const line = { type: 'LineString' as const, coordinates: [[0, 0], [100, 0]] }
  assert.equal(onShape(line, { x: 50, y: 10 }, project), true)
  assert.equal(onShape(line, { x: 50, y: 80 }, project), false)
})

test('every kind of geometry turns, points included', () => {
  const quarter = { from: [{ x: 0, y: 0 }, { x: 10, y: 0 }], to: [{ x: 0, y: 0 }, { x: 0, y: 10 }] } as const
  const point = turnShape({ type: 'Point', coordinates: [10, 0] }, { from: [...quarter.from], to: [...quarter.to] }, project, unproject)
  assert.deepEqual(point.coordinates.map((c: number) => Math.round(c * 1e6) / 1e6 + 0), [0, 10])
  const multi = turnShape({ type: 'MultiPolygon', coordinates: [[[[0, 0], [10, 0], [0, 0]]]] }, { from: [...quarter.from], to: [...quarter.to] }, project, unproject)
  assert.equal(multi.coordinates[0][0].length, 3)
})
