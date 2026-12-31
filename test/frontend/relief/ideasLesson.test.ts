import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lessons, type Facts } from '../../../app/frontend/relief/ideas/lesson.ts'
import { arrow, howMany, plantsAnd, sideOf } from '../../../app/frontend/relief/ideas/marks.ts'
import type { Differences } from '../../../app/frontend/relief/ideas/pair.ts'
import type { PlacePair } from '../../../app/frontend/relief/ideas/places.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

const place = (name: string, only = false): PlacePair => {
  const one = { key: name, id: 1, kind: 'zone', name, geometry: { type: 'Point' as const, coordinates: [4.9, 50.3] } }
  return { key: name, kind: 'zone', name, first: one, second: only ? null : one }
}
const day = (bed: number, terrace = 12) => ({ summer: { Potager: bed, 'La terrasse': terrace }, winter: { Potager: 5, 'La terrasse': 5 } })
const facts = (more: Partial<Facts> = {}): Facts => ({
  same: false, places: [place('Potager'), place('La terrasse')], hours: [{ 5: day(10), 15: day(9), 30: day(8) }, { 5: day(10), 15: day(9), 30: day(8) }],
  held: [20, 20], before: [0, 0], ponds: [null, null], reach: [null, null], garden: null, plants: [100, 100], ...more,
})

test('nothing said that was not counted, nor what makes no difference', () => {
  assert.deepEqual(lessons(facts()), [])
  assert.deepEqual(lessons(facts({ hours: [{}, {}], held: [null, 20], plants: [null, 3] })), [])
  assert.deepEqual(lessons(facts({ same: true, plants: [1, 2] })), [{ is: 'same' }])
})

test('the sun: the widest gap, at the year it shows, and what it means for vegetables', () => {
  const [sun] = lessons(facts({ hours: [{ 5: day(10), 15: day(7.5), 30: day(5) }, { 5: day(10), 15: day(9), 30: day(8.5) }] }))
  assert.ok(sun.is === 'sun')
  assert.deepEqual([sun.more, sun.year, sun.day, sun.hours, sun.grows, sun.short, sun.place.name], [1, 30, 'summer', 3.5, true, true, 'Potager'])
  // A gap that is there from the start does not come with the trees; a terrace is no bed of vegetables.
  const [other] = lessons(facts({ hours: [{ 5: day(10, 9), 15: day(9, 5) }, { 5: day(10, 12), 15: day(9, 8.5) }] }))
  assert.ok(other.is === 'sun')
  assert.deepEqual([other.grows, other.short, other.place.name], [false, false, 'La terrasse'])
  // A place one of the two does not have is not compared.
  assert.deepEqual(lessons(facts({ places: [place('Potager', true)], hours: [{ 15: day(4) }, { 15: day(9) }] })), [])
})

test('the water: down to the garden by itself, or only higher; what is kept; ponds already full', () => {
  const garden = { name: 'Potager', altitude: 100 }
  assert.deepEqual(lessons(facts({ ponds: [103, 98], garden })), [{ is: 'falls', idea: 0, metres: 3, garden: 'Potager', reach: null }])
  assert.deepEqual(lessons(facts({ ponds: [96, 98.5], garden })), [{ is: 'higher', idea: 1, metres: 2.5, reach: null }])
  // The land that feeds each is said when both are known, the higher one first.
  assert.deepEqual(lessons(facts({ ponds: [96, 98.5], reach: [4300, 1700], garden })), [{ is: 'higher', idea: 1, metres: 2.5, reach: { its: 1700, other: 4300 } }])
  assert.deepEqual(lessons(facts({ ponds: [96, 98.5], reach: [4300, null], garden })), [{ is: 'higher', idea: 1, metres: 2.5, reach: null }])
  assert.deepEqual(lessons(facts({ ponds: [100, 100.4], garden })), [])
  assert.deepEqual(lessons(facts({ held: [20, 26] })), [{ is: 'held', more: 1, m3: 6 }])
  assert.deepEqual(lessons(facts({ before: [70, 40] })), [{ is: 'full', fed: null }])
  // Full, they keep as little one as the other: what tells them apart is the land that feeds each.
  assert.deepEqual(lessons(facts({ before: [70, 40], reach: [1700, 4300] })), [{ is: 'full', fed: [1700, 4300] }])
  // Not said twice.
  assert.deepEqual(lessons(facts({ ponds: [96, 98.5], before: [70, 40], reach: [1700, 4300] })), [{ is: 'higher', idea: 1, metres: 2.5, reach: { its: 4300, other: 1700 } }, { is: 'full', fed: null }])
  assert.deepEqual(lessons(facts({ plants: [100, 37] })), [{ is: 'fewer', idea: 1, plants: 63 }])
})

const feature = (id: number, layer = 'plants', kind = 'plant') => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { id, layer, kind } }) as unknown as MapFeature

test('each idea sees the differences from its side', () => {
  const [a, b, c, d, e] = [feature(1), feature(2, 'water', 'pond'), feature(3), feature(4), feature(5)]
  const differ: Differences = { first: [a], second: [b], moves: [{ pairs: [{ first: c, second: d }], metres: 12 }], changed: [{ first: e, second: e }], same: [] }
  assert.equal(howMany(differ), 4)
  const [one, two] = [sideOf(differ, 'first'), sideOf(differ, 'second')]
  assert.deepEqual([one.own, one.missing, one.moves[0].here, one.moves[0].there], [[a], [b], [c], [d]])
  assert.deepEqual([two.own, two.missing, two.moves[0].here, two.moves[0].there], [[b], [a], [d], [c]])
  assert.deepEqual(plantsAnd([a, b]), { plants: 1, things: [b] })
})

test('an arrow goes from there to here, and a small step has none', () => {
  const [shaft, head] = arrow({ x: 0, y: 0 }, { x: 10, y: 0 })
  assert.deepEqual(shaft, [{ x: 0, y: 0 }, { x: 10, y: 0 }])
  assert.deepEqual(head[1], { x: 10, y: 0 })
  assert.ok(head[0].x < 10 && head[2].x < 10 && Math.sign(head[0].y) === -Math.sign(head[2].y))
  assert.deepEqual(arrow({ x: 0, y: 0 }, { x: 1, y: 1 }), [])
})
