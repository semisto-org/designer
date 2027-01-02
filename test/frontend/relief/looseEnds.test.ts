import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bench, feature, Glass, lngLat } from '../support/glass.ts'

const tank = feature(5, { type: 'Point', coordinates: lngLat({ x: 60, y: 50 }) }, 'water_tank', 'water')
const roof = bench(4, { x: 40, y: 50 })
const gutter = (id: number, ends: Record<string, unknown> = { from_id: 4, to_id: 5 }) => feature(id, { type: 'LineString', coordinates: [lngLat({ x: 40, y: 50 }), lngLat({ x: 60, y: 50 })] }, 'gutter', 'water', ends)

test('a tank taken away: the gutter that led to it is named', () => {
  const glass = new Glass([roof, tank, gutter(9)])
  glass.hand.take([5])
  glass.hand.remove()
  assert.deepEqual(glass.did[0].ids, [5])
  assert.match(glass.said[0], /Annuler.*« Banc 9 » n'arrive plus nulle part/)
  glass.hand.take([4])
  glass.hand.remove()
  assert.match(glass.said[1], /« Banc 9 » ne part plus de rien/)
  glass.dispose()
})

test('several lines left behind are counted, one that leaves with its tank is not', () => {
  const glass = new Glass([roof, tank, gutter(9), gutter(10)])
  glass.hand.take([5])
  glass.hand.remove()
  assert.match(glass.said[0], /2 tracés d'eau/)
  glass.hand.take([5, 9, 10])
  glass.hand.remove()
  assert.doesNotMatch(glass.said[1], /nulle part|bouts/)
  glass.dispose()
})

test('held, a gutter that arrives nowhere says so; one that arrives says nothing', () => {
  const glass = new Glass([roof, gutter(9), gutter(10, { from_id: 4 })])
  glass.hand.take([9])
  assert.match(glass.hand.get().warnings.map((one) => one.text).join(), /n'arrive plus nulle part/)
  glass.hand.take([10])
  assert.deepEqual(glass.hand.get().warnings, [])
  glass.dispose()
})
