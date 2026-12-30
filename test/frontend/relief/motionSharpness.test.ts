import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MotionSharpness, MOVING_RATIO, REST_MS, SHARPNESS } from '../../../app/frontend/relief/motionSharpness.ts'

/** Moves for `count` images of `ms` each from `from`; returns the last share and the time. */
function move(sharpness: MotionSharpness, count: number, ms: number, from = 0) {
  let share = 1
  let now = from
  for (let i = 0; i < count; i++) share = sharpness.frame(true, (now += ms), i ? ms : null)
  return { share, now }
}

test('a machine that keeps up always draws at full resolution', () => {
  const sharpness = new MotionSharpness()
  assert.equal(move(sharpness, 300, 17).share, 1)
  assert.equal(sharpness.owes(5101), false)
})

test('a slow one draws fewer pixels while it moves, and the full image at rest', () => {
  const sharpness = new MotionSharpness()
  const { share, now } = move(sharpness, 10, 45)
  assert.equal(share, SHARPNESS[1])
  // Just stopped: not yet, but owed.
  assert.equal(sharpness.frame(false, now + 20, 20), SHARPNESS[1])
  assert.equal(sharpness.owes(now + 20), true)
  assert.equal(sharpness.frame(false, now + REST_MS + 1, 20), 1)
  assert.equal(sharpness.owes(now + REST_MS + 1), false)
})

test('a very slow one goes to the least at once, and only then may lose plants', () => {
  const sharpness = new MotionSharpness()
  assert.equal(sharpness.spent, false)
  assert.equal(move(sharpness, 10, 120).share, SHARPNESS.at(-1))
  assert.equal(sharpness.spent, true)
})

test('a machine without a graphics card, a second per image, is helped too', () => {
  assert.equal(move(new MotionSharpness(), 8, 1000).share, SHARPNESS.at(-1))
})

test('a pause of the page now and then is not a slow machine', () => {
  const sharpness = new MotionSharpness()
  let now = 0
  for (let i = 0; i < 60; i++) {
    const ms = i % 4 === 0 ? 900 : 17
    assert.equal(sharpness.frame(true, (now += ms), ms), 1)
  }
})

test('on a Retina screen a moving view is a little less fine, and sharp again at rest', () => {
  const sharpness = new MotionSharpness(2)
  const { share, now } = move(sharpness, 60, 17)
  assert.equal(share * 2, MOVING_RATIO)
  assert.equal(sharpness.owes(now + 20), true)
  assert.equal(sharpness.frame(false, now + REST_MS + 1, 17), 1)
  assert.equal(sharpness.owes(now + REST_MS + 1), false)
})

test('slow on a Retina screen, it goes on down from there', () => {
  assert.equal(move(new MotionSharpness(2), 10, 120).share, SHARPNESS.at(-1))
})
