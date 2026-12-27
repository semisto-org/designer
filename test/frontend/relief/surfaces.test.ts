import assert from 'node:assert/strict'
import { test } from 'node:test'
import { surfaceToOpen } from '../../../app/frontend/relief/elements/surfaces.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

const surface = (id: number, layer: string, kind: string) => ({ properties: { id, layer, kind } }) as MapFeature
const pond = surface(1, 'water', 'pond')
const zone = surface(2, 'drawings', 'zone')
const paddock = surface(3, 'animals', 'paddock')
const terrace = surface(4, 'structures', 'terrace')

test('the smallest surface under the pointer opens its sheet', () => {
  assert.equal(surfaceToOpen([1, 4], [pond, terrace]), 1)
})

test('a zone, a paddock or the land cover leaves the click to the ground', () => {
  assert.equal(surfaceToOpen([2, 3, 5], [zone, paddock, surface(5, 'existing', 'land_cover')]), null)
})

test('what stands on a zone opens, even when the zone is the smaller of the two', () => {
  assert.equal(surfaceToOpen([2, 1], [zone, pond]), 1)
})

test('a surface the page does not know opens nothing', () => {
  assert.equal(surfaceToOpen([9], [pond]), null)
})
