import assert from 'node:assert/strict'
import { test } from 'node:test'
import { distance, offset, travel, type LngLat } from '../../../app/frontend/relief/fieldDay/geodesy.ts'
import { changeOf, NOTHING, remembered } from '../../../app/frontend/relief/fieldDay/seen.ts'
import type { Staking } from '../../../app/frontend/relief/fieldDay/types.ts'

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
