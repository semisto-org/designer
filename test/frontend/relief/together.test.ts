import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newcomers, saysCursor } from '../../../app/frontend/relief/together.ts'

test('each newcomer is asked for a cursor once, so that putting it away lasts', () => {
  const greeted = new Set<string>()
  assert.deepEqual(newcomers(['a', 'b'], greeted, ['b']), ['a'])
  assert.deepEqual(newcomers(['a', 'b'], greeted, []), [])
  assert.deepEqual(newcomers(['a', 'b', 'c'], greeted, ['a']), ['c'])
})

test('a mouse points while it hovers, as before', () => {
  assert.equal(saysCursor({ type: 'pointermove', buttons: 0, pointerType: 'mouse' }, false), true)
  assert.equal(saysCursor({ type: 'pointermove', buttons: 1, pointerType: 'mouse' }, false), false)
  assert.equal(saysCursor({ type: 'pointerdown', buttons: 1, pointerType: 'mouse' }, false), false)
})

test('with the hand that draws, a Pencil points as it goes and a finger where it lands', () => {
  assert.equal(saysCursor({ type: 'pointermove', buttons: 1, pointerType: 'pen' }, true), true)
  assert.equal(saysCursor({ type: 'pointermove', buttons: 1, pointerType: 'mouse' }, true), true)
  assert.equal(saysCursor({ type: 'pointerdown', buttons: 1, pointerType: 'touch' }, true), true)
  assert.equal(saysCursor({ type: 'pointermove', buttons: 1, pointerType: 'touch' }, true), false)
})
