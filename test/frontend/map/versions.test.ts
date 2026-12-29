import assert from 'node:assert/strict'
import test from 'node:test'
import { SameState } from '../../../app/frontend/map/editor/versions.ts'

test('drawn, reshaped twice, then undone step by step: each older step finds its element', () => {
  const same = new SameState()
  // Drawn 0, reshaped 1, reshaped 2; undone: saved again as 3 (what 1 was), then 4 (what 0 was).
  same.back(7, 3, 1)
  assert.equal(same.of(7, 3), same.of(7, 1))
  same.back(7, 4, 0)
  assert.equal(same.of(7, 4), same.of(7, 0))
  // Redone: 5 is what 1 was.
  same.back(7, 5, 1)
  assert.equal(same.of(7, 5), same.of(7, 1))
  assert.notEqual(same.of(7, 5), same.of(7, 4))
})

test('a state is followed through several rounds', () => {
  const same = new SameState()
  same.back(7, 3, 1)
  same.back(7, 9, 3)
  assert.equal(same.of(7, 9), 1)
})

test('a change by someone else is another state, and elements are not mixed', () => {
  const same = new SameState()
  same.back(7, 3, 1)
  assert.notEqual(same.of(7, 4), same.of(7, 1))
  assert.notEqual(same.of(8, 3), same.of(8, 1))
})
