import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeText } from '../../../app/frontend/collab/mergeText.ts'
import { merge3 } from '../../../app/frontend/collab/merge.ts'

const base = 'Le terrain descend vers le sud.\n\nUne mare en bas, à agrandir.\n\nLa haie au nord abrite du vent.'

test('two people writing in different places of a text: both stay', () => {
  const mine = 'Le terrain descend doucement vers le sud.\n\nUne mare en bas, à agrandir.\n\nLa haie au nord abrite du vent.'
  const theirs = 'Le terrain descend vers le sud.\n\nUne mare en bas, à agrandir.\n\nLa haie au nord abrite du vent.\n\nPrévoir un verger de hautes tiges.'
  assert.equal(mergeText(base, mine, theirs),
    'Le terrain descend doucement vers le sud.\n\nUne mare en bas, à agrandir.\n\nLa haie au nord abrite du vent.\n\nPrévoir un verger de hautes tiges.')
})

test('one deletes a sentence, the other edits another one', () => {
  const mine = 'Le terrain descend vers le sud.\n\nLa haie au nord abrite du vent.'
  const theirs = 'Le terrain descend vers le sud-est.\n\nUne mare en bas, à agrandir.\n\nLa haie au nord abrite du vent.'
  assert.equal(mergeText(base, mine, theirs), 'Le terrain descend vers le sud-est.\n\nLa haie au nord abrite du vent.')
})

test('the same words changed differently, or written at the same spot: no merge', () => {
  assert.equal(mergeText(base, base.replace('sud', 'nord'), base.replace('sud', 'est')), null)
  assert.equal(mergeText('a b', 'a x b', 'a y b'), null)
})

test('the very same change on both sides is kept once', () => {
  assert.equal(mergeText(base, base.replace('mare', 'grande mare'), base.replace('mare', 'grande mare')), base.replace('mare', 'grande mare'))
})

test('merge3 merges texts word by word, and still names a real clash', () => {
  const merged = merge3({ notes: base, name: 'Haie' }, { notes: base.replace('vent', 'vent dominant'), name: 'Haie nord' }, { notes: base.replace('Une mare', 'Une petite mare'), name: 'Haie sud' })
  assert.equal(merged.value.notes, base.replace('vent', 'vent dominant').replace('Une mare', 'Une petite mare'))
  assert.deepEqual(merged.clashes, ['name'])
})

test('the caret stays in one\'s own sentence when the other\'s words arrive', async () => {
  const { keepCaret } = await import('../../../app/frontend/collab/caret.ts')
  assert.equal(keepCaret('abc def', 'abc def ghi', 3), 3)
  assert.equal(keepCaret('abc def', 'xyz abc def', 3), 7)
  assert.equal(keepCaret('abc', 'z', 3), 1)
})
