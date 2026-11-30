import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hedgeAge, hedgeBand, hedgeShadow, hedgeSizeAtMoment } from '../../../app/frontend/map/time/hedges.ts'
import { hedgeGrowth } from '../../../app/frontend/relief/hedges.ts'
import type { Timeline } from '../../../app/frontend/map/time/moment.ts'

const line: Timeline = { today: '2026-12-01', arrival: '2025-06-01', nextSeason: '2026-12-01', origin: '2026-12-01' }
const hedge: [number, number][] = [[4.9, 50.34], [4.9002, 50.34]]

test('a planned hedge is not there on arrival, drawn grown today, growing from the next planting season', () => {
  assert.equal(hedgeAge({ planned: true }, 'arrival', line), null)
  assert.equal(hedgeAge({ planned: true }, 'today', line), 'adult')
  assert.ok(Math.abs((hedgeAge({ planned: true }, 'year5', line) as number) - 5) < 0.01)
  // Planted on 1 December 2024: two years old today.
  assert.ok(Math.abs((hedgeAge({ built_on: '2024-12-01' }, 'today', line) as number) - 2) < 0.01)
  assert.equal(hedgeAge({}, 'year15', line), 'adult')
})

test('its band widens with the years, its shade stretches north in December', () => {
  const growth = hedgeGrowth('hedge', {})!
  const at5 = hedgeSizeAtMoment({ planned: true }, growth, 'year5', line)!
  const at30 = hedgeSizeAtMoment({ planned: true }, growth, 'year30', line)!
  assert.ok(at5.width < at30.width)
  assert.equal(hedgeBand(hedge, at30.width).length, 1)
  const north = (rings: [number, number][][]) => Math.max(...rings.flat().map(([, lat]) => lat))
  assert.ok(north(hedgeShadow(hedge, at30, 'december')) > north(hedgeShadow(hedge, at30, 'june')))
  assert.deepEqual(hedgeShadow(hedge, { height: 0.5, width: 0.4 }, 'june'), [])
})
