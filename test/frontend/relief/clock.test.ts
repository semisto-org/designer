import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clockIn, hoursIn, hoursOf } from '../../../app/frontend/relief/clock.ts'

test('hours read as in the rest of the app, in each language', () => {
  assert.deepEqual([375, 360, 0].map((minutes) => hoursIn('fr-BE', minutes)), ['6 h 15', '6 h', '0 h'])
  assert.deepEqual([615, 600].map((minutes) => hoursIn('nl-BE', minutes)), ['10 u 15', '10 u'])
  assert.equal(hoursIn('fr-BE', 60, true), '1 h 00')
  assert.deepEqual([clockIn('fr-BE', 845), clockIn('nl-BE', 845)], ['14 h 05', '14.05 u'])
  assert.deepEqual([hoursOf('fr-BE', '1,5'), hoursOf('nl-BE', '1,5')], ['1,5 h', '1,5 u'])
})
