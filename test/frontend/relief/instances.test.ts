import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gatherInstances } from '../../../app/frontend/relief/instances.ts'

/** An instance `size` wide at `x`, turned a quarter when `turned`. */
const matrix = (size: number, x: number, turned = false) =>
  turned ? [0, 0, -size, 0, 0, size, 0, 0, size, 0, 0, 0, x, 0, 0, 1] : [size, 0, 0, 0, 0, size, 0, 0, 0, 0, size, 0, x, 0, 0, 1]

test('only the instances drawn go to the GPU, each with its own colour', () => {
  // Plants 0 to 4: drawn, hidden (the living plants draw it), not planted yet, drawn turned a quarter, drawn.
  const matrices = Float32Array.from([matrix(1, 10), matrix(1, 11), matrix(0, 12), matrix(2, 13, true), matrix(3, 14)].flat())
  const paints = Float32Array.from([1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5])
  const matrixOut = new Float32Array(matrices.length)
  const paintOut = new Float32Array(paints.length)
  const count = gatherInstances(matrices, paints, [0, 1, 2, 3, 4], [0, 1, 0, 0, 0], matrixOut, paintOut)
  assert.equal(count, 3)
  assert.deepEqual([0, 1, 2].map((slot) => matrixOut[slot * 16 + 12]), [10, 13, 14])
  assert.deepEqual([...paintOut.slice(0, 9)], [1, 1, 1, 4, 4, 4, 5, 5, 5])
})
