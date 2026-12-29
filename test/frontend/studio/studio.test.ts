import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chosenInterface, chosenLevel, framing, handsLayout } from '../../../app/frontend/map/studio/interface.ts'
import { exposureOf, fits, hoursOfSun, rankPlants, type Spot } from '../../../app/frontend/map/studio/spot.ts'
import { alongArc, clockParts, daylight, heldSun, minuteAt } from '../../../app/frontend/map/studio/sun.ts'

process.env.TZ = 'Europe/Brussels'
const YVOIR: [number, number] = [4.88, 50.33]

test('the address wins, then what the browser remembers, then only admins meet the studio', () => {
  assert.equal(chosenInterface('classic', 'studio', true), 'classic')
  assert.equal(chosenInterface('studio', null, false), 'studio')
  assert.equal(chosenInterface('nonsense', 'studio', false), 'studio')
  assert.equal(chosenInterface(null, null, true), 'studio')
  assert.equal(chosenInterface(null, null, false), 'classic')
})

test('a map opens on Simple, a professional one on the workshop, until one chooses', () => {
  assert.equal(chosenLevel(null, false), 'simple')
  assert.equal(chosenLevel(null, true), 'workshop')
  assert.equal(chosenLevel('simple', true), 'simple')
  assert.equal(chosenLevel('gone', false), 'simple')
})

test('the crate stands on one line on a laptop, above the rest on an upright tablet, small on a low page', () => {
  assert.equal(handsLayout(1280, 720), 'row')
  assert.equal(handsLayout(820, 1180), 'stacked')
  assert.equal(handsLayout(1024, 640), 'tight')
})

test('framing always leaves the parcel a third of the page, whatever is open', () => {
  for (const [width, height] of [[1440, 900], [1280, 640], [820, 1180], [768, 600]]) {
    for (const left of [0, 340]) for (const foot of [90, 170, 380]) {
      const pad = framing({ width, height, left, right: 0, foot, skyBelow: width < 900 })
      assert.ok(pad.left + pad.right <= width * 0.67 && pad.top + pad.bottom <= height * 0.63, `${width}x${height}, sheet ${left}, foot ${foot}`)
    }
  }
})

test('days are long in June and short in December, and the sun stands in the south at noon', () => {
  const june = daylight('june', 2026, YVOIR)!
  const december = daylight('december', 2026, YVOIR)!
  assert.ok(june.set - june.rise > 15 * 60 && december.set - december.rise < 9 * 60)
  assert.ok(heldSun('june', 13 * 60 + 40, 2026, YVOIR).altitude > heldSun('december', 12 * 60 + 40, 2026, YVOIR).altitude)
  assert.equal(daylight('june', 2026, [20, 75]), null)
})

test('a place on the arc is a quarter of an hour, inside the day', () => {
  const day = { rise: 330, set: 1320 }
  assert.equal(alongArc(330, day), 0)
  assert.equal(alongArc(2000, day), 1)
  assert.equal(minuteAt(0.5, day) % 15, 0)
  assert.equal(minuteAt(-1, day), 330)
  assert.deepEqual(clockParts(555), { hours: 9, minutes: '15' })
  assert.deepEqual(clockParts(840), { hours: 14, minutes: null })
})

test('hours of sun follow what shades the spot', () => {
  const open = hoursOfSun('june', 2026, YVOIR, () => false)
  assert.ok(open >= 14 && open <= 17)
  assert.equal(hoursOfSun('june', 2026, YVOIR, () => true), 0)
  assert.deepEqual([exposureOf(9), exposureOf(5), exposureOf(1)], ['sun', 'partial-shade', 'shade'])
})

test('what fits the spot and likes its light comes first, one\'s own palette before the rest', () => {
  const spot: Spot = { june: 9, december: 3, room: 3 }
  const plants = [
    { name: 'walnut', crownM: 12, exposures: ['sun'] },
    { name: 'hazel', crownM: 4, exposures: ['shade'] },
    { name: 'apple', crownM: 5, exposures: ['sun'] },
    { name: 'pear', crownM: 5, exposures: ['sun'] },
  ]
  assert.deepEqual(rankPlants(plants, spot, (p) => p, (p) => p.name === 'pear').map((p) => p.name), ['pear', 'apple', 'hazel', 'walnut'])
  assert.ok(fits({ crownM: 40 }, { ...spot, room: null }))
})
