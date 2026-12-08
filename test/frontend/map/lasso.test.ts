import { test } from 'node:test'
import assert from 'node:assert/strict'
import { farEnough, lassoBox, lassoPolygon } from '../../../app/frontend/map/selection/lasso.ts'

const unproject = (p: { x: number; y: number }) => [p.x / 1000, -p.y / 1000]

test('a loop drawn on screen becomes a closed polygon on the ground', () => {
  const loop = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }]
  const shape = lassoPolygon(loop, unproject)
  assert.ok(shape)
  assert.equal(shape.coordinates[0].length, 5)
  assert.deepEqual(shape.coordinates[0][0], shape.coordinates[0][4])
  assert.deepEqual(lassoBox(loop), [{ x: 0, y: 0 }, { x: 100, y: 80 }])
})

test('a stroke that encloses nothing selects nothing', () => {
  assert.equal(lassoPolygon([{ x: 0, y: 0 }, { x: 50, y: 0 }], unproject), null)
  assert.equal(lassoPolygon([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 0, y: 0.5 }], unproject), null)
})

test('points closer than a few pixels are not kept', () => {
  assert.equal(farEnough([], { x: 0, y: 0 }), true)
  assert.equal(farEnough([{ x: 0, y: 0 }], { x: 2, y: 2 }), false)
  assert.equal(farEnough([{ x: 0, y: 0 }], { x: 4, y: 0 }), true)
})
