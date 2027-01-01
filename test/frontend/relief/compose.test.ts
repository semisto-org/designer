import { test } from 'node:test'
import assert from 'node:assert/strict'
import { added, apart, hedgeCount, keyOf, lineOf, nextSpacing, replaced, spaced, standing, without, type StrataOf } from '../../../app/frontend/relief/guild/compose.ts'

const [GARLIC, STRAWBERRY, CLOVER, COMFREY, CURRANT] = [31, 25, 30, 52, 7].map((species_id) => ({ species_id, variety_id: null }))
const strataOf: StrataOf = ({ species_id }) => (species_id === 52 ? 'herbaceous' : species_id === 7 ? 'shrub' : 'ground_cover')
const garlic = [lineOf(31, null, 6)]
const share = (lines: ReturnType<typeof added>) => lines.reduce((sum, line) => sum + line.density! / { ground_cover: 6, herbaceous: 0.95, shrub: 0.63 }[strataOf(line) as 'shrub'], 0)

test('one more species shares the room: each layer at its own density, never more plants than the soil has room for', () => {
  const two = added(garlic, STRAWBERRY, strataOf)
  assert.deepEqual(two.map(({ density, position }) => [density, position]), [[3, 1], [3, 2]])
  const three = added(two, COMFREY, strataOf)
  assert.deepEqual(three.map(({ density }) => density), [2, 2, 0.317])
  assert.ok(Math.abs(share(three) - 1) < 0.01)
  assert.deepEqual(added(three, GARLIC, strataOf), three, 'already there')
})

test('one less gives its room back to the others', () => {
  const two = added(garlic, STRAWBERRY, strataOf)
  assert.deepEqual(without(two, keyOf(STRAWBERRY), strataOf), garlic)
  const back = without(added(two, CURRANT, strataOf), keyOf(CURRANT), strataOf)
  back.forEach((line, i) => assert.ok(Math.abs(line.density! - two[i].density!) <= 0.002))
})

test('another species takes the same room at the density of its own layer; one already there takes it too', () => {
  const two = added(garlic, STRAWBERRY, strataOf)
  const swapped = replaced(two, keyOf(STRAWBERRY), COMFREY, strataOf)
  assert.deepEqual(swapped.map((line) => [line.species_id, line.density, line.position]), [[31, 3, 1], [52, 0.475, 2]])
  assert.deepEqual(replaced(two, keyOf(STRAWBERRY), GARLIC, strataOf), garlic)
})

test('closer, further apart, and where it stops', () => {
  assert.equal(spaced(garlic, keyOf(GARLIC), true, strataOf)![0].density, 7.5)
  assert.equal(spaced(garlic, keyOf(GARLIC), false, strataOf)![0].density, 4.8)
  assert.equal(spaced([lineOf(31, null, 24)], keyOf(GARLIC), true, strataOf), null)
  assert.equal(spaced(garlic, keyOf(CLOVER), true, strataOf), null, 'not of this patch')
})

test('what was counted on its sheet stays a count, and takes no part in the sharing', () => {
  const counted = [{ ...lineOf(7, null, 0), density: null, count: 3 }, ...garlic]
  const more = added(counted, STRAWBERRY, strataOf)
  assert.deepEqual(more.map(({ count, density }) => [count, density]), [[3, null], [null, 3], [null, 3]])
  assert.equal(standing(more[0], 12, strataOf), 3)
  assert.equal(spaced(counted, keyOf(CURRANT), true, strataOf)![0].count, 4)
  assert.equal(spaced([{ ...counted[0], count: 1 }], keyOf(CURRANT), false, strataOf), null)
})

test('the plants and the distance are those of the sheet', () => {
  assert.equal(standing(garlic[0], 11.88, strataOf), 71)
  assert.ok(Math.abs(apart(garlic[0], 11.88, strataOf) - 0.408) < 0.001)
  // Without a density of its own, the one of its layer (PatchItem#effective_density).
  assert.equal(standing({ ...garlic[0], density: null }, 10, strataOf), 60)
})

test('a hedge: so far apart as its sheet allows, counted as the server does', () => {
  const field = { min: 0.2, max: 10 }
  assert.equal(nextSpacing(1, true, field), 1.25)
  assert.equal(nextSpacing(1, false, field), 0.75)
  assert.equal(nextSpacing(0.9, true, field), 1)
  assert.equal(nextSpacing(10, true, field), null)
  assert.equal(hedgeCount(42.3, 2, 1), 86)
})
