import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyDesigns, type Design } from '../../../app/frontend/relief/design.ts'
import { fineAt, refineGround } from '../../../app/frontend/relief/detail.ts'

const cols = 120
const rows = 90
// Falls 10 % to the south.
const slope = Float32Array.from({ length: cols * rows }, (_, i) => 50 - Math.floor(i / cols) * 0.1)
const swale: Design = { id: 's', type: 'swale', points: [{ x: 20, y: 40 }, { x: 80, y: 40 }], width: 1.5, depth: 0.6, berm: 0.4 }
const refine = (designs: Design[], factor = 3, budget?: Parameters<typeof refineGround>[3]) => {
  const { heights, footprints } = applyDesigns(slope, cols, rows, 1, designs)
  return refineGround({ base: slope, dug: heights, cols, rows, cell: 1, factor }, designs, footprints, budget)
}

test('no work, nothing to refine', () => {
  assert.equal(refine([]), null)
})

test('a swale keeps its real width and levels, whatever the mesh', () => {
  const fine = refine([swale])!
  assert.ok(fine)
  const at = (x: number, y: number) => fineAt(fine, fine.ground, x, y)!
  assert.ok(Math.abs(at(50, 40) - (46 - 0.6)) < 1e-3, 'the bottom of the trench')
  // Its walls lean over half a metre: halfway up at the designed edge.
  assert.ok(at(50, 40.5) < 45.7 && at(50, 41) > 46, 'as wide as designed')
  assert.ok(Math.abs(at(50, 41.5) - 46.4) < 1e-3, 'the berm, downhill')
  assert.ok(Math.abs(at(50, 38) - 46.2) < 1e-3, 'the slope uphill, untouched')
  assert.equal(fineAt(fine, fine.ground, 50, 5), null)
})

test('the finer mesh joins the relief where it ends', () => {
  const fine = refine([swale])!
  const { squares, squareCols, cuts, ids, weight, rank } = fine
  const side = cuts + 1
  let seam = 0
  squares.forEach((s, k) => {
    if (rank[s - squareCols] >= 0) return
    for (let i = 0; i < side; i++) { assert.equal(weight[ids[k * side * side + i]], 0); seam++ }
  })
  assert.ok(seam > 0)
  assert.ok(weight.some((w) => w === 1))
  // Neighbouring squares share their vertices.
  assert.ok(fine.x.length < squares.length * side * side * 0.95)
})

test('works that touch are dug in their order, far ones apart', () => {
  const mound: Design = { id: 'm', type: 'mound', height: 1, ring: [{ x: 45, y: 38 }, { x: 55, y: 38 }, { x: 55, y: 46 }, { x: 45, y: 46 }], profile: 'flat' }
  const far: Design = { id: 'p', type: 'pond', depth: 1, berm: 0.3, ring: [{ x: 95, y: 60 }, { x: 107, y: 60 }, { x: 107, y: 72 }, { x: 95, y: 72 }] }
  const fine = refine([swale, mound, far])!
  assert.ok(Math.abs(fineAt(fine, fine.ground, 50, 44)! - 46.6) < 1e-3, 'the mound over the slope')
  assert.ok(fineAt(fine, fine.ground, 101, 66)! < 43.2, 'the pond is dug')
})

test('the step grows with the budget spent, down to no finer mesh', () => {
  const full = refine([swale])!
  const small = refine([swale], 3, { vertices: 6000, window: 1_000_000 })!
  assert.ok(small.cuts < full.cuts)
  assert.ok(small.squares.length * small.cuts ** 2 <= 6000)
  assert.equal(refine([swale], 3, { vertices: 10, window: 1_000_000 }), null)
})
