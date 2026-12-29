import assert from 'node:assert/strict'
import { test } from 'node:test'
import { distance, offset, travel, type LngLat } from '../../../app/frontend/relief/fieldDay/geodesy.ts'
import { changeOf, knownLevels, NOTHING, remembered } from '../../../app/frontend/relief/fieldDay/seen.ts'
import { Return } from '../../../app/frontend/relief/fieldDay/returns.ts'
import type { Staking } from '../../../app/frontend/relief/fieldDay/types.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

const O: LngLat = [4.85, 50.46]
const at = (x: number, y: number) => travel(O, x, y)
// The ground goes down to the north by 5 %.
const fall = (): [number, number] => [0, 0.05]
const level = (p: LngLat) => 200 - offset(O, p)[1] * 0.05
const path = [0, 5, 10, 15, 20].map((x) => at(x, 0))
const swale = (extra: Partial<Staking> = {}): Staking => ({
  features: [{ id: 7, kind: 'swale', layer: 'water', planned: true, lockVersion: 3 }], label: 'Baissière', shape: 'line', spacing: 5, spacings: [5], rounded: false,
  stakes: path.map(([lng, lat], i) => ({ n: i + 1, lng, lat, along: i * 5, ground: i * 5, level: 0 })),
  fixed: { a: { key: '1:0', featureId: 1, kind: 'building', label: 'A', lng: 0, lat: 0 }, b: { key: '2', featureId: 2, kind: 'existing_tree', label: 'B', lng: 0, lat: 0 } },
  candidates: [], levelLine: true, kept: true, changed: false, takenOn: '2027-01-02', ...extra,
})

test('nothing seen, nothing changes', () => {
  const change = changeOf(swale(), path, NOTHING, fall, level)
  assert.equal(change.line, null)
  assert.ok(change.to.every((spot) => spot === null))
})

test('a stake measured 10 cm too high goes 2 m down the slope, only when one asks for it', () => {
  const seen = { ...NOTHING, levels: { 2: 0.1, 3: 0.01 } }
  assert.equal(changeOf(swale(), path, seen, fall, level).line, null)
  const change = changeOf(swale(), path, { ...seen, follow: true }, fall, level)
  assert.deepEqual(change.levelled.map(({ n, down }) => [n, down]), [[3, true]])
  const [dx, dy] = offset(path[2], change.to[2]!)
  assert.ok(Math.abs(dx) < 0.01 && Math.abs(dy - 2) < 0.01)
  assert.equal(change.to[3], null)
  assert.ok(change.length!.after > change.length!.before)
  // Measured, it was 10 cm off; moved, the line is level again but for the last centimetre.
  assert.ok(Math.abs(change.drop!.before - 0.1) < 1e-9)
  assert.ok(Math.abs(change.drop!.after - 0.01) < 1e-9)
})

test('on ground too flat to say where the level passes, the stake stays and it is said', () => {
  const change = changeOf(swale(), path, { ...NOTHING, follow: true, levels: { 1: 0.08 } }, () => [0, 0.002], level)
  assert.deepEqual(change.stubborn, [2])
  assert.equal(change.line, null)
})

test('a stake that stands elsewhere takes the line with it, and the element remembers both', () => {
  const there = at(10, 1.2)
  const seen = { ...NOTHING, moved: { 2: there }, levels: { 1: 0.04 } }
  const change = changeOf(swale(), path, seen, fall, level)
  assert.ok(change.line!.some((p) => distance(p, there) < 0.01))
  assert.ok(Math.abs(change.drop!.after - 0.1) < 0.001, String(change.drop!.after))
  const kept = remembered(swale(), seen, change, '2027-01-03') as { on: string; fixed: string[]; stakes: LngLat[]; seen: unknown }
  assert.equal(kept.on, '2027-01-02')
  assert.deepEqual(kept.fixed, ['1:0', '2'])
  assert.ok(distance(kept.stakes[2], there) < 0.002)
  assert.deepEqual(kept.seen, { on: '2027-01-03', levels: { 2: 0.04 }, moved: [3] })
})

test('the plants of a row move one by one, no line is drawn', () => {
  const change = changeOf(swale({ shape: 'points', levelLine: false }), path, { ...NOTHING, moved: { 0: at(-0.5, 0) } }, fall, level)
  assert.equal(change.line, null)
  assert.ok(change.to[0] && !change.to[1])
})

test('a stake dragged down the slope says the level it now stands at', () => {
  const change = changeOf(swale(), path, { ...NOTHING, moved: { 2: at(10, 9.2) } }, fall, level)
  assert.ok(Math.abs(change.stands[2]!.m + 0.46) < 0.002, String(change.stands[2]!.m))
  assert.equal(change.stands[2]!.how, 'relief')
  assert.equal(change.stands[1]!.m, 0)
  // Left there, the swale no longer spreads its water: it is said, with where it will run to.
  assert.ok(Math.abs(change.offLevel!.m - 0.46) < 0.002)
  assert.equal(change.offLevel!.low, 3)
})

