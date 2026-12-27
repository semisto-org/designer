import assert from 'node:assert/strict'
import test from 'node:test'
import { compactAfter, crownsMeeting, defaultTab, monthAdvice, monthRuns, monthSpans, plantsAround, runStarts, tabAfter, windSummary } from '../../../app/frontend/map/plants/panel/logic.ts'

const none = { flowering: [], pruning: [], harvest: [] }
const advice = (over: object) => monthAdvice({ month: 7, survival: null, woody: true, winters: 5, months: none, ...over })

test('the panel opens on the question the plant raises: how it does, where it stands, who it is', () => {
  assert.equal(defaultTab({ draft: false, planted: true, known: true }), 'follow')
  assert.equal(defaultTab({ draft: false, planted: false, known: true }), 'place')
  assert.equal(defaultTab({ draft: true, planted: true, known: true }), 'place')
  assert.equal(defaultTab({ draft: false, planted: true, known: false }), 'sheet')
})

test('arrows go round the tabs, other keys do nothing', () => {
  assert.equal(tabAfter('sheet', 'ArrowRight'), 'follow')
  assert.equal(tabAfter('follow', 'ArrowLeft'), 'sheet')
  assert.equal(tabAfter('place', 'Home'), 'follow')
  assert.equal(tabAfter('place', 'a'), null)
})

test('the head shrinks on a long page only, and does not flicker between the two sizes', () => {
  assert.equal(compactAfter(false, 100, 600), true)
  assert.equal(compactAfter(true, 40, 600), true)
  assert.equal(compactAfter(true, 0, 600), false)
  assert.equal(compactAfter(false, 100, 120), false)
})

test('the plants before and after follow the numbers and go round', () => {
  const plants = [{ id: 9, number: 3 }, { id: 4, number: 1 }, { id: 7, number: 2 }, { id: 8, number: null }]
  assert.deepEqual(plantsAround(4, plants), { previous: 8, next: 7 })
  assert.deepEqual(plantsAround(9, plants), { previous: 7, next: 8 })
  assert.equal(plantsAround(4, [plants[1]]), null)
  assert.equal(plantsAround(99, plants), null)
})

test('what was seen last comes before the calendar, the calendar before the season', () => {
  const months = { flowering: [4], pruning: [1, 2], harvest: [7, 8] }
  assert.deepEqual(advice({ survival: 'dead', months }), { keys: ['dead'], next: null })
  assert.deepEqual(advice({ survival: 'struggling', months }).keys, ['struggling_woody', 'harvest'])
  assert.deepEqual(advice({ months }), { keys: ['harvest'], next: { event: 'pruning', month: 1 } })
  assert.deepEqual(advice({ winters: 1 }).keys, ['summer_young'])
  assert.deepEqual(advice({ month: 12 }), { keys: ['winter'], next: null })
})

test('a plant in trouble in winter is seen again when the leaves come out', () => {
  assert.deepEqual(advice({ month: 12, survival: 'struggling', woody: false }), { keys: ['struggling_low'], next: { event: 'leafing', month: 4 } })
})

test('a run of months over New Year is one season, said as one and drawn in two bars', () => {
  assert.deepEqual(monthRuns([12, 1, 2, 6]), [{ from: 6, to: 6 }, { from: 12, to: 2 }])
  assert.deepEqual(runStarts([12, 1, 2]), [12])
  assert.deepEqual(monthSpans([12, 1, 2]), [{ from: 1, to: 2 }, { from: 12, to: 12 }])
})

test('crowns that touch are neighbours; a low plant under a tall crown is a layer, not one', () => {
  const me = { id: 1, x: 0, y: 0, radius: 2, height: 6 }
  assert.deepEqual(crownsMeeting(me, [
    { id: 2, x: 5, y: 0, radius: 2.8, height: 5 },
    { id: 3, x: 1, y: 0, radius: 0.5, height: 0.8 },
    { id: 4, x: 0, y: 3, radius: 2, height: 8 },
    { id: 5, x: 20, y: 0, radius: 2, height: 6 },
  ]).map((o) => o.id), [4, 2])
})

test('the winds in one line: sheltered, exposed or both, the cold one named', () => {
  assert.equal(windSummary([]), 'none')
  assert.equal(windSummary([{ type: 'wind', sheltered: true }]), 'sheltered')
  assert.equal(windSummary([{ type: 'wind', sheltered: true }, { type: 'cold_wind', sheltered: false }]), 'mixed_cold')
  assert.equal(windSummary([{ type: 'wind', sheltered: false }]), 'exposed')
})
