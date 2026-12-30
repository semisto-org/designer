import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GrowingPlantsData, ScenePlant } from '../../../app/frontend/relief/growth.ts'
import { alreadyThere, givingWay, sameCells } from '../../../app/frontend/relief/standInPlace.ts'

const lattice = { cols: 40, rows: 40, cell: 1 }
const tree = (over: Partial<ScenePlant> = {}): ScenePlant => ({
  x: 20, y: 20, form: 'tree', strata: 'canopy', heightM: 20, spreadM: 14, maturityYears: 30, training: 'free',
  start: 0, plant: 0, patch: null, seed: 1, ...over,
})
const count = (mask: Uint8Array | null) => (mask ? mask.reduce((n, v) => n + v, 0) : 0)

test('only what stood there before gives its mound up: not what is to be planted', () => {
  const data = { plants: [{ existing: true }, {}], hedges: [{ kind: 'existing_hedge' }, { kind: 'hedge' }] } as unknown as GrowingPlantsData
  const plants = [tree(), tree({ plant: 1 }), tree({ plant: null, hedge: [0, -1] }), tree({ plant: null, hedge: [1, -1] })]
  assert.deepEqual(alreadyThere(data, plants), [plants[0], plants[2]])
  assert.deepEqual(alreadyThere(null, plants), [])
})

test('the crown measured on it says how far, a cell and a half more for the blur', () => {
  const measured = givingWay(lattice, [tree({ measured: { height: 13, spread: 6, girth: null, age: null } })])!
  assert.equal(measured[20 * 40 + 24], 1)
  assert.equal(measured[20 * 40 + 25], 0)
  assert.ok(count(measured) < count(givingWay(lattice, [tree()])))
})

test('nothing to give way, and a tree at the very edge of the relief', () => {
  assert.equal(givingWay(lattice, []), null)
  const edge = givingWay(lattice, [tree({ x: 0, y: 39 })])!
  assert.equal(edge[39 * 40], 1)
  assert.equal(edge.length, 1600)
})

test('the ground is laid again only when other cells give way', () => {
  const [a, b] = [givingWay(lattice, [tree()]), givingWay(lattice, [tree()])]
  assert.ok(sameCells(a, b))
  assert.ok(sameCells(null, null))
  assert.ok(!sameCells(a, null))
  assert.ok(!sameCells(a, givingWay(lattice, [tree({ x: 10 })])))
})
