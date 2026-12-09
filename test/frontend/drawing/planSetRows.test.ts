import { test } from 'node:test'
import assert from 'node:assert/strict'
import { framesBounds, insideArea, plantsOutside, summaryRows } from '../../../app/frontend/map/drawing/planSetRows.ts'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const plant = (id: number, at: [number, number]): any => ({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { id, layer: 'plants', kind: 'plant', status: 'active' } })
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const zone: any = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] }, properties: { id: 50, layer: 'drawings', kind: 'zone', name: 'A1' } }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const row = (featureId: number, number: number): any => ({ featureId, number, speciesId: null, name: `P${number}`, variety: null, latinName: null, strata: null, planted: false, plantedYear: null, training: null, graftForm: null, zone: null })

test('a view narrowed to a zone leaves out the plants outside it, and those in its holes', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const shed: any = { type: 'Feature', geometry: { type: 'Point', coordinates: [20, 20] }, properties: { id: 4, layer: 'structures', kind: 'shed' } }
  const features = [plant(1, [1, 1]), plant(2, [5, 5]), plant(3, [12, 2]), shed]
  assert.deepEqual(plantsOutside(features, zone), [2, 3])
  assert.deepEqual(plantsOutside(features, null), [])
  assert.equal(insideArea([1, 1], zone.geometry), true)
})

test('the summary list holds each plant once, with the views that show it', () => {
  const rows = summaryRows([[row(10, 3), row(11, 7)], [row(11, 7), row(12, 1)], [row(10, 3)]])
  assert.deepEqual(rows.map((r) => [r.number, r.views]), [[1, [2]], [3, [1, 3]], [7, [1, 2]]])
})

test('the key map covers every frame', () => {
  const frame = (x: number, y: number) => ({ type: 'Polygon' as const, coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]] })
  assert.deepEqual(framesBounds([frame(0, 0), frame(3, -2)]), [0, -2, 4, 1])
  assert.equal(framesBounds([]), null)
})
