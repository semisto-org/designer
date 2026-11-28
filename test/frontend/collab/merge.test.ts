import { test } from 'node:test'
import assert from 'node:assert/strict'
import { merge3 } from '../../../app/frontend/collab/merge.ts'

test('each side keeps what only it changed', () => {
  const base = { settings: { designers: 2, rate: 60 }, notes: '' }
  const mine = { settings: { designers: 3, rate: 60 }, notes: '' }
  const theirs = { settings: { designers: 2, rate: 60 }, notes: 'Accès en pente' }
  assert.deepEqual(merge3(base, mine, theirs), { value: { settings: { designers: 3, rate: 60 }, notes: 'Accès en pente' }, clashes: [] })
})

test('lines with an id merge one by one: added, removed and changed on either side', () => {
  const base = { scope: [{ id: 'a', measure: 100 }, { id: 'b', measure: 200 }, { id: 'c', measure: 300 }] }
  const mine = { scope: [{ id: 'a', measure: 150 }, { id: 'b', measure: 200 }, { id: 'c', measure: 300 }, { id: 'd', measure: 10 }] }
  const theirs = { scope: [{ id: 'a', measure: 100, option: true }, { id: 'c', measure: 300 }, { id: 'e', measure: 5 }] }
  const { value, clashes } = merge3(base, mine, theirs)
  assert.deepEqual(value.scope, [{ id: 'a', measure: 150, option: true }, { id: 'c', measure: 300 }, { id: 'e', measure: 5 }, { id: 'd', measure: 10 }])
  assert.deepEqual(clashes, [])
})

test('the same value changed by both: this tab wins and the clash is named', () => {
  const { value, clashes } = merge3({ notes: 'a', scope: [{ id: 'x', measure: 1 }] }, { notes: 'mine', scope: [{ id: 'x', measure: 2 }] }, { notes: 'theirs', scope: [{ id: 'x', measure: 3 }] })
  assert.deepEqual(value, { notes: 'mine', scope: [{ id: 'x', measure: 2 }] })
  assert.deepEqual(clashes, ['notes', 'scope.x.measure'])
})

test('a line removed on one side and changed on the other is kept', () => {
  const { value, clashes } = merge3({ trips: [{ id: 't', trips: 1 }] }, { trips: [] }, { trips: [{ id: 't', trips: 4 }] })
  assert.deepEqual(value, { trips: [{ id: 't', trips: 4 }] })
  assert.deepEqual(clashes, ['trips.t'])
})

test('lists without ids are one value', () => {
  const { value, clashes } = merge3({ phases_off: [] as string[] }, { phases_off: ['design'] }, { phases_off: ['planting'] })
  assert.deepEqual(value, { phases_off: ['design'] })
  assert.deepEqual(clashes, ['phases_off'])
})
