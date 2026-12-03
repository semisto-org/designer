import assert from 'node:assert/strict'
import test from 'node:test'
import { parseDay } from '../../../app/frontend/time_entries/days.ts'

test('a day the server sends is read at noon, so no time zone moves it', () => {
  const day = parseDay('2026-12-02')
  assert.ok(day)
  assert.equal(day.getFullYear(), 2026)
  assert.equal(day.getMonth(), 11)
  assert.equal(day.getDate(), 2)
  assert.equal(parseDay('2026-12-02T08:00:00Z')?.getDate(), 2)
})

test('a day no browser can read gives null instead of an invalid date', () => {
  assert.equal(parseDay('202612-12-02'), null)
  assert.equal(parseDay('-0001-12-02'), null)
  assert.equal(parseDay(''), null)
  assert.equal(parseDay(null), null)
  assert.equal(parseDay(undefined), null)
})
