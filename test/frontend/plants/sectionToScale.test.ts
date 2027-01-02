import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scaleSection } from '../../../app/frontend/map/plants/sectionToScale.ts'
import type { GrowingPlant } from '../../../app/frontend/map/time/growth.ts'

const walnut: GrowingPlant = {
  strata: 'canopy', plantType: 'tree', training: 'free', graft: null, supportUntil: null,
  growth: { heightM: 20, spreadM: 14, maturityYears: 40, indicative: false },
}

test('a walnut grows from left to right beside a person, all on one scale', () => {
  const section = scaleSection(walnut)!
  assert.deepEqual(section.trees.map((tree) => tree.year), [5, 15, 30])
  const [young, middle, old] = section.trees
  assert.ok(young.height < middle.height && middle.height < old.height)
  assert.ok(section.personX < young.x - young.spread / 2)
  assert.ok(young.x + young.spread / 2 < middle.x - middle.spread / 2)
  assert.ok(middle.x + middle.spread / 2 < old.x - old.spread / 2)
  assert.ok(old.x + old.spread / 2 <= section.width && old.height <= section.height)
  assert.equal(section.steps, Math.round(old.spread / 0.75))
})

test('a herb or a low shrub needs no section', () => {
  assert.equal(scaleSection({ ...walnut, strata: 'herbaceous' }), null)
  assert.equal(scaleSection({ ...walnut, strata: 'shrub', plantType: 'shrub', growth: { ...walnut.growth, heightM: 1.2, spreadM: 1.5 } }), null)
})
