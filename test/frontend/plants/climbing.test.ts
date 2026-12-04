import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chosenSupport, climbingCandidates, climbsOn } from '../../../app/frontend/map/plants/climbing.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

const M_LNG = 1 / (111_320 * Math.cos((50.34 * Math.PI) / 180))
const M_LAT = 1 / 111_320
const at = (east: number, north: number): [number, number] => [4.905 + east * M_LNG, 50.34 + north * M_LAT]

function feature(id: number, kind: string, geometry: MapFeature['geometry'], properties: Record<string, unknown> = {}): MapFeature {
  return { type: 'Feature', geometry, properties: { id, kind, layer: kind === 'plant' ? 'plants' : 'structures', status: 'active', ...properties } } as unknown as MapFeature
}

const vine = feature(1, 'plant', { type: 'Point', coordinates: at(0, 0) }, { species_id: 10 })
const features = [
  vine,
  feature(2, 'climber_support', { type: 'LineString', coordinates: [at(-2, 3), at(2, 3)] }),
  feature(3, 'plant', { type: 'Point', coordinates: at(1, 0) }, { species_id: 20 }),
  feature(4, 'plant', { type: 'Point', coordinates: at(0, 1) }, { species_id: 10 }),
  feature(5, 'wall', { type: 'LineString', coordinates: [at(-20, 20), at(20, 20)] }),
  feature(6, 'building', { type: 'Polygon', coordinates: [[at(-1, -1), at(1, -1), at(1, -3), at(-1, -3), at(-1, -1)]] }, { removed_on: '2025-01-01' }),
  feature(7, 'note', { type: 'Point', coordinates: at(0, 0) }),
]
const isClimber = (f: MapFeature) => f.properties.species_id === 10

test('what a climber can climb on: near supports, trees and walls, nearest first, never another climber', () => {
  const found = climbingCandidates(vine, features, isClimber)
  assert.deepEqual(found.map((c) => c.feature.properties.id), [3, 2])
  assert.ok(Math.abs(found[0].distanceM - 1) < 0.1)
  assert.ok(Math.abs(found[1].distanceM - 3) < 0.1)
})

test('the support it names is kept however far, and read back from a string', () => {
  const named = { ...vine, properties: { ...vine.properties, climbs_on: '5' } } as MapFeature
  assert.equal(climbsOn(named), 5)
  assert.deepEqual(climbingCandidates(named, features, isClimber).map((c) => c.feature.properties.id), [3, 2, 5])
  assert.equal(chosenSupport(named, features)?.properties.id, 5)
  const gone = { ...vine, properties: { ...vine.properties, climbs_on: 6 } } as MapFeature
  assert.equal(chosenSupport(gone, features), null, 'a building taken away carries nothing')
})
