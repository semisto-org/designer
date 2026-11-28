import { test } from 'node:test'
import assert from 'node:assert/strict'
// @ts-expect-error plain JavaScript module
import { compare, flatten, loadLocales } from '../../../script/locale_parity.mjs'

test('finds French keys without Dutch, Dutch orphans and lost variables', () => {
  const result = compare({
    fr: { a: { title: 'Titre', count: 'Il reste %{count} cartes', empty: '' }, list: ['un', 'deux'], gone: 'x' },
    nl: { a: { title: 'Titel', count: 'Nog kaarten' }, list: ['een', 'twee'], extra: 'y' },
  })
  assert.deepEqual(result.missing, ['gone'])
  assert.deepEqual(result.orphans, ['extra'])
  assert.deepEqual(result.variableMismatches, ['a.count (%{count})'])
})

test('an array is one leaf', () => {
  assert.deepEqual([...flatten({ a: { b: [1, 2] } }).keys()], ['a.b'])
})

test('the real locale files have no Dutch orphan and no lost variable', () => {
  const result = compare(loadLocales())
  assert.deepEqual(result.orphans, [])
  assert.deepEqual(result.variableMismatches, [])
})
