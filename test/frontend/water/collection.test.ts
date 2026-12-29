import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groundMeasure } from '../../../app/frontend/map/water/capacity.ts'
import { collectingArea, collectors, downspoutZones, runoffShare, tankCapacity, tankPosition } from '../../../app/frontend/map/water/collection.ts'

// A 20 m × ~11 m roof near Namur (1e-4° of latitude is about 11 m).
const roof = {
  geometry: { type: 'Polygon' as const, coordinates: [[[4.8, 50.4], [4.80028, 50.4], [4.80028, 50.4001], [4.8, 50.4001], [4.8, 50.4]]] },
  properties: { id: 1, kind: 'building', layer: 'existing', status: 'active' },
}
const downspout = (id: number, lng: number) => ({ geometry: { type: 'Point' as const, coordinates: [lng, 50.4] }, properties: { id, kind: 'downspout', layer: 'water' } })

test('the runoff share follows the roof or the surface, and the element can set its own', () => {
  assert.equal(runoffShare('building', {}), 0.9)
  assert.equal(runoffShare('shed', { roof: 'green' }), 0.4)
  assert.equal(runoffShare('terrace', { surface: 'gravel' }), 0.5)
  assert.equal(runoffShare('zone', {}), 0.3)
  assert.equal(runoffShare('terrace', { surface: 'paved', runoff_pct: 60 }), 0.6)
})

test('a path collects on its length × width', () => {
  const path = { geometry: { type: 'LineString' as const, coordinates: [[4.8, 50.4], [4.8, 50.4001]] }, properties: { kind: 'path', width_m: 2 } }
  const area = collectingArea(path)!
  assert.ok(Math.abs(area - 22.2) < 0.5, `area ${area}`)
})

test('two downspouts at both ends of a roof share it half and half', () => {
  const zones = downspoutZones([roof, downspout(2, 4.8), downspout(3, 4.80028)])
  const total = collectingArea(roof)!
  assert.equal(zones.size, 2)
  for (const zone of zones.values()) {
    assert.equal(zone.roofId, 1)
    assert.ok(Math.abs(zone.area - total / 2) < total * 0.02, `zone ${zone.area} of ${total}`)
  }
})

test('a downspout far from any roof drains nothing', () => {
  assert.equal(downspoutZones([roof, downspout(2, 4.81)]).size, 0)
})

test('a roof with downspouts sends its rain through them, a linked terrace collects on the ground', () => {
  const terrace = { geometry: roof.geometry, properties: { id: 5, kind: 'terrace', layer: 'structures', surface: 'paved' } }
  const tank = { geometry: { type: 'Point' as const, coordinates: [4.8003, 50.4] }, properties: { id: 6, kind: 'water_tank', layer: 'water' } }
  const pipe = (id: number, from: number) => ({ geometry: { type: 'LineString' as const, coordinates: [[4.8, 50.4], [4.8003, 50.4]] }, properties: { id, kind: 'overflow_pipe', layer: 'water', from_id: from, to_id: 6 } })
  const found = collectors([roof, downspout(2, 4.8), terrace, tank, pipe(7, 1), pipe(8, 5), pipe(9, 6)])
  assert.deepEqual([...found.keys()].sort(), [2, 5])
  assert.equal(found.get(2)!.ground, false)
  assert.equal(found.get(5)!.ground, true)
  assert.equal(found.get(5)!.share, 0.9)
})

test('a cistern drawn as an outline holds its area × water depth, a point tank its capacity', () => {
  const cistern = { geometry: roof.geometry, properties: { id: 9, kind: 'storage_pit', capacity_l: 20000, depth_m: 2 } }
  const { area } = groundMeasure(roof.geometry)
  assert.ok(Math.abs(tankCapacity(cistern) - area! * 2) < 1e-9)
  assert.ok(tankPosition(cistern))
  assert.equal(tankCapacity({ geometry: { type: 'Point', coordinates: [4.8, 50.4] }, properties: { kind: 'water_tank', capacity_l: 1000 } }), 1)
  assert.equal(tankCapacity({ geometry: { type: 'Point', coordinates: [4.8, 50.4] }, properties: { kind: 'storage_pit' } }), 20)
})
