import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bench, Glass, px, wait } from '../support/glass.ts'

const A = px(40, 50)
const FAR = px(70, 70)
const to = (at: { x: number; y: number }, dx: number, dy = 0) => ({ x: at.x + dx, y: at.y + dy })
/** Two fingers spread from where they are, by steps. */
function spread(glass: Glass, one: { x: number; y: number }, two: { x: number; y: number }) {
  for (let k = 1; k <= 8; k++) { glass.move(1, to(one, -k * 10)); glass.move(2, to(two, k * 10)) }
}
function garden(run: (glass: Glass) => Promise<void>) {
  return async () => {
    const glass = new Glass([bench(7, { x: 40, y: 50 }), bench(8, { x: 70, y: 70 })])
    glass.controls.enableDamping = false
    try { await run(glass) } finally { glass.dispose() }
  }
}

test('a finger that rests on a thing takes it, carries it, and that is one gesture', garden(async (glass) => {
  glass.down(1, A)
  await wait(430)
  assert.deepEqual(glass.lifted, [7])
  glass.move(1, to(A, 60))
  glass.up(1, to(A, 60))
  assert.deepEqual(glass.did.map((one) => one.ids), [[7]])
  assert.deepEqual(glass.followed, [])
}))

test('a second finger is the camera, even on a thing the first one rested on: nothing is taken, the view comes closer', garden(async (glass) => {
  glass.down(1, A)
  await wait(430)
  const before = glass.distance
  glass.down(2, to(A, 40))
  assert.equal(glass.lifted, null)
  assert.deepEqual(glass.hand.get().ids, [])
  assert.deepEqual(glass.followed, [1, 2])
  spread(glass, A, to(A, 40))
  assert.ok(glass.distance < before * 0.7, `${glass.distance} of ${before}`)
  glass.up(1, A); glass.up(2, A)
  assert.deepEqual(glass.did, [])
}))

test('a second finger soon after the first keeps the rest from coming', garden(async (glass) => {
  glass.down(1, A)
  await wait(60)
  glass.down(2, to(A, 40))
  await wait(430)
  assert.equal(glass.lifted, null)
  assert.deepEqual(glass.followed, [1, 2])
  glass.up(1, A); glass.up(2, A)
  assert.deepEqual(glass.did, [])
}))

test('a second finger during a carry gives the thing back and moves the camera from there, without a jump', garden(async (glass) => {
  glass.hand.take([8])
  glass.down(1, A)
  await wait(430)
  for (let k = 1; k <= 10; k++) glass.move(1, to(A, k * 20))
  assert.deepEqual(glass.lifted, [7])
  const before = glass.distance
  glass.down(2, to(A, 240))
  assert.equal(glass.lifted, null)
  // What was in hand before is in hand again.
  assert.deepEqual(glass.hand.get().ids, [8])
  glass.move(1, to(A, 200))
  assert.ok(Math.abs(glass.distance - before) < before * 0.02)
  spread(glass, to(A, 200), to(A, 240))
  assert.ok(glass.distance < before * 0.7)
  glass.up(1, A); glass.up(2, A)
  assert.deepEqual(glass.did, [])
}))

test('a thing already in hand, dragged by a finger, goes back too', garden(async (glass) => {
  glass.hand.take([7])
  glass.down(1, A)
  for (let k = 1; k <= 10; k++) glass.move(1, to(A, k * 12))
  assert.deepEqual(glass.lifted, [7])
  glass.down(2, to(A, 160))
  assert.equal(glass.lifted, null)
  assert.deepEqual(glass.hand.get().ids, [7])
  assert.deepEqual(glass.followed, [1, 2])
  glass.up(2, A); glass.up(1, A)
  assert.deepEqual(glass.did, [])
}))

test('a loop begun by a finger is given up to the two fingers, and can be drawn again after', garden(async (glass) => {
  glass.hand.circle(true)
  const C = px(50, 90)
  glass.down(1, C)
  for (let k = 1; k <= 10; k++) glass.move(1, to(C, k * 9, -k * 4))
  assert.ok(glass.hand.get().circling)
  glass.down(2, to(C, 160))
  assert.equal(glass.hand.get().circling, null)
  assert.equal(glass.hand.get().circles, true)
  assert.deepEqual(glass.followed, [1, 2])
}))

