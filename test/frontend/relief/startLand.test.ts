import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GridMeta } from '../../../app/frontend/relief/grid.ts'
import { analyzeDrainage } from '../../../app/frontend/relief/hydro.ts'
import type { Shape } from '../../../app/frontend/relief/start/outline.ts'
import { DrainField } from '../../../app/frontend/relief/stroke/drain.ts'
import { heightAt, hedgeHeight, readsTrees, treeAt } from '../../../app/frontend/relief/start/treeAt.ts'
import { roughly, saturdayOf, seasonOf, sightOf, walkTo } from '../../../app/frontend/relief/start/visit.ts'
import { frostRisk, slopeAspect } from '../../../app/frontend/relief/station.ts'

const SIDE = 121
const meta: GridMeta = { west: 0, north: 0, step: 1, cols: SIDE, rows: SIDE, cellSizeM: 1 }
const grid = (height: (x: number, y: number) => number) => Float32Array.from({ length: SIDE * SIDE }, (_, i) => height(i % SIDE, Math.floor(i / SIDE)))
const flat = grid(() => 100)
/** A round crown of `top` metres and `radius`, on bare ground. */
const crown = (cx: number, cy: number, top: number, radius: number) => (x: number, y: number) => {
  const d = Math.hypot(x - cx, y - cy) / radius
  return d < 1 ? 100 + top * (0.4 + 0.6 * Math.sqrt(1 - d * d)) : 100
}

test('the walnut one points at beside its trunk stands at its measured height, in the middle of its crown', () => {
  const walnut = crown(60, 50, 13, 6)
  const land = { meta, ground: flat, surface: grid(walnut) }
  const tree = treeAt(land, { x: 63.4, y: 52 })!
  assert.ok(Math.hypot(tree.at.x - 60, tree.at.y - 50) < 1.1, JSON.stringify(tree.at))
  assert.ok(Math.abs(tree.heightM - 13) <= 0.5, `${tree.heightM} m`)
  assert.ok(Math.abs(tree.crownM - 12) <= 1, `${tree.crownM} m`)
  assert.equal(tree.heightM, heightAt(land, tree.at, tree.crownM))
})

test('two trees side by side stay two trees', () => {
  const [one, two] = [crown(50, 50, 12, 5), crown(59, 50, 8, 5)]
  const land = { meta, ground: flat, surface: grid((x, y) => Math.max(one(x, y), two(x, y))) }
  assert.ok(Math.abs(treeAt(land, { x: 49, y: 51 })!.at.x - 50) < 1.5)
  const second = treeAt(land, { x: 60, y: 50 })!
  assert.ok(second.at.x > 57 && second.heightM <= 9, JSON.stringify(second))
})

test('where the relief sees no tree, it says so', () => {
  assert.equal(treeAt({ meta, ground: flat, surface: grid(() => 100.4) }, { x: 60, y: 60 }), null)
  assert.equal(treeAt({ meta, ground: flat, surface: grid(crown(60, 50, 13, 6)) }, { x: 90, y: 90 }), null)
  assert.equal(readsTrees({ meta: { ...meta, cellSizeM: 4 }, surface: flat }), false)
  assert.equal(readsTrees({ meta, surface: null }), false)
  assert.equal(readsTrees({ meta, surface: flat }), true)
})

test('a hedge takes the height most of it has', () => {
  const surface = grid((x, y) => (Math.abs(x - 40) <= 1 && y > 20 && y < 90 ? 102.8 : 100))
  const land = { meta, ground: flat, surface }
  assert.equal(hedgeHeight(land, [{ x: 40, y: 22 }, { x: 40, y: 88 }]), 3)
  assert.equal(hedgeHeight(land, [{ x: 70, y: 22 }, { x: 70, y: 88 }]), null)
})

function drainOf(ground: ArrayLike<number>): DrainField {
  const work = DrainField.build(ground, SIDE, SIDE, 1)
  for (;;) { const step = work.next(); if (step.done) return step.value }
}
const read = (height: (x: number, y: number) => number) => {
  const ground = grid(height)
  const drainage = analyzeDrainage(ground, SIDE, SIDE, 1)
  return { meta, ground, drain: drainOf(ground), depression: drainage.depression, slope: slopeAspect(ground, SIDE, SIDE, 1).slope, frost: frostRisk(ground, drainage) }
}
const land: Shape = [[[{ x: 20, y: 20 }, { x: 100, y: 20 }, { x: 100, y: 100 }, { x: 20, y: 100 }]]]
const tilted = (x: number, y: number) => 100 - y * 0.06 + Math.abs(x - 60) * 0.001

