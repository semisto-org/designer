import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WhoseAi } from '../../../app/frontend/relief/proposals/whose.ts'

const authors = { me: 1, people: { 1: 'Karim', 2: 'Anouk', 3: 'Lise' }, drafted: { 10: 1, 11: 2, 12: 2, 13: 9 } }

test('one\'s own AI, a colleague\'s by their name, and one nobody can tell', () => {
  const whose = new WhoseAi(authors)
  assert.deepEqual(whose.of(10), { is: 'mine' })
  assert.deepEqual(whose.of(11), { is: 'theirs', name: 'Anouk' })
  assert.deepEqual(whose.of(13), { is: 'any' }, 'someone who left the map')
  assert.deepEqual(whose.of(99), { is: 'any' })
})

test('a draft that comes while one works is whoever brought it first, and stays so when someone moves it', () => {
  const whose = new WhoseAi(authors)
  whose.learn(20, 3)
  whose.learn(20, 1)
  whose.learn(11, 1)
  whose.learn(21, null)
  assert.deepEqual(whose.of(20), { is: 'theirs', name: 'Lise' })
  assert.deepEqual(whose.of(11), { is: 'theirs', name: 'Anouk' })
  assert.deepEqual(whose.of(21), { is: 'any' })
})

test('several are named together only when they come from the same', () => {
  const whose = new WhoseAi(authors)
  assert.deepEqual(whose.ofAll([11, 12]), { is: 'theirs', name: 'Anouk' })
  assert.deepEqual(whose.ofAll([10]), { is: 'mine' })
  assert.deepEqual(whose.ofAll([10, 11]), { is: 'any' })
  assert.deepEqual(whose.ofAll([]), { is: 'any' })
})
