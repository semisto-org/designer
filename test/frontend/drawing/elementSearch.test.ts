import { test } from 'node:test'
import assert from 'node:assert/strict'
import { searchLibrary } from '../../../app/frontend/map/drawing/elementSearch.ts'

const library = [
  { kind: 'support', name: 'Support de grimpante', keywords: 'pergola tonnelle treillis', about: 'Un appui pour les lianes.' },
  { kind: 'bench', name: 'Banc', keywords: 'assise siège', about: "Une place pour s'arrêter et regarder." },
  { kind: 'sandpit', name: 'Bac à sable', keywords: 'jeu enfants', about: 'Du sable à creuser.' },
  { kind: 'path', name: 'Cheminement', keywords: 'allée sentier', about: 'Relie les bancs entre eux.' },
]

test('the name comes first, then other words, then what it is for', () => {
  assert.deepEqual(searchLibrary(library, 'banc'), ['bench', 'path'])
  assert.deepEqual(searchLibrary(library, 'pergola'), ['support'])
  assert.deepEqual(searchLibrary(library, 'siege'), ['bench'])
  assert.deepEqual(searchLibrary(library, 'sable bac'), ['sandpit'])
})

test('a slip is forgiven, nothing is invented', () => {
  assert.deepEqual(searchLibrary(library, 'pergolla'), ['support'])
  assert.deepEqual(searchLibrary(library, 'hélicoptère'), [])
  assert.deepEqual(searchLibrary(library, '  '), [])
})