test('a hollow of the land is what one goes to see first', () => {
  const sight = sightOf(read((x, y) => tilted(x, y) - Math.max(0, 1.2 - Math.hypot(x - 70, y - 64) * 0.12)), land)!
  assert.equal(sight.is, 'hollow')
  assert.ok(Math.hypot(sight.at.x - 70, sight.at.y - 64) < 4, JSON.stringify(sight.at))
  assert.ok(sight.depthM! > 0.3 && sight.areaM2! > 12)
})

test('a hollow under the house or beyond the outline is not one to go and see', () => {
  const hole = (x: number, y: number) => tilted(x, y) - Math.max(0, 1.2 - Math.hypot(x - 70, y - 64) * 0.12)
  const house: Shape = [[[{ x: 58, y: 52 }, { x: 82, y: 52 }, { x: 82, y: 76 }, { x: 58, y: 76 }]]]
  assert.notEqual(sightOf(read(hole), land, house)!.is, 'hollow')
  assert.notEqual(sightOf(read((x, y) => tilted(x, y) - Math.max(0, 1.2 - Math.hypot(x - 110, y - 64) * 0.12)), land)!.is, 'hollow')
})

test('then the place where the rain of the slope above comes through', () => {
  const sight = sightOf(read((x, y) => 100 - y * 0.06 + Math.abs(x - 45) * 0.05), land)!
  assert.equal(sight.is, 'runoff')
  assert.ok(Math.abs(sight.at.x - 45) <= 1.5 && sight.drainedM2! > 1500, JSON.stringify(sight))
})

test('the rain that comes through is what the sheet of a pond there would say, and nothing precise on a coarse relief', () => {
  // Two smooth slopes meet in a wide fold: the flood alone would send the whole of it through one cell.
  const fold = (x: number, y: number) => 100 - y * 0.05 + ((x - 45) ** 2) * 0.0009
  const reading = read(fold)
  const sight = sightOf(reading, land)!
  const { areaM2, beyond } = reading.drain.upstream(reading.drain.under([sight.at], false))
  assert.deepEqual([sight.is, sight.drainedM2, sight.beyond], ['runoff', areaM2, beyond])
  // Nowhere else on the land does more pass.
  for (let x = 21; x < 100; x++) assert.ok(reading.drain.upstream(reading.drain.under([{ x, y: 99 }], false)).areaM2 <= areaM2)
  assert.ok(Math.max(...analyzeDrainage(reading.ground, SIDE, SIDE, 1).accumulation) > areaM2 * 1.5)

  const vague = sightOf({ ...reading, coarse: true }, land)!
  assert.deepEqual([vague.is, vague.drainedM2, vague.beyond], ['runoff', undefined, undefined])
  const hole = read((x, y) => tilted(x, y) - Math.max(0, 1.2 - Math.hypot(x - 70, y - 64) * 0.12))
  assert.notEqual(sightOf({ ...hole, coarse: true }, land)!.is, 'hollow', 'a hollow of a few metres is not in heights thirty metres apart')
})

test('then a bank, the cold bottom, or at least the lowest corner', () => {
  // A spur, so that the water leaves on both sides instead of gathering.
  const bank = sightOf(read((x, y) => 100 - (x < 60 ? 0.02 * x : x < 70 ? 1.2 + (x - 60) * 0.5 : 6.2 + (x - 70) * 0.02) - ((y - 60) ** 2) * 0.0012), land)!
  assert.deepEqual([bank.is, bank.at.x >= 58 && bank.at.x <= 71, bank.slopePct], ['bank', true, 51])
  const low = sightOf({ ...read((x, y) => 100 - x * 0.05 - ((y - 60) ** 2) * 0.0004), frost: new Float32Array(SIDE * SIDE) }, land)!
  assert.equal(low.is, 'low')
  assert.ok(low.at.x >= 97)
  assert.equal(sightOf(read(() => 100), [[[{ x: -50, y: -50 }, { x: -20, y: -50 }, { x: -20, y: -20 }]]]), null)
})

test('one gets there on foot, on Saturday', () => {
  assert.deepEqual(walkTo({ x: 10, y: 10 }, { x: 40, y: 40 }), { metres: Math.hypot(30, 30), paces: 57, towards: 'se' })
  assert.equal(walkTo({ x: 10, y: 10 }, { x: 10, y: 4 }).towards, 'n')
  assert.equal(saturdayOf(new Date(2026, 11, 30)), '2027-01-02')
  assert.equal(saturdayOf(new Date(2027, 0, 2)), '2027-01-02')
  assert.deepEqual([seasonOf(12), seasonOf(7)], ['wet', 'dry'])
})

test('a drained area is said as roughly as it is known', () => {
  assert.deepEqual([2606, 96, 14_730, 7].map((m2) => roughly(m2)), [2600, 96, 15_000, 7])
  assert.equal(roughly(2690, true), 2600, 'at least: never more than what was counted')
})
