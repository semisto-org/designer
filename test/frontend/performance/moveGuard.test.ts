import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MoveGuard, MOVES, REST_MS } from '../../../app/frontend/map/performance/moveGuard.ts'

/** Tries a move every `everyMs` for `ms`, and counts those let through. */
function moves(guard: MoveGuard, id: string, from: number, ms: number, everyMs: number): number {
  let through = 0
  for (let at = from; at < from + ms; at += everyMs) if (guard.allows(id, at)) through++
  return through
}

test('a layer moved at every redraw is left where it is, and reported', () => {
  const reported: string[] = []
  const guard = new MoveGuard((id) => reported.push(id))
  assert.equal(moves(guard, 'drawn-paper', 0, 5000, 16), MOVES)
  assert.deepEqual(reported, ['drawn-paper'])
})

test('a loop on a slow machine, four moves a second, is noticed too', () => {
  const guard = new MoveGuard(() => {})
  assert.equal(moves(guard, 'plant-labels-text', 0, 20_000, 250), MOVES)
})

test('the burst of an opening map and the odd move of a long session go through', () => {
  const guard = new MoveGuard(() => assert.fail('no loop here'))
  assert.equal(moves(guard, 'features-fill', 0, 800, 16), 50)
  assert.equal(moves(guard, 'features-fill', 60_000, 3_600_000, 1000), 3600)
})

test('one layer in a loop holds no other back', () => {
  const guard = new MoveGuard(() => {})
  moves(guard, 'drawn-paper', 0, 5000, 16)
  assert.equal(guard.allows('features-fill', 5000), true)
})

test('it may move again after a rest, longer each time the loop is still there', () => {
  const guard = new MoveGuard(() => {})
  assert.equal(moves(guard, 'drawn-paper', 0, 5000, 10), MOVES)
  assert.equal(guard.allows('drawn-paper', REST_MS + 1000), true)
  const second = moves(guard, 'drawn-paper', REST_MS + 1010, 5000, 10)
  assert.equal(second, MOVES - 1)
  assert.equal(guard.allows('drawn-paper', 2 * REST_MS + 3000), false)
})
