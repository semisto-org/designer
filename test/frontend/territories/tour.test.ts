import { test } from 'node:test'
import assert from 'node:assert/strict'
import { directionsUrl, tourStops } from '../../../app/frontend/territories/tour.ts'
import type { ConfirmationEntry } from '../../../app/frontend/types/territories.ts'

const entry = (id: number, basin: string | null): ConfirmationEntry =>
  ({ id, kind: 'marker', title: `#${id}`, body: null, question: null, level: 'desk', basin, point: [4.7, 50.7], lockVersion: 0 })

test('tourStops keeps the order and groups consecutive entries of one sub-basin', () => {
  const stops = tourStops([entry(1, 'A'), entry(2, 'A'), entry(3, 'B'), entry(4, null)])
  assert.deepEqual(stops.map((s) => [s.basin, s.entries.map((e) => e.id)]), [['A', [1, 2]], ['B', [3]], [null, [4]]])
})

test('directionsUrl points OpenStreetMap at lat, lng', () => {
  assert.match(directionsUrl([4.7, 50.7]), /directions\?to=50\.7%2C4\.7/)
})
