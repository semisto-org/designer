import { test } from 'node:test'
import assert from 'node:assert/strict'
import { happening, monthSpan, nextUp } from '../../../app/frontend/components/plants/sheet/year.ts'

const medlar = { flowering: [5, 6], fruiting: [9, 10, 11], harvest: [10, 11], pruning: [2, 3] }
const silent = { flowering: [], fruiting: [], harvest: [], pruning: [] }

test('what a plant does this month: the harvest before the fruit', () => {
  assert.equal(happening(medlar, 10), 'harvest')
  assert.equal(happening(medlar, 9), 'fruiting')
  assert.equal(happening(medlar, 12), null)
})

test('the next thing to go and see, across the new year, never what already goes on', () => {
  assert.deepEqual(nextUp(medlar, 12), { row: 'pruning', month: 2 })
  assert.deepEqual(nextUp(medlar, 5), { row: 'fruiting', month: 9 })
  assert.equal(nextUp(silent, 5), null)
  assert.equal(nextUp({ ...silent, pruning: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }, 5), null)
})

test('months as they are said', () => {
  assert.deepEqual(monthSpan([10, 11]), { kind: 'list', months: [10, 11] })
  assert.deepEqual(monthSpan([6, 7, 8, 9]), { kind: 'range', from: 6, to: 9 })
  assert.deepEqual(monthSpan([1, 2, 11, 12]), { kind: 'range', from: 11, to: 2 })
  assert.deepEqual(monthSpan([12, 1]), { kind: 'list', months: [12, 1] })
  assert.deepEqual(monthSpan([3, 4, 9]), { kind: 'list', months: [3, 4, 9] })
})
