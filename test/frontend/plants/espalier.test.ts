import { test } from 'node:test'
import assert from 'node:assert/strict'
import { espalierBand, nearestBearing, supportBearing } from '../../../app/frontend/map/plants/espalier.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

const M_LNG = 1 / (111_320 * Math.cos((50.34 * Math.PI) / 180))
const M_LAT = 1 / 111_320
const at = (east: number, north: number): [number, number] => [4.905 + east * M_LNG, 50.34 + north * M_LAT]
const near = (a: number | null, b: number) => assert.ok(a != null && Math.abs(a - b) <= 1, `${a} is not about ${b}`)

const line = (...coordinates: [number, number][]) => ({ type: 'LineString' as const, coordinates })
const feature = (id: number, kind: string, geometry: MapFeature['geometry']) =>
  ({ type: 'Feature', geometry, properties: { id, kind, status: 'active' } }) as unknown as MapFeature

test('an espalier follows the side of the wall or fence nearest it, out to 5 m', () => {
  near(nearestBearing(at(0, 0), [line(at(-5, 1), at(5, 1))]), 90)
  near(nearestBearing(at(0, 0), [line(at(-5, 3), at(5, 3)), line(at(1, -5), at(1, 5))]), 0)
  assert.equal(nearestBearing(at(0, 0), [line(at(-5, 9), at(5, 9))]), null)
})

test('only what can carry wires counts as a support', () => {
  const pear = feature(1, 'plant', { type: 'Point', coordinates: at(0, 0) })
  const path = feature(2, 'path', line(at(0.5, -5), at(0.5, 5)))
  const fence = feature(3, 'fence', line(at(-5, 2), at(5, 2)))
  near(supportBearing(pear, [pear, path, fence]), 90)
  assert.equal(supportBearing(pear, [pear, path]), null)
})

test('the band is as long as the tree is wide, along its wires', () => {
  const ring = JSON.stringify(espalierBand(at(0, 0), 4, 90)).match(/-?\d+\.\d+/g)!.map(Number)
  const east = ring.filter((_, i) => i % 2 === 0).map((lng) => (lng - 4.905) / M_LNG)
  const north = ring.filter((_, i) => i % 2 === 1).map((lat) => (lat - 50.34) / M_LAT)
  assert.ok(Math.abs(Math.max(...east) - Math.min(...east) - 4) < 0.1)
  assert.ok(Math.max(...north) - Math.min(...north) < 1)
})
