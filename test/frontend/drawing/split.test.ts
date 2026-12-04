import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitLine } from '../../../app/frontend/map/drawing/split.ts'

const swale = { type: 'LineString' as const, coordinates: [[4.8, 50.4], [4.801, 50.4], [4.802, 50.4]] }

test('a line is cut in two at the point nearest the click', () => {
  const parts = splitLine(swale, [4.8015, 50.40001])!
  assert.ok(parts)
  const [a, b] = parts
  assert.deepEqual(a.coordinates[0], [4.8, 50.4])
  assert.deepEqual(b.coordinates[b.coordinates.length - 1], [4.802, 50.4])
  assert.deepEqual(a.coordinates[a.coordinates.length - 1], b.coordinates[0])
  assert.equal(a.coordinates.length, 3)
  assert.equal(b.coordinates.length, 2)
  assert.ok(Math.abs(a.coordinates[2][0] - 4.8015) < 1e-6)
})

test('a cut at an end, which would leave a stub, is refused', () => {
  assert.equal(splitLine(swale, [4.8, 50.4]), null)
  assert.equal(splitLine(swale, [4.79, 50.4]), null)
})
