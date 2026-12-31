import assert from 'node:assert/strict'
import { test } from 'node:test'
import { litresOf, pulledLitres, steppedLitres, tankAcross } from '../../../app/frontend/relief/tank.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

const tank = (properties: Record<string, unknown> = {}, type = 'Point') => ({ type: 'Feature', geometry: { type, coordinates: [0, 0] }, properties: { id: 1, kind: 'water_tank', ...properties } }) as unknown as MapFeature

test('only a tank set down at one place has litres to pull', () => {
  assert.equal(litresOf(tank({ capacity_l: 7500 })), 7500)
  assert.equal(litresOf(tank()), 5000, 'nobody said how much: as the 3D draws it')
  assert.equal(litresOf(tank({ capacity_l: '' })), 5000)
  assert.equal(litresOf(tank({ capacity_l: 7500 }, 'Polygon')), null, 'its outline is pulled instead')
  assert.equal(litresOf(tank({ kind: 'gas_tank' })), null)
})

test('twice as wide at the same depth holds four times as much, in round figures', () => {
  assert.equal(pulledLitres({}, 5000, 2), 20_000)
  assert.equal(pulledLitres({}, 5000, 0.5), 1300)
  assert.equal(pulledLitres({}, 5000, 1.23), 7500)
  assert.equal(pulledLitres({}, 5000, 1.23, true), 7600)
  assert.ok(Math.abs(tankAcross({ depth_m: 2 }, 20_000) / tankAcross({ depth_m: 2 }, 5000) - 2) < 1e-9)
})

test('back where one took it, a tank keeps its very litres', () => {
  assert.equal(pulledLitres({}, 5230, 1.01), 5230)
  assert.equal(pulledLitres({}, 5230, 0.995), 5230)
})

test('never empty, never without end, and cubes come whole', () => {
  assert.equal(pulledLitres({}, 5000, 0.01), 100)
  assert.equal(pulledLitres({}, 900_000, 5), 1_000_000)
  assert.equal(pulledLitres({ tank_type: 'ibc' }, 1000, 2.8), 3000)
  assert.equal(pulledLitres({ tank_type: 'ibc' }, 1000, 0.1), 1000)
})

test('with the keys, the next round figure each way', () => {
  assert.equal(steppedLitres({}, 5000, 1), 5500)
  assert.equal(steppedLitres({}, 5000, -1), 4900)
  assert.equal(steppedLitres({}, 5230, 1), 5500)
  assert.equal(steppedLitres({}, 5230, -1), 5000)
  assert.equal(steppedLitres({}, 100, -1), 100)
})
