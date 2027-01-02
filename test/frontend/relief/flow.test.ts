// Where water goes, on grounds whose answer is known beforehand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { flowOf, gathered, MinHeap } from '../../../app/frontend/relief/flow.ts'
import { analyzeDrainage } from '../../../app/frontend/relief/hydro.ts'
import { heightAboveDrain, spreadAccumulation } from '../../../app/frontend/relief/station.ts'
import { DrainField } from '../../../app/frontend/relief/stroke/drain.ts'

const SIDE = 101
const ground = (f: (c: number, r: number) => number) => Float32Array.from({ length: SIDE * SIDE }, (_, i) => f(i % SIDE, Math.floor(i / SIDE)))
const at = (c: number, r: number) => r * SIDE + c
/** The middle of the ground, where the frame changes nothing. */
const middle = Array.from({ length: 41 }, (_, k) => k + 30)

/** Every receiver comes before its donors, and every cell is there once. */
function checkOrder(receiver: ArrayLike<number>, order: ArrayLike<number>) {
  const place = new Int32Array(receiver.length).fill(-1)
  for (let k = 0; k < order.length; k++) place[order[k]] = k
  for (let i = 0; i < receiver.length; i++) {
    assert.ok(place[i] >= 0, `cell ${i} is placed`)
    if (receiver[i] >= 0) assert.ok(place[receiver[i]] < place[i], `cell ${i} comes after the one it drains to`)
  }
}

test('MinHeap pops in key order', () => {
  const heap = new MinHeap(10)
  ;[5, 1, 4, 2, 3].forEach((key, i) => heap.push(i, key))
  const keys: number[] = []
  while (heap.size) keys.push([5, 1, 4, 2, 3][heap.pop()])
  assert.deepEqual(keys, [1, 2, 3, 4, 5])
})

test('the water of the shared ground goes where the server sends it', () => {
  // The same file is read by test/services/relief/flow_grid_test.rb.
  const shared = JSON.parse(readFileSync(new URL('../../fixtures/files/flow_ground.json', import.meta.url), 'utf8')) as { cols: number; rows: number; heights: number[]; receivers: number[]; accumulation: number[] }
  const heights = Float32Array.from(shared.heights, (cm) => 100 + cm / 100)
  const flow = flowOf(heights, shared.cols, shared.rows)
  assert.deepEqual([...flow.receiver], shared.receivers)
  assert.deepEqual([...gathered(flow)], shared.accumulation)
  assert.deepEqual([...analyzeDrainage(heights, shared.cols, shared.rows, 2).accumulation], shared.accumulation.map((cells) => cells * 4))
})

test('at 2 300 m too, over cliffs, long flats, pits and equal rims', () => {
  // Heights in single precision, a tenth of a millimetre off: a corner and a
  // side whose slopes nearly tie (99 cm across, 70 cm straight) used to swap.
  const shared = JSON.parse(readFileSync(new URL('../../fixtures/files/flow_ground_high.json', import.meta.url), 'utf8')) as { cols: number; rows: number; z_min: number; heights: number[]; receivers: number[]; accumulation: number[] }
  const heights = Float32Array.from(shared.heights, (cm) => shared.z_min + cm * 0.01)
  const flow = flowOf(heights, shared.cols, shared.rows)
  const elsewhere = [...flow.receiver].filter((to, i) => to !== shared.receivers[i]).length
  assert.equal(elsewhere, 0, `${elsewhere} cells drain elsewhere than on the server`)
  assert.deepEqual([...gathered(flow)], shared.accumulation)
  checkOrder(flow.receiver, flow.order)
})

test('on a plain slope every cell gathers the strip above it, whatever way the slope looks', () => {
  for (const degrees of [0, 5, 15, 22]) {
    const [east, south] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)]
    const { receiver, accumulation } = analyzeDrainage(ground((c, r) => 200 - 0.1 * (c * east + r * south)), SIDE, SIDE, 1)
    // Nearer to the south than to the south-east: straight down, 61 cells of 1 m² by the 61st row.
    for (const c of middle) {
      assert.equal(receiver[at(c, 60)], at(c, 61), `${degrees} degrees from the south`)
      assert.equal(accumulation[at(c, 60)], 61)
    }
  }
  const across = analyzeDrainage(ground((c, r) => 200 - 0.1 * (c + r)), SIDE, SIDE, 1)
  assert.equal(across.receiver[at(50, 60)], at(51, 61))
})

