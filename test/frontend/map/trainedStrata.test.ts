import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trainedStrata } from '../../../app/frontend/map/plants/trainedStrata.ts'

test('a pollard drops from canopy to sub-canopy, a coppice to the shrub layer', () => {
  assert.equal(trainedStrata('canopy', 'pollard'), 'sub_canopy')
  assert.equal(trainedStrata('sub_canopy', 'pollard'), 'sub_canopy')
  assert.equal(trainedStrata('canopy', 'coppice'), 'shrub')
  assert.equal(trainedStrata('sub_canopy', 'coppice'), 'shrub')
  assert.equal(trainedStrata('shrub', 'coppice'), 'shrub')
})

test('a free tree, an espalier or a chop-and-drop plant keeps its strata', () => {
  assert.equal(trainedStrata('canopy', null), 'canopy')
  assert.equal(trainedStrata('canopy', 'free'), 'canopy')
  assert.equal(trainedStrata('sub_canopy', 'espalier'), 'sub_canopy')
  assert.equal(trainedStrata('canopy', 'chop_and_drop'), 'canopy')
  assert.equal(trainedStrata(null, 'pollard'), null)
})