test('a line measured level, or off by what an A-frame cannot tell, is not said to be off', () => {
  assert.equal(changeOf(swale(), path, { ...NOTHING, levels: { 1: 0.01, 2: -0.01 } }, fall, level).offLevel, null)
  assert.equal(changeOf(swale(), path, { ...NOTHING, levels: { 2: 0.12 } }, fall, level).offLevel!.low, 1)
  assert.equal(changeOf(swale(), path, { ...NOTHING, follow: true, levels: { 2: 0.12 } }, fall, level).offLevel, null)
  assert.equal(changeOf(swale({ levelLine: false }), path, { ...NOTHING, levels: { 2: 0.12 } }, fall, level).offLevel, null)
})

test('a level measured is kept when the stake then goes to the level, and shown as put right', () => {
  const seen = { ...NOTHING, follow: true, levels: { 2: 0.1 } }
  const kept = remembered(swale(), seen, changeOf(swale(), path, seen, fall, level), '2027-01-03').seen as Staking['seen']
  assert.deepEqual(kept, { on: '2027-01-03', levels: { 3: 0.1 }, levelled: [3], moved: [3] })
  assert.deepEqual(knownLevels(swale({ seen: kept }))[2], { m: 0, how: 'level' })
  // Another day, another stake: what was known of the first stays.
  const later = { ...NOTHING, levels: { 1: 0.03 } }
  const again = swale({ seen: kept })
  assert.deepEqual(remembered(again, later, changeOf(again, path, later, fall, level), '2027-02-01').seen, { on: '2027-02-01', levels: { 2: 0.03, 3: 0.1 }, levelled: [3], moved: [3] })
})

test('a stake of the second page moves the whole line, and the other pages keep their day', () => {
  const whole = Array.from({ length: 9 }, (_, i) => at(i * 5, 0))
  const page = swale({ stakes: whole.slice(4).map(([lng, lat], i) => ({ n: i + 5, lng, lat, along: i * 5, ground: i * 5, level: 0 })), part: { n: 2, of: 2, from: 5, to: 9, total: 9, length: 20, ground: 20, whole } })
  const seen = { ...NOTHING, moved: { 1: at(25, 1) } }
  const change = changeOf(page, whole, seen, fall, level)
  assert.ok(change.line!.some((p) => distance(p, at(25, 1)) < 0.01))
  assert.ok(change.line!.some((p) => distance(p, whole[0]) < 0.01), 'the first page is still there')
  const kept = remembered(page, seen, change, '2027-01-03', { parts: { 1: { on: '2026-12-26', fixed: ['1:0', '2'] } } }) as { stakes: LngLat[]; parts: Record<string, { on: string }>; seen: Staking['seen'] }
  assert.equal(kept.stakes.length, 9)
  assert.ok(distance(kept.stakes[5], at(25, 1)) < 0.002)
  assert.deepEqual([kept.parts[1].on, kept.parts[2].on], ['2026-12-26', '2027-01-02'])
  assert.deepEqual(kept.seen!.moved, [6])
})

const feature = (id: number, geometry: unknown, properties: Record<string, unknown> = {}) => ({ type: 'Feature', id, geometry, properties: { id, kind: 'swale', ...properties } }) as unknown as MapFeature

test('what a return ticked goes back with « Annuler », and comes again with « Rétablir »', async () => {
  const [before, after] = [feature(7, { type: 'LineString', coordinates: path }), feature(7, { type: 'LineString', coordinates: path.slice(1) }, { staking: { spacing: 5, on: '2027-01-02' } })]
  const note = feature(9, { type: 'Point', coordinates: path[0] }, { kind: 'note_point', name: 'Piquet 1', notes: 'Une flaque' })
  const told: Array<[number, boolean]> = []
  const made = new Return({ changed: [[before, after]], notes: [note], ticks: [{ taskId: 3, done: true }] }, async ({ taskId, done }) => { told.push([taskId, done]) })
  assert.equal(await made.follow([after, note]), false, 'as it was left')
  assert.equal(await made.follow([before, note]), false, 'halfway')
  assert.equal(await made.follow([before]), true)
  assert.equal(await made.follow([before]), false, 'once')
  // The server gives the keys in its own order, and a note made again has another number.
  const again = [feature(7, after.geometry, { staking: { on: '2027-01-02', spacing: 5 } }), feature(12, note.geometry, { kind: 'note_point', name: 'Piquet 1', notes: 'Une flaque' })]
  assert.equal(await made.follow(again), true)
  assert.deepEqual(told, [[3, false], [3, true]])
})
