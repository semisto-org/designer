import { test } from 'node:test'
import assert from 'node:assert/strict'
import { searchElements, type MapElementEntry } from '../../../app/frontend/quick_switcher/onMap.ts'

const entry = (id: number, title: string, detail = '', number: number | null = null, terms = ''): MapElementEntry => ({ id, title, detail, number, terms })
const entries = [
  entry(1, '12 · Noyer commun', 'Juglans regia · en terre', 12, 'Noyer commun Juglans regia'),
  entry(2, "103 · Pommier 'Reinette'", 'Malus domestica · en projet', 103, 'Pommier Reinette Malus domestica plantation 2025'),
  entry(3, 'Mare du bas', 'Mare', null, 'Mare'),
  entry(4, "1103 · Poirier 'Conférence'", 'Pyrus communis', 1103, 'Poirier'),
  entry(5, '7 · Noisetier', 'Corylus avellana', 7, 'Noisetier Corylus avellana noyer'),
]
const ids = (query: string) => searchElements(entries, query).map((m) => m.entry.id)

test('« mon noyer » : by its common name, its latin name, or with a slip', () => {
  assert.deepEqual(ids('noyer'), [1, 5])
  assert.deepEqual(ids('juglans'), [1])
  assert.deepEqual(ids('noyre'), [1, 5])
})

test('a number typed alone finds that plant first', () => {
  assert.deepEqual(ids('103')[0], 2)
  assert.deepEqual(ids('#103')[0], 2)
})

test('an element without a plant: its name or its kind; a tag too', () => {
  assert.deepEqual(ids('mare'), [3])
  assert.deepEqual(ids('plantation 2025'), [2])
})

test('nothing typed: nothing listed, the switcher shows its recent maps', () => {
  assert.deepEqual(ids('  '), [])
})
