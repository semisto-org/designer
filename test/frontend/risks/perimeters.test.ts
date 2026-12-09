import assert from 'node:assert/strict'
import { test } from 'node:test'
import { area } from '@turf/turf'
import { corridorBands, fallCircle, fireBands, fireBuffer, overheadLine } from '../../../app/frontend/map/risks/perimeters.ts'

const line = (properties: Record<string, unknown>) => ({
  id: 1, properties: { kind: 'electric_line', ...properties },
  geometry: { type: 'LineString' as const, coordinates: [[4.905, 50.341], [4.9064, 50.341]] },
})

test('only an overhead line with a height has a strip, 3 m each side by default', () => {
  assert.equal(overheadLine({ kind: 'electric_line', buried: true, height_m: 10 }), null)
  assert.equal(overheadLine({ kind: 'electric_line', buried: false }), null)
  assert.deepEqual(overheadLine({ kind: 'electric_line', buried: false, height_m: '10' }), { heightM: 10, clearanceM: 3 })
  const bands = corridorBands([line({ buried: false, height_m: 10, clearance_m: 6 }), line({ buried: true, height_m: 10 })])
  assert.equal(bands.features.length, 1)
  // About 100 m long, 12 m wide.
  const m2 = area(bands.features[0])
  assert.ok(m2 > 1100 && m2 < 1400, `${m2}`)
})

test('a zone at fire risk keeps a band, 20 m by default', () => {
  assert.equal(fireBuffer({ kind: 'land_cover', fire_risk: false }), null)
  assert.equal(fireBuffer({ kind: 'land_cover', fire_risk: true }), 20)
  const zone = { id: 2, properties: { kind: 'land_cover', fire_risk: true, fire_buffer_m: 10 },
    geometry: { type: 'Polygon' as const, coordinates: [[[4.9, 50.34], [4.9003, 50.34], [4.9003, 50.3402], [4.9, 50.3402], [4.9, 50.34]]] } }
  const band = fireBands([zone]).features[0]
  assert.equal(band.properties.metres, 10)
  assert.ok(area(band) > area({ type: 'Feature', geometry: zone.geometry, properties: {} }))
})

test('a fall circle has the radius of the tree', () => {
  const ring = fallCircle([4.9, 50.34], 12, 7)
  assert.equal(ring.properties.id, 7)
  const m2 = area(ring)
  assert.ok(Math.abs(m2 - Math.PI * 144) < 10, `${m2}`)
})
