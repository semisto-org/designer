import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GrowingPlantsData } from '../../../app/frontend/relief/growth.ts'
import { grownAs } from '../../../app/frontend/relief/keep/grown.ts'
import { accepted, circleAt, grownIn, isProposal, middleOf, nextAfter, refused, treeSketch } from '../../../app/frontend/relief/proposals/proposals.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

function tree(id: number, [lng, lat]: [number, number] = [4.96, 50.31], extra: Record<string, unknown> = {}): MapFeature {
  return {
    type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] },
    properties: { id, layer: 'plants', kind: 'plant', name: null, notes: null, status: 'draft', source: 'ai', rationale: 'Le sol y reste humide.', style: {}, species_id: 7, variant_id: 3, ...extra },
  } as unknown as MapFeature
}

const GROWTH = { speciesId: 7, varietyId: null, name: 'Aulne de Corse', strata: 'canopy', form: 'tree', heightM: 18, spreadM: 7, maturityYears: 25, foliage: 'deciduous', existing: false }
const growing = (plant: Record<string, unknown>): GrowingPlantsData => ({ plants: [{ ...GROWTH, lng: 4.96, lat: 50.31, ...plant }], patches: [], hedges: [] }) as unknown as GrowingPlantsData
const NO_KIN = { of: () => undefined, inputs: () => null, lines: () => null, drawnAs: () => undefined, looks: () => [], composed: () => false }

test('a proposal waits for a person; a network never shows as one', () => {
  assert.equal(isProposal(tree(1)), true)
  assert.equal(isProposal(tree(1, undefined, { status: 'active' })), false)
  assert.equal(isProposal(tree(1, undefined, { status: 'rejected' })), false)
  assert.equal(isProposal(tree(1, undefined, { layer: 'networks', kind: 'gas' })), false)
})

test('accepting only changes its state, refusing takes it away whole', () => {
  assert.deepEqual(accepted(tree(4)), { is: 'edited', id: 4, from: { status: ['draft'] }, to: { status: ['active'] } })
  const no = refused(tree(4))
  assert.equal(no.is, 'taken')
  assert.equal(no.id, 4)
  assert.deepEqual((no as { state: { geometry: unknown } }).state.geometry, { type: 'Point', coordinates: [4.96, 50.31] })
})

test('after one is decided, the nearest of the others', () => {
  const [here, near, away] = [tree(1), tree(2, [4.9602, 50.31]), tree(3, [4.9601, 50.312])]
  assert.equal(nextAfter([here, away, near], here)?.properties.id, 2)
  assert.equal(nextAfter([here], here), null)
  assert.deepEqual(middleOf(here), [4.96, 50.31])
})

test('accepted, a plant stops being a ghost at once; taken back, it is one again with its reason', () => {
  const ghost = growing({ id: 4, draft: true, rationale: 'Le sol y reste humide.' })
  const [stands] = grownAs(ghost, [tree(4, undefined, { status: 'active' })], NO_KIN).plants
  assert.equal(stands.draft, undefined)
  assert.equal('rationale' in stands, false)
  const [again] = grownAs(growing({ id: 4 }), [tree(4)], NO_KIN).plants
  assert.equal(again.draft, true)
  assert.equal(again.rationale, 'Le sol y reste humide.')
})

test('the pencil draws a tree, not a herb, and nothing when it is a dot', () => {
  const size = grownIn({ ...GROWTH, strata: 'canopy' } as never)
  assert.ok(size && size.height > 5 && size.height < 18)
  assert.equal(grownIn({ ...GROWTH, strata: 'herbaceous' } as never), null)
  assert.equal(treeSketch({ x: 0, y: 0 }, { x: 0, y: -4 }, 40, 0.3), '')
  const tall = treeSketch({ x: 100, y: 300 }, { x: 100, y: 200 }, 60, 0.3)
  assert.equal(tall.match(/M/g)?.length, 3, 'two sides of a trunk, one crown')
  assert.equal(treeSketch({ x: 100, y: 300 }, { x: 100, y: 200 }, 60, 0).match(/M/g)?.length, 1, 'a bush stands on the ground')
  const numbers = tall.match(/-?\d+\.\d/g)!.map(Number)
  const [xs, ys] = [numbers.filter((_, i) => i % 2 === 0), numbers.filter((_, i) => i % 2 === 1)]
  assert.ok(Math.min(...ys) > 185 && Math.max(...ys) <= 300 && Math.min(...xs) > 55 && Math.max(...xs) < 145, 'within the size it is said to reach')
})

test('its ring closes at the width of its crown', () => {
  const ring = circleAt({ x: 10, y: 20 }, 3.5)
  assert.ok(Math.hypot(ring[0].x - ring.at(-1)!.x, ring[0].y - ring.at(-1)!.y) < 1e-9)
  assert.ok(ring.every((p) => Math.abs(Math.hypot(p.x - 10, p.y - 20) - 3.5) < 1e-9))
})
