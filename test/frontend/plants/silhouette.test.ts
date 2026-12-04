import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PERSON_M, silhouette } from '../../../app/frontend/components/plants/silhouette.ts'

const apple = { strata: 'sub_canopy' as const, plantType: 'tree', heightM: 6, spreadM: 5, crownForm: 'round', rootSystem: 'taproot' }

test('the adult tree to scale, the person beside it, the roots under the ground', () => {
  const s = silhouette(apple)!
  assert.equal(s.height, 6)
  assert.equal(s.spread, 5)
  assert.equal(s.roots.shape, 'taproot')
  assert.ok(s.roots.depth > 1 && s.roots.depth < 4)
  assert.ok(s.personX < -2.5, 'the person stands left of the crown')
  assert.ok(s.box.top >= 6 && s.box.bottom < -s.roots.depth + 0.01)
  assert.ok(s.box.left < s.personX)
})

test('a small herb still shows the person whole', () => {
  const s = silhouette({ strata: 'herbaceous', plantType: 'herbaceous', heightM: 0.4, spreadM: 0.5, crownForm: null, rootSystem: 'fibrous' })!
  assert.ok(s.box.top >= PERSON_M)
})

test('spreading roots reach beyond the crown, unknown roots are a guess', () => {
  assert.ok(silhouette({ ...apple, rootSystem: 'spreading' })!.roots.width > 5)
  assert.equal(silhouette({ ...apple, rootSystem: null })!.roots.shape, 'unknown')
})

test('no height, no drawing; no spread, a guess from the height', () => {
  assert.equal(silhouette({ ...apple, heightM: null }), null)
  assert.ok(Math.abs(silhouette({ ...apple, spreadM: null })!.spread - 3.6) < 1e-9)
})
