import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bench, feature, Glass, lngLat } from '../support/glass.ts'

const ring = (x: number, y: number, half: number) => [[x - half, y - half], [x + half, y - half], [x + half, y + half], [x - half, y + half], [x - half, y - half]].map(([a, b]) => lngLat({ x: a, y: b }))
const pond = feature(1, { type: 'Polygon', coordinates: [ring(40, 50, 6)] }, 'pond', 'water')
const pipe = feature(3, { type: 'LineString', coordinates: [lngLat({ x: 40, y: 56 }), lngLat({ x: 40, y: 80 })] }, 'pipe', 'water', { from_id: 1 })

test('what follows the pond says so: the answer given for the pond holds for it too', () => {
  const glass = new Glass([pond, bench(2, { x: 41, y: 50 }), pipe])
  glass.hand.take([1])
  glass.hand.key(Object.assign(new Event('keydown'), { key: 'ArrowRight', shiftKey: true }) as KeyboardEvent)
  // Set down.
  glass.hand.letGo()
  const led = Object.fromEntries(glass.did[0].changes.map((change) => [change.id, change.with]))
  assert.deepEqual(led, { 1: undefined, 2: 1, 3: 1 })
  glass.dispose()
})
