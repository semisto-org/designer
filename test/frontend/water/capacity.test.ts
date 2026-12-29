// One capacity per work: the card, the 3D tool, the rain and the server
// (test/models, MapFeature::WaterCapacity) give the same number.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Position } from 'geojson'
import { groundMeasure, waterCapacity } from '../../../app/frontend/map/water/capacity.ts'

const line = (coordinates: Position[]) => ({ type: 'LineString' as const, coordinates })
const polygon = (ring: Position[]) => ({ type: 'Polygon' as const, coordinates: [ring] })
const HIGH = line([[4.9605715, 50.318727], [4.9606277, 50.3187348], [4.960684, 50.3187425], [4.9607403, 50.3187517], [4.9607966, 50.3187614], [4.9608528, 50.318768], [4.9609091, 50.3187766], [4.9609654, 50.3187826], [4.9610217, 50.3187885], [4.9610779, 50.3187953], [4.9611342, 50.3188003], [4.9611905, 50.3188042], [4.9612468, 50.3188083], [4.961303, 50.3188142], [4.9613593, 50.3188196]])
const LOW = line([[4.9618095, 50.3185743], [4.9618658, 50.3185703], [4.9619221, 50.3185686], [4.9619783, 50.3185732], [4.9620346, 50.3185776], [4.9620909, 50.3185846], [4.9621472, 50.3185927], [4.9622034, 50.3185989], [4.9622597, 50.3186057], [4.962316, 50.318613]])
const POND = polygon([[4.9615281, 50.3186731], [4.9615844, 50.3187045], [4.9616548, 50.318709], [4.9617251, 50.3186865], [4.9617392, 50.3186461], [4.9616829, 50.3186147], [4.9615985, 50.3186102], [4.9615422, 50.3186326], [4.9615281, 50.3186731]])

test('the works of the bench garden hold what PostGIS measures on the server', () => {
  const near = (value: number | null, server: number) => assert.ok(value != null && Math.abs(value - server) < server * 2e-4, `${value} for ${server}`)
  near(waterCapacity('swale', { width_m: 1.2, depth_m: 0.4 }, HIGH), 13.706)
  near(waterCapacity('swale', { width_m: 1.2, depth_m: 0.4 }, LOW), 8.772)
  near(waterCapacity('pond', { depth_m: 1.2 }, POND), 74.196)
  near(waterCapacity('water_tank', { capacity_l: 5000 }, { type: 'Point', coordinates: [4.96, 50.31] }), 5)
})

test('each kind has the server’s formula', () => {
  const { area } = groundMeasure(POND)
  const { length } = groundMeasure(HIGH)
  const point = { type: 'Point' as const, coordinates: [4.96, 50.31] }
  const cases: Array<[string, Record<string, unknown>, Parameters<typeof waterCapacity>[2], number | null]> = [
    ['basin', { depth_m: 1 }, POND, area! * 0.8],
    ['wetland', { depth_m: 1 }, POND, area! * 0.5],
    ['dry_pond', { depth_m: 1 }, POND, area! * 0.5],
    ['rain_garden', { depth_m: 0.2 }, POND, area! * 0.2],
    ['storage_pit', { depth_m: 2 }, POND, area! * 2],
    ['soakaway', { depth_m: 1, diameter_m: 2 }, point, Math.PI * 0.35],
    ['half_moon', { depth_m: 0.2, diameter_m: 3 }, point, (Math.PI * 2.25) / 2 * 0.1],
    ['half_moon', { depth_m: 0.2, diameter_m: 3, spacing_m: 5 }, HIGH, (Math.floor(length! / 5) + 1) * (Math.PI * 2.25) / 2 * 0.1],
    ['keyline', { depth_m: 0.3, width_m: 1, use: 'swale' }, HIGH, length! * 0.15],
    ['keyline', { depth_m: 0.3, width_m: 1, use: 'trees' }, HIGH, null],
    ['pond', {}, POND, null],
    ['check_dam', { depth_m: 1 }, HIGH, null],
  ]
  for (const [kind, props, geometry, wanted] of cases) {
    const value = waterCapacity(kind, props, geometry)
    if (wanted == null) assert.equal(value, null, kind)
    else assert.ok(value != null && Math.abs(value - wanted) < 1e-9, `${kind}: ${value} for ${wanted}`)
  }
})