test('a V valley leads its sides straight to its bed, and the bed gathers all that lies above', () => {
  const { receiver, accumulation } = analyzeDrainage(ground((c, r) => 100 + Math.abs(c - 50) * 0.1 - r * 0.02), SIDE, SIDE, 1)
  assert.equal(receiver[at(30, 40)], at(31, 40))
  assert.equal(accumulation[at(30, 40)], 31, 'the 31 cells from the rim')
  for (const r of [10, 50, 90]) assert.equal(accumulation[at(50, r)], SIDE * (r + 1), `the bed at row ${r}`)
})

test('a bowl sends its rain to the bottom, then over the lowest rim', () => {
  // Sides at 5 % up to a rim at 1.5 m, notched at 1.2 m to the south.
  const bowl = ground((c, r) => {
    const side = Math.min(1.5, Math.hypot(c - 50, r - 50) * 0.05)
    return r > 50 && Math.abs(c - 50) < 2 ? Math.min(1.2 - (r - 50) * 1e-3, side) : side
  })
  const { receiver, accumulation, depression } = analyzeDrainage(bowl, SIDE, SIDE, 1)
  assert.ok(Math.abs(depression[at(50, 50)] - 1.176) < 0.01, `as deep as its notch, got ${depression[at(50, 50)]}`)
  // Nine tenths of the 30 m disc reach the bottom: the way out keeps the rest.
  assert.ok(accumulation[at(50, 50)] > 0.9 * Math.PI * 30 * 30 * 0.9, `${accumulation[at(50, 50)]} m²`)
  // From the bottom the water goes out by the notch, with all of the disc behind it.
  let i = at(50, 50)
  while (Math.floor(i / SIDE) < 82) i = receiver[i]
  assert.ok(Math.abs((i % SIDE) - 50) < 3, 'through the notch')
  assert.ok(accumulation[i] >= accumulation[at(50, 50)])
})

test('nothing is lost: what leaves the relief is what fell on it', () => {
  const rough = ground((c, r) => 100 - r * 0.05 + Math.sin(c / 3) * 0.4 + Math.cos(r / 5) * 0.4 + ((c * 7 + r * 13) % 5) * 0.02)
  const { receiver, accumulation, order } = analyzeDrainage(rough, SIDE, SIDE, 2)
  checkOrder(receiver, order)
  let out = 0
  for (let i = 0; i < receiver.length; i++) if (receiver[i] < 0) out += accumulation[i]
  assert.equal(out, SIDE * SIDE * 4)
})

test('no loop, even where heights differ by less than the flood can tell', () => {
  let seed = 3
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  for (let run = 0; run < 4000; run++) {
    const cols = 4 + Math.floor(random() * 9)
    const rows = 4 + Math.floor(random() * 9)
    const unit = [0.01, 1e-5, 5e-6, 3e-5][run % 4]
    const flow = flowOf(Float64Array.from({ length: cols * rows }, () => (Math.floor(random() * 4) + (random() < 0.7 ? random() : 0)) * unit), cols, rows)
    checkOrder(flow.receiver, flow.order)
    for (let k = 1; k < flow.rising.length; k++) assert.ok(flow.filled[flow.rising[k]] >= flow.filled[flow.rising[k - 1]])
  }
})

test('the readers of the order stay right: height above the drain, and water shared between neighbours', () => {
  const valley = ground((c, r) => 100 + Math.abs(c - 50) * 0.1 - r * 0.02)
  const drainage = analyzeDrainage(valley, SIDE, SIDE, 1)
  // A cell 20 m from a bed that already drains: 2 m above it.
  const above = heightAboveDrain(valley, drainage, 500)
  assert.ok(Math.abs(above[at(30, 60)] - 2) < 0.01, `${above[at(30, 60)]} m`)
  assert.equal(above[at(50, 60)], 0)
  // Shared flow on a plain slope: the strip above, no more and no less.
  const plain = ground((_c, r) => 200 - r * 0.1)
  assert.ok(Math.abs(spreadAccumulation(analyzeDrainage(plain, SIDE, SIDE, 1), SIDE, SIDE, 1)[at(50, 60)] - 61) < 0.5)
})

test('the land draining to a stroke is the land its cells gather', () => {
  const heights = ground((c, r) => 100 + Math.abs(c - 50) * 0.1 - r * 0.02)
  const work = DrainField.build(heights, SIDE, SIDE, 1)
  let step = work.next()
  while (!step.done) step = work.next()
  const field = step.value
  assert.equal(field.upstream(field.under([{ x: 50, y: 60 }], false)).areaM2, analyzeDrainage(heights, SIDE, SIDE, 1).accumulation[at(50, 60)])
  assert.deepEqual(field.busiest(({ y }) => y <= 60), { x: 50, y: 60 })
})
