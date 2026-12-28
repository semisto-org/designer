import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { LineString } from 'geojson'
import { computedContour } from '../../../app/frontend/map/drawing/computedContour.ts'

const line: LineString = { type: 'LineString', coordinates: [[6.58, 47.9176], [6.581, 47.9177], [6.582, 47.9176]] }
const properties = { contour_line: { level_m: 691.9, coordinates: [[6.58, 47.91761], [6.582, 47.91765]] } }

test('the computed contour shows under the element traced on it', () => {
  assert.equal(computedContour(line, properties)?.coordinates.length, 2)
})

test('not once the element was moved away, nor without a stored line', () => {
  const moved: LineString = { type: 'LineString', coordinates: line.coordinates.map(([lng, lat]) => [lng, lat + 0.0005]) }
  assert.equal(computedContour(moved, properties), null)
  assert.equal(computedContour(line, {}), null)
  assert.equal(computedContour(line, { contour_line: { coordinates: [['a', 2], [1, 2]] } }), null)
  assert.equal(computedContour({ type: 'Point', coordinates: [6.58, 47.9176] }, properties), null)
})
