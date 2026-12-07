import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diffLines, myers, toLines } from '../../../app/frontend/documents/compare/textDiff.ts'

test('myers finds the shortest edit script', () => {
  assert.deepEqual(myers([1, 2, 3], [1, 3, 4]), ['eq', 'del', 'eq', 'ins'])
  assert.deepEqual(myers([], [1]), ['ins'])
  assert.deepEqual(myers([1], []), ['del'])
  assert.deepEqual(myers([1, 2], [1, 2]), ['eq', 'eq'])
})

test('myers gives up past its limit instead of freezing the page', () => {
  const a = Array.from({ length: 400 }, (_, i) => i)
  const b = a.map((i) => -i - 1)
  assert.equal(myers(a, b, 50), null)
})

test('a rewritten line shows the words that changed, on the page they are on', () => {
  const before = [...toLines('Plan de plantation\nLe pommier est planté au nord.', 1), ...toLines('La mare reste.', 2)]
  const after = [...toLines('Plan de plantation\nLe pommier est planté au sud-est.', 1), ...toLines('Une haie nouvelle.\nLa mare reste.', 2)]
  const diff = diffLines(before, after)!
  assert.equal(diff.changes.length, 2)
  const [moved, added] = diff.changes
  assert.equal(moved.page, 1)
  assert.deepEqual(moved.parts, [
    { op: 'eq', text: 'Le pommier est planté au ' },
    { op: 'del', text: 'nord.' },
    { op: 'ins', text: 'sud-est.' },
  ])
  assert.equal(added.page, 2)
  assert.deepEqual(added.parts, [{ op: 'ins', text: 'Une haie nouvelle.' }])
  assert.equal(diff.added, 4)
  assert.equal(diff.removed, 1)
})

test('the same text gives no change, whatever its spacing', () => {
  const diff = diffLines(toLines('Une  haie\n\nde noisetiers'), toLines('Une haie\nde noisetiers  '))!
  assert.equal(diff.changes.length, 0)
  assert.equal(diff.blocks.length, 1)
})
