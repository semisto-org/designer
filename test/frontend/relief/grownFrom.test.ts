import assert from 'node:assert/strict'
import { test } from 'node:test'
import { grownFrom } from '../../../app/frontend/relief/elements/grownFrom.ts'

type Planting = Parameters<typeof grownFrom>[0]

function planting(quantity: number, extra: Record<string, unknown> = {}): Planting {
  return {
    patches: { 7: { total: quantity, items: [{ speciesId: 1, varietyId: null, quantity }] } },
    palette: [{ speciesId: 1, varietyId: null, effectiveStrata: 'shrub', role: null, notes: 'x', ...extra }],
  } as unknown as Planting
}

test('a patch composed otherwise grows otherwise', () => {
  assert.notEqual(grownFrom(planting(3)), grownFrom(planting(8)))
})

test('a strata or a hedge role changes what the 3D draws', () => {
  assert.notEqual(grownFrom(planting(3)), grownFrom(planting(3, { effectiveStrata: 'canopy' })))
  assert.notEqual(grownFrom(planting(3)), grownFrom(planting(3, { role: 'hedge' })))
})

test('a note on the palette leaves the 3D alone', () => {
  assert.equal(grownFrom(planting(3)), grownFrom(planting(3, { notes: 'other' })))
})
