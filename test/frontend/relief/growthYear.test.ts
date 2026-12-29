import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runningMonth, wholeYear } from '../../../app/frontend/relief/growthYear.ts'

test('the page is told a whole year: the nearest once at rest, the one it is in while the years run', () => {
  assert.equal(wholeYear(14.6, false), 15)
  assert.equal(wholeYear(14.6, true), 14)
  // A running year reached by additions, a hair under the round number.
  assert.equal(wholeYear(14.9995, true), 15)
})

test('a running year goes through its twelve months, from winter to winter', () => {
  assert.equal(runningMonth(7), 1)
  assert.equal(runningMonth(7.5), 7)
  assert.ok(runningMonth(7.999) < 13)
})
