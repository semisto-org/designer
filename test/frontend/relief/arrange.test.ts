import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Position } from 'geojson'
import { between, carried, enclosed, groundMeasure, isLoop, linesOf, namesThatFit } from '../../../app/frontend/relief/arrange.ts'

const toGrid = (p: Position) => ({ x: p[0], y: p[1] })
const toLngLat = (p: { x: number; y: number }): [number, number] => [p.x, p.y]
const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]

test('elements carried together all travel the same way, holes included', () => {
  const by = { x: 3, y: -2 }
  assert.deepEqual(carried({ type: 'Point', coordinates: [1, 1] }, by, toGrid, toLngLat).coordinates, [4, -1])
  const pond = { type: 'Polygon' as const, coordinates: [[[0, 0], [9, 0], [9, 9], [0, 0]], [[2, 1], [3, 1], [3, 2], [2, 1]]] }
  assert.deepEqual(carried(pond, by, toGrid, toLngLat).coordinates, [[[3, -2], [12, -2], [12, 7], [3, -2]], [[5, -1], [6, -1], [6, 0], [5, -1]]])
  assert.equal(carried(pond, { x: 0, y: 0 }, toGrid, toLngLat), pond)
})

test('several surfaces give all their rings', () => {
  const ring = [[0, 0], [1, 0], [1, 1], [0, 0]]
  assert.equal(linesOf({ type: 'MultiPolygon', coordinates: [[ring], [ring, ring]] }, toGrid).length, 3)
})

test('a click is no loop, a round is', () => {
  assert.equal(isLoop([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }]), false)
  assert.equal(isLoop(square), true)
})

test('the loop takes what lies entirely inside', () => {
  assert.equal(enclosed([{ x: 2, y: 2 }, { x: 8, y: 8 }], square), true)
  assert.equal(enclosed([{ x: 2, y: 2 }, { x: 18, y: 8 }], square), false)
  // A point behind the eye is not inside.
  assert.equal(enclosed([{ x: 2, y: 2 }, null], square), false)
  assert.equal(enclosed([], square), false)
})

test('a slope is longer along the ground than on the plan', () => {
  const measure = groundMeasure([{ x: 0, y: 0 }, { x: 40, y: 0 }], 1, (p) => 100 - p.x * 0.75)
  assert.ok(measure)
  assert.ok(Math.abs(measure.alongM - 50) < 1e-6)
  assert.ok(Math.abs(measure.riseM + 30) < 1e-6)
  assert.equal(groundMeasure([{ x: 0, y: 0 }], 1, () => 0), null)
})

test('names never cover one another, the weightiest stays', () => {
  const spots = [
    { id: 1, text: 'Pommier', x: 100, y: 100, weight: 1 },
    { id: 2, text: 'La grande mare', x: 110, y: 108, weight: 5 },
    { id: 3, text: 'Noyer', x: 100, y: 160, weight: 1 },
  ]
  assert.deepEqual(namesThatFit(spots).map((s) => s.id), [2, 3])
  assert.equal(namesThatFit(spots, 1).length, 1)
})

test('a group is taken from the ground between its elements, not from outside it', () => {
  const corners = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 4, y: 6 }]
  assert.equal(between({ x: 5, y: 3 }, corners), true)
  assert.equal(between({ x: 12, y: 3 }, corners), false)
  assert.equal(between({ x: 0, y: 0 }, []), false)
})
