import { test } from 'node:test'
import assert from 'node:assert/strict'
import { escapeText, foldLine, icsCalendar, monthRuns } from '../../../app/frontend/deliverables/calendarIcs.ts'

test('months gather into runs, December running into January', () => {
  assert.deepEqual(monthRuns([6, 7, 8, 11]), [{ start: 6, end: 8 }, { start: 11, end: 11 }])
  assert.deepEqual(monthRuns([1, 2, 12]), [{ start: 12, end: 2 }])
  assert.deepEqual(monthRuns([]), [])
  assert.deepEqual(monthRuns([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), [{ start: 1, end: 12 }])
})

test('text values are escaped and long lines folded', () => {
  assert.equal(escapeText('Pommier, poirier; a\\b\nfin'), 'Pommier\\, poirier\\; a\\\\b\\nfin')
  const folded = foldLine(`SUMMARY:${'é'.repeat(60)}`)
  for (const line of folded.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75)
  assert.equal(folded.split('\r\n ').join(''), `SUMMARY:${'é'.repeat(60)}`)
})

test('each event comes back every year on the first of its month', () => {
  const ics = icsCalendar([{ uid: 'a@terranova', title: 'Récolter : Abricotier', description: 'De juillet à août', month: 7 }], { year: 2027, name: 'Mon jardin', stamp: new Date(Date.UTC(2026, 11, 8, 10, 0, 0)) })
  assert.match(ics, /BEGIN:VCALENDAR\r\n/)
  assert.match(ics, /DTSTART;VALUE=DATE:20270701\r\n/)
  assert.match(ics, /DTEND;VALUE=DATE:20270702\r\n/)
  assert.match(ics, /RRULE:FREQ=YEARLY/)
  assert.match(ics, /DTSTAMP:20261208T100000Z/)
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'))
})
