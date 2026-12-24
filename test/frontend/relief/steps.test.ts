import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withoutSteps } from '../../../app/frontend/relief/steps.ts'

const cols = 60
const rows = 60
const grid = (height: (c: number, r: number) => number) => Float32Array.from({ length: cols * rows }, (_, i) => height(i % cols, Math.floor(i / cols)))

test('a relief repeated over 3 × 5 cells becomes a slope again', () => {
  const stepped = grid((c, r) => 100 + Math.floor(c / 3) * 3 * 0.1 + Math.floor(r / 5) * 5 * 0.2)
  const levelled = withoutSteps(stepped, cols, rows)
  for (let r = 20; r < 40; r++) {
    const rise = levelled[(r + 1) * cols + 30] - levelled[r * cols + 30]
    assert.ok(Math.abs(rise - 0.2) < 0.06, `row ${r}: ${rise}`)
  }
})

test('a relief without steps is left alone, even a plain slope level one way', () => {
  const facingEast = grid((c) => 100 + c * 0.05)
  assert.equal(withoutSteps(facingEast, cols, rows), facingEast)
  const rough = grid((c, r) => 100 + Math.sin(c) + Math.cos(r * 1.3))
  assert.equal(withoutSteps(rough, cols, rows), rough)
})
