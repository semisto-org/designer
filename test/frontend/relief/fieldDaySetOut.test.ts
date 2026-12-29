import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { distance, offset, travel, type LngLat } from '../../../app/frontend/relief/fieldDay/geodesy.ts'
import { chainage, downTo, foot, setOut, through } from '../../../app/frontend/relief/fieldDay/setOut.ts'

const near = (a: number, b: number, by: number, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} ≠ ${b} (± ${by})`)
const O: LngLat = [4.85, 50.46]
const at = (x: number, y: number) => travel(O, x, y)

test('the distances of the browser are those PostGIS gives on ::geography', () => {
  const known = JSON.parse(readFileSync(new URL('../../fixtures/files/field_day_distances.json', import.meta.url), 'utf8')) as Array<{ from: LngLat; to: LngLat; m: number }>
  assert.ok(known.length >= 20)
  for (const { from, to, m } of known) near(distance(from, to), m, 0.001)
})

test('going so many metres and measuring the way gives the same metres', () => {
  const [dx, dy] = offset(O, at(37.2, -81.4))
  near(dx, 37.2, 1e-4)
  near(dy, -81.4, 1e-4)
})

test('two tapes put a stake back where it was measured, on its own side', () => {
  const [a, b] = [at(0, 0), at(24, 5)]
  for (const spot of [at(12, 19), at(12, -14), at(-6, 3)]) {
    const found = setOut(a, b, distance(a, spot), distance(b, spot), spot)
    assert.ok('at' in found)
    near(distance(found.at, spot), 0, 0.002)
  }
})

test('two tapes that cannot meet say by how much', () => {
  const short = setOut(at(0, 0), at(20, 0), 8, 9, at(10, 5))
  assert.ok('short' in short)
  near(short.short, 3, 0.001)
  const over = setOut(at(0, 0), at(20, 0), 40, 9, at(10, 5))
  assert.ok('over' in over)
  near(over.over, 11, 0.001)
})

test('a stake 12 cm too high on a 6 % slope goes 2 m down', () => {
  const by = downTo(0.12, [0, -0.06])!
  near(by[0], 0, 1e-9)
  near(by[1], -2, 1e-9)
  // Too low: up again. On the flat, or too far, nobody knows.
  near(downTo(-0.06, [0.06, 0])![0], -1, 1e-9)
  assert.equal(downTo(0.12, [0.001, 0.002]), null)
  assert.equal(downTo(0.9, [0.02, 0]), null)
})

test('a line goes through the stake that moved, and is left alone beyond its neighbours', () => {
  const path = [at(0, 0), at(10, 0), at(20, 1), at(30, 1)]
  const stakes = [at(0, 0), at(10, 0), at(20, 1), at(30, 1)]
  const moved = at(10, -1.5)
  const line = through(path, stakes, [null, moved, null, null])
  const chain = chainage(line)
  near(foot(line, chain, moved)[0], 0, 0.002, 'the moved stake')
  for (const i of [0, 2, 3]) near(foot(line, chain, stakes[i])[0], 0, 0.002, `stake ${i + 1}`)
  assert.deepEqual(line[0].map((v) => v.toFixed(8)), path[0].map((v) => v.toFixed(8)))
  // Halfway between a stake that moved and one that did not, half the way.
  const middle = foot(line, chain, at(5, -0.75))[0]
  near(middle, 0, 0.05, 'halfway')
  // No point turns back.
  const xs = line.map((p) => offset(O, p)[0])
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] > xs[i - 1])
  assert.ok(line.length < 40, `${line.length} points`)
})

test('the ends of a line move with their stake', () => {
  const path = [at(0, 0), at(10, 0), at(20, 0)]
  const line = through(path, path, [at(-1, 1), null, at(21, 2)])
  near(distance(line[0], at(-1, 1)), 0, 0.002)
  near(distance(line[line.length - 1], at(21, 2)), 0, 0.002)
})

test('a shelter keeps straight sides, a pond stays closed', () => {
  const square = [at(0, 0), at(4, 0), at(4, 3), at(0, 3), at(0, 0)]
  const shelter = through(square, square.slice(0, 4), [null, null, at(4.5, 3.2), null], { closed: true, square: true })
  assert.equal(shelter.length, 5)
  assert.deepEqual(shelter[0], shelter[4])
  near(distance(shelter[2], at(4.5, 3.2)), 0, 0.002)

  const round = Array.from({ length: 24 }, (_, i) => at(6 * Math.cos((i / 24) * 2 * Math.PI), 4 * Math.sin((i / 24) * 2 * Math.PI)))
  const ring = [...round, round[0]]
  // Its stakes begin at the lowest rim, not where the outline was begun.
  const stakes = [18, 0, 6, 12].map((i) => round[i])
  const pond = through(ring, stakes, [at(0, -5), null, null, null], { closed: true })
  assert.deepEqual(pond[0], pond[pond.length - 1])
  const chain = chainage(pond)
  near(foot(pond, chain, at(0, -5))[0], 0, 0.002)
  for (const i of [1, 2, 3]) near(foot(pond, chain, stakes[i])[0], 0, 0.002, `stake ${i + 1}`)
  assert.ok(chain[chain.length - 1] > chainage(ring).at(-1)!)
})

test('nothing moved, nothing changes', () => {
  const path = [at(0, 0), at(10, 2), at(20, 0)]
  assert.deepEqual(through(path, path, [null, null, null]), path)
})
