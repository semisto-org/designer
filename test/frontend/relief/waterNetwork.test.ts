import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Position } from 'geojson'
import { WaterNetwork } from '../../../app/frontend/relief/waterNetwork.ts'

// 100 m² roof → IBC (1 m³) → greenhouse tank (2 m³) → pond.
const roof = { geometry: { type: 'Polygon' as const, coordinates: [[[4.8, 50.4], [4.80014, 50.4], [4.80014, 50.40009], [4.8, 50.40009], [4.8, 50.4]]] }, properties: { id: 1, kind: 'building', layer: 'existing' } }
const point = (id: number, kind: string, extra: Record<string, unknown> = {}) => ({ geometry: { type: 'Point' as const, coordinates: [4.801, 50.4 + id * 1e-5] }, properties: { id, kind, layer: 'water', ...extra } })
const pipe = (id: number, from: number | null, to: number | null, end: Position = [4.802, 50.401]) => ({
  geometry: { type: 'LineString' as const, coordinates: [[4.8, 50.4], end] }, properties: { id, kind: 'overflow_pipe', layer: 'water', from_id: from, to_id: to },
})

function io(dug: Record<number, { water: number; capacity: number }> = {}) {
  const poured: Array<{ at: Position; volume: number }> = []
  return {
    poured,
    inject(at: Position, volume: number) { poured.push({ at, volume }) },
    dug(id: number | string) {
      const work = dug[id as number]
      return work ? { ...work, take(volume: number) { work.water -= volume } } : null
    },
    infiltration: 0,
  }
}

test('a full tank passes its overflow to the next tank, then to the pond at the end of the pipe', () => {
  const pondEnd: Position = [4.803, 50.402]
  const network = new WaterNetwork([
    roof, point(10, 'water_tank', { capacity_l: 1000 }), point(11, 'storage_pit', { capacity_l: 2000 }),
    pipe(20, 1, 10), pipe(21, 10, 11), pipe(22, 11, 30, pondEnd),
  ])
  const area = network.collectors.get(1)!.area
  assert.ok(area > 90 && area < 110, `roof ${area}`)
  const sink = io()
  // 40 mm on the roof: about 3.6 m³ collected.
  network.step(0.04, 60, sink)
  assert.equal(network.stores.get(10)!.volume, 1)
  assert.equal(network.stores.get(11)!.volume, 2)
  const spilled = sink.poured.reduce((sum, p) => sum + p.volume, 0)
  assert.ok(Math.abs(spilled - (0.04 * area * 0.9 - 3)) < 1e-6, `spilled ${spilled}`)
  assert.deepEqual(sink.poured[0].at, pondEnd)
})

test('a full tank with no pipe out spills at its foot', () => {
  const network = new WaterNetwork([roof, point(10, 'water_tank', { capacity_l: 100 }), pipe(20, 1, 10)])
  const sink = io()
  network.step(0.01, 60, sink)
  assert.deepEqual(sink.poured[0].at, [4.801, 50.4001])
})

test('a pond over its spillway sends the extra down its pipe', () => {
  const pond = { water: 12, capacity: 10 }
  const network = new WaterNetwork([pipe(20, 5, 6)])
  const sink = io({ 5: pond })
  network.step(0, 1, sink)
  assert.equal(pond.water, 10)
  assert.equal(sink.poured[0].volume, 2)
})

test('a soakaway drains into the soil', () => {
  const network = new WaterNetwork([roof, point(10, 'soakaway', { diameter_m: 1, depth_m: 1 }), pipe(20, 1, 10)])
  network.step(0.001, 1, { ...io(), infiltration: 0 })
  const before = network.stores.get(10)!.volume
  assert.ok(before > 0)
  network.step(0, 3600, { ...io(), infiltration: 1e-5 })
  assert.ok(network.stores.get(10)!.volume < before)
  network.reset()
  assert.equal(network.stores.get(10)!.volume, 0)
})

test('what a roof gathers is taken from the rain on the relief, once', () => {
  const network = new WaterNetwork([roof, point(10, 'water_tank', { capacity_l: 1000 }), pipe(20, 1, 10)])
  const { area, share } = network.collectors.get(1)!
  const shares = network.rainShares(50, 4, () => [3, 4, 5, 6])!
  const taken = shares.reduce((sum, value) => sum + (1 - value) * 4, 0)
  assert.ok(taken <= area * share + 1e-3, `${taken} m² of ${area * share}`)
  const wide = network.rainShares(50, 4, () => Array.from({ length: 40 }, (_, k) => k))!
  assert.ok(Math.abs(wide.reduce((sum, value) => sum + (1 - value) * 4, 0) - area * share) < 1e-3)
  network.step(0.005, 60, io())
  assert.ok(Math.abs(network.collected - 0.005 * area * share) < 1e-9)
  assert.ok(Math.abs(network.collected - network.held) < 1e-9)
  // A roof that leads nowhere sheds its rain on the ground around it.
  assert.equal(new WaterNetwork([roof]).rainShares(50, 4, () => [3]), null)
})

test('a pipe says which work it pours into', () => {
  const network = new WaterNetwork([roof, pipe(20, 1, 30)])
  const to: unknown[] = []
  network.step(0.01, 60, { ...io(), inject(_at: Position, _volume: number, id?: unknown) { to.push(id) } })
  assert.deepEqual(to, [30])
  assert.equal(network.drains(1), true)
  assert.equal(network.drains(30), false)
})
