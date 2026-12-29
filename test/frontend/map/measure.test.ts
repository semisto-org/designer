import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Position } from 'geojson'
import { measure } from '../../../app/frontend/map/editor/measure.ts'

const distances = JSON.parse(readFileSync(new URL('../../fixtures/files/field_day_distances.json', import.meta.url), 'utf8')) as Array<{ from: Position; to: Position; m: number }>

test("a line is as long on its sheet as for PostGIS and for the stakes", () => {
  for (const { from, to, m } of distances) {
    assert.ok(Math.abs(measure({ type: 'LineString', coordinates: [from, to] }).length! - m) < 0.005, `${m}`)
    assert.ok(Math.abs(measure({ type: 'MultiLineString', coordinates: [[from, to], [to, from]] }).length! - 2 * m) < 0.01)
  }
})

test('an outline has a perimeter and a surface, a point has neither', () => {
  const ring: Position[] = [[4.905, 50.34], [4.906, 50.34], [4.906, 50.341], [4.905, 50.341], [4.905, 50.34]]
  const { area, length } = measure({ type: 'Polygon', coordinates: [ring] })
  assert.ok(Math.abs(length! - 2 * (71.18 + 111.25)) < 0.1, String(length))
  assert.ok(Math.abs(area! - 71.18 * 111.25) < 40, String(area))
  assert.deepEqual(measure({ type: 'Point', coordinates: [4.9, 50.3] }), { area: null, length: null })
})
