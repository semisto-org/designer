import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chunk, heightParts, labelsHref } from '../../../app/frontend/palette/labels.ts'

test('labels go four to an A4 sheet', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 4), [[1, 2, 3, 4], [5]])
  assert.deepEqual(chunk([], 4), [])
})

test('a height range, a single height or nothing', () => {
  assert.deepEqual(heightParts(20, 30), { min: 20, max: 30 })
  assert.deepEqual(heightParts(null, 5.5), { max: 5.5 })
  assert.deepEqual(heightParts(2, 2), { max: 2 })
  assert.equal(heightParts(null, null), null)
})

test('the labels of the ticked plants, else of the filtered ones, else all', () => {
  assert.equal(labelsHref(2, { selected: [14, 12], shown: [1, 2], all: 10 }), '/maps/2/palette/labels?ids=12,14')
  assert.equal(labelsHref(2, { selected: [], shown: [3, 1], all: 10 }), '/maps/2/palette/labels?ids=1,3')
  assert.equal(labelsHref(2, { selected: [], shown: Array.from({ length: 10 }, (_, i) => i), all: 10 }), '/maps/2/palette/labels')
})
