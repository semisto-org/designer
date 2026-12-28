// Some services answer a fine grid with coarser steps: the IGN's altimetry
// API repeats each height over about 3 × 5 m. Read as is, a slope looks like
// a staircase, twice as steep as it is on its risers. Same measure and same
// remedy as Relief::Contour#plateau_smoothing and Relief::Heights#level_at.
import { boxBlur } from './station.ts'

/** The mean run of equal heights that counts as a plateau, and the widest mean allowed (cells). */
const PLATEAU_CELLS = 2
const MAX_RADIUS = 6

/** Mean number of cells in a row (or a column) that share the same height. */
function meanRun(heights: ArrayLike<number>, cols: number, rows: number, dc: number, dr: number): number {
  let pairs = 0
  let changes = 0
  for (let r = 0; r < rows - dr; r++) {
    for (let c = 0; c < cols - dc; c++) {
      pairs++
      if (heights[r * cols + c] !== heights[(r + dr) * cols + c + dc]) changes++
    }
  }
  return Math.min(pairs / Math.max(1, changes), 2 * MAX_RADIUS)
}

/** The relief with its steps turned back into slopes; the same array when it has none. */
export function withoutSteps(heights: Float32Array, cols: number, rows: number): Float32Array {
  const across = meanRun(heights, cols, rows, 1, 0)
  const down = meanRun(heights, cols, rows, 0, 1)
  // Both ways: a plain slope facing east is level from north to south, yet has no steps.
  if (Math.min(across, down) < PLATEAU_CELLS) return heights
  const [radiusCols, radiusRows] = [across, down].map((run) => Math.min(MAX_RADIUS, Math.ceil(run / 2)))
  return boxBlur(boxBlur(heights, cols, rows, radiusCols, radiusRows), cols, rows, radiusCols, radiusRows)
}
