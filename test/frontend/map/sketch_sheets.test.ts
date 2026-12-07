import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hiddenSketchIds, sheetOf, UNSHEETED } from '../../../app/frontend/map/ink/sheets.ts'

const sketch = (id: number, sheet?: number | null) => ({ properties: { id, kind: 'sketch', ...(sheet !== undefined ? { sketch_layer_id: sheet } : {}) } })

test('a sketch on no sheet belongs to UNSHEETED', () => {
  assert.equal(sheetOf({}), UNSHEETED)
  assert.equal(sheetOf({ sketch_layer_id: null }), UNSHEETED)
  assert.equal(sheetOf({ sketch_layer_id: '4' }), 4)
})

test('hiding a sheet hides its sketches, and UNSHEETED hides the earlier ones', () => {
  const features = [sketch(1, 4), sketch(2), sketch(3, 5), { properties: { id: 9, kind: 'note' } }]
  assert.deepEqual(hiddenSketchIds(features, [4]), [1])
  assert.deepEqual(hiddenSketchIds(features, [UNSHEETED]), [2])
  assert.deepEqual(hiddenSketchIds(features, []), [])
})