test('a busy page that hears late of a drag, of a tap or of a pinch does not call it a rest', garden(async (glass) => {
  const at = performance.now()
  glass.down(1, A, { timeStamp: at })
  await wait(430)
  // The finger had left after 40 ms: the page hears of it now.
  glass.move(1, to(A, 30), { timeStamp: at + 40 })
  assert.equal(glass.lifted, null)
  glass.move(1, to(A, 120), { timeStamp: at + 420 })
  glass.up(1, to(A, 120), { timeStamp: at + 430 })
  assert.deepEqual(glass.did, [])
  assert.deepEqual(glass.hand.get().ids, [])

  const then = performance.now()
  glass.down(3, A, { timeStamp: then })
  await wait(430)
  glass.up(3, A, { timeStamp: then + 90 })
  assert.deepEqual(glass.did, [])
  assert.deepEqual(glass.hand.get().ids, [7])
}))

test('a finger that did rest carries, even when a slow page only learns it from its first move', garden(async (glass) => {
  const at = performance.now()
  glass.down(1, A, { timeStamp: at })
  glass.move(1, to(A, 30), { timeStamp: at + 500 })
  assert.deepEqual(glass.lifted, [7])
  glass.up(1, to(A, 60), { timeStamp: at + 600 })
  assert.deepEqual(glass.did.map((one) => one.ids), [[7]])
  // The first of the moves summed up in one event tells: this one had left at once.
  glass.down(2, FAR, { timeStamp: at })
  glass.move(2, to(FAR, 90), { timeStamp: at + 500, getCoalescedEvents: () => [{ timeStamp: at + 60 }] as never })
  assert.equal(glass.lifted, null)
}))

test('the system takes the finger away: nothing is taken afterwards, a carry goes back', garden(async (glass) => {
  glass.down(1, A)
  glass.fire('pointercancel', 1, A)
  await wait(430)
  assert.equal(glass.lifted, null)
  glass.down(2, A)
  await wait(430)
  glass.move(2, to(A, 80))
  glass.fire('pointercancel', 2, to(A, 80))
  assert.equal(glass.lifted, null)
  assert.deepEqual(glass.did, [])
  assert.equal(glass.stroke.busy, false)
}))

const pen = { pointerType: 'pen' }

test('the Pencil carries on with a palm on the glass, wherever the palm lies', garden(async (glass) => {
  glass.down(1, A, pen)
  glass.move(1, to(A, 40), pen)
  glass.down(2, FAR)
  await wait(430)
  glass.move(2, to(FAR, 14))
  glass.move(1, to(A, 80), pen)
  assert.deepEqual(glass.lifted, [7])
  glass.up(1, to(A, 80), pen)
  assert.deepEqual(glass.did.map((one) => one.ids), [[7]])
  assert.deepEqual(glass.followed, [])
}))

test('a palm that lay on a thing before the Pencil came takes nothing, and does not turn the view under it', garden(async (glass) => {
  glass.down(2, FAR)
  await wait(430)
  glass.down(1, A, pen)
  glass.move(1, to(A, 40), pen)
  glass.move(2, to(FAR, 30))
  assert.deepEqual(glass.lifted, [7])
  assert.deepEqual(glass.followed, [])
  glass.up(1, to(A, 40), pen)
  glass.up(2, to(FAR, 30))
  assert.deepEqual(glass.did.map((one) => one.ids), [[7]])
}))

test('while the Pencil is in the hand, what rests on a thing may be a palm: it takes nothing', garden(async (glass) => {
  glass.down(1, A, pen)
  glass.up(1, A, pen)
  await wait(450)
  glass.down(2, FAR)
  await wait(430)
  assert.equal(glass.lifted, null)
  glass.up(2, FAR)
}))

test('a contact that widens as it settles is the side of a hand', garden(async (glass) => {
  glass.down(1, A)
  await wait(100)
  glass.move(1, to(A, 1), { width: 90, height: 70 })
  await wait(400)
  assert.equal(glass.lifted, null)
  assert.deepEqual(glass.followed, [])
}))
