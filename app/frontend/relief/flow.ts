// Where the water of each cell goes: one definition, the server's
// (app/services/relief/flow_grid.rb, what `get_catchment` and an element's
// sheet read). Shared by the flow axes, the frost and the cold air
// (`analyzeDrainage` in hydro.ts) and by the land draining to a stroke
// (stroke/drain.ts), so that two screens never name two areas for one spot.
//
// A cell drains to its steepest lower neighbour (D8). A cell with no lower
// neighbour (a pit, a flat) drains along the priority flood (Barnes, Lehman &
// Mulla 2014) that fills the hollows from the borders, and so does the way
// out of that hollow, up to the cell it spills over. The flood alone is not
// enough: it hands a cell to the first neighbour reached, the lowest and not
// the steepest, and sends a plain slope off at 45 degrees.
//
// Both sides give the same receiver to every cell of the same ground: the two
// shared grounds below, and the 191 976 cells of the test bench. What can
// differ is the ground itself. The 3D reads it as the drawn works dig it (a
// pond, a swale, « creuser »), the server as it was measured; and where the
// relief has no data, the 3D closes the hole with its neighbours' mean while
// the server lets the water out.
// Pure, no import, tested in test/frontend/relief/flow.test.ts and hydro.test.ts.

/**
 * A minimal binary heap of cell indices keyed by Float64: the priority-flood
 * pops every cell of the grid, a sorted array would be quadratic.
 */
export class MinHeap {
  keys: Float64Array
  items: Int32Array
  size = 0

  constructor(capacity: number) {
    this.keys = new Float64Array(capacity)
    this.items = new Int32Array(capacity)
  }

  push(item: number, key: number) {
    let i = this.size++
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (this.keys[parent] <= key) break
      this.keys[i] = this.keys[parent]
      this.items[i] = this.items[parent]
      i = parent
    }
    this.keys[i] = key
    this.items[i] = item
  }

  pop(): number {
    const top = this.items[0]
    const last = --this.size
    if (last > 0) {
      const key = this.keys[last]
      const item = this.items[last]
      let i = 0
      for (;;) {
        let child = 2 * i + 1
        if (child >= last) break
        if (child + 1 < last && this.keys[child + 1] < this.keys[child]) child++
        if (this.keys[child] >= key) break
        this.keys[i] = this.keys[child]
        this.items[i] = this.items[child]
        i = child
      }
      this.keys[i] = key
      this.items[i] = item
    }
    return top
  }
}

export type Flow = {
  /** The downstream cell of each cell, -1 where the water leaves the relief. No loop, ever. */
  receiver: Int32Array
  /** Where each cell's own slope leads: on the way out of a hollow, back into it. It can loop with `receiver`. */
  own: Int32Array
  /** Cells from downstream to upstream: each receiver before its donors. */
  order: Int32Array
  /** Cells as the flood reached them: `filled` never goes down along it. */
  rising: Int32Array
  /** The relief with its hollows filled, a hair of slope kept on the flats. */
  filled: Float64Array
}

/** The slope kept on a filled flat (m from cell to cell): Relief::FlowGrid::EPSILON. */
const EPSILON = 1e-5
/** Cells worked between two looks at the clock. */
const SLICE = 8000

// The eight neighbours in the server's order: a tie goes to the same one.
const DC = [-1, -1, -1, 0, 0, 1, 1, 1]
const DR = [-1, 0, 1, -1, 1, -1, 0, 1]

/**
 * A height as it was measured. The relief comes in whole centimetres and is
 * kept in single precision, which moves it by a tenth of a millimetre at
 * 2 000 m: enough to turn a corner whose slope is nearly that of a side, or
 * the far end of a long flat, and to disagree with the server's double
 * precision. To the millimetre, both hold the very same number.
 */
export const measured = (height: number) => Math.round(height * 1000) / 1000

/** Works a relief out a slice at a time: call `next()` until done, the page can answer in between. */
export function *flowSteps(relief: ArrayLike<number>, cols: number, rows: number): Generator<void, Flow> {
  const n = cols * rows
  const heights = relief instanceof Float32Array ? Float64Array.from(relief, measured) : relief
  const step = Int32Array.from(DC, (dc, k) => DR[k] * cols + dc)
  const perMetre = Float64Array.from(DC, (dc, k) => (dc && DR[k] ? Math.SQRT1_2 : 1))
  const onEdge = (i: number, c: number) => c === 0 || c === cols - 1 || i < cols || i >= n - cols
  const inGrid = (c: number, i: number, k: number) => c + DC[k] >= 0 && c + DC[k] < cols && i + step[k] >= 0 && i + step[k] < n

  // The flood, from the borders where water leaves the relief: always
  // through the lowest cell reached.
  const flood = new Int32Array(n).fill(-1)
  const filled = new Float64Array(n)
  const rising = new Int32Array(n)
  const seen = new Uint8Array(n)
  const heap = new MinHeap(n)
  for (let i = 0; i < n; i++) {
    const c = i % cols
    // Between two sides of the frame, nothing to start from.
    if (!onEdge(i, c)) { i += cols - 2 - c; continue }
    seen[i] = 1
    filled[i] = heights[i]
    heap.push(i, heights[i])
  }
  let count = 0
  while (heap.size) {
    const i = heap.pop()
    rising[count++] = i
    const c = i % cols
    const edge = onEdge(i, c)
    const level = filled[i] + EPSILON
    for (let k = 0; k < 8; k++) {
      if (edge && !inGrid(c, i, k)) continue
      const j = i + step[k]
      if (seen[j]) continue
      seen[j] = 1
      flood[j] = i
      const h = heights[j]
      filled[j] = h > level ? h : level
      heap.push(j, filled[j])
    }
    if (count % SLICE === 0) yield
  }
  yield

  // Down the steepest slope.
  const own = Int32Array.from(flood)
  const pits: number[] = []
  for (let r = 0, i = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++, i++) {
      const h = heights[i]
      let best = -1
      if (onEdge(i, c)) {
        let steepest = 0
        for (let k = 0; k < 8; k++) {
          const slope = inGrid(c, i, k) ? (h - heights[i + step[k]]) * perMetre[k] : 0
          if (slope > steepest) { steepest = slope; best = i + step[k] }
        }
      } else {
        // The lowest of the four corners and the lowest of the four sides:
        // the steepest slope is one of the two.
        let corner = i - cols - 1
        if (heights[i + cols - 1] < heights[corner]) corner = i + cols - 1
        if (heights[i - cols + 1] < heights[corner]) corner = i - cols + 1
        if (heights[i + cols + 1] < heights[corner]) corner = i + cols + 1
        let side = i - 1
        if (heights[i - cols] < heights[side]) side = i - cols
        if (heights[i + cols] < heights[side]) side = i + cols
        if (heights[i + 1] < heights[side]) side = i + 1
        const across = (h - heights[corner]) * Math.SQRT1_2
        const straight = h - heights[side]
        if (across > 0 || straight > 0) best = across > straight ? corner : side
      }
      if (best >= 0) own[i] = best
      else pits.push(i)
    }
    if (r % 32 === 31) yield
  }

  // Out of a pit along the flood, up to the cell it spills over: the slopes
  // of that way lead back into the hollow.
  const receiver = Int32Array.from(own)
  const route = new Uint8Array(n)
  for (const pit of pits) {
    for (let k = pit; k >= 0 && !route[k]; k = flood[k]) {
      route[k] = 1
      receiver[k] = flood[k]
      if (k !== pit && filled[k] <= heights[k]) break
    }
  }
  yield

  const order = downstreamFirst(receiver, flood, rising)
  return { receiver, own, order, rising, filled }
}

/** The same in one go. */
export function flowOf(heights: ArrayLike<number>, cols: number, rows: number): Flow {
  const work = flowSteps(heights, cols, rows)
  for (;;) {
    const step = work.next()
    if (step.done) return step.value
  }
}

/**
 * The cells, each after the one it drains to. Two rims of one hollow whose
 * heights differ by less than the flood's own hair of slope can send water
 * round between them (only a dug bed is that flat): the cells of such a ring
 * follow the flood, which never loops, and `receiver` is mended in place.
 */
function downstreamFirst(receiver: Int32Array, flood: Int32Array, rising: Int32Array): Int32Array {
  const n = receiver.length
  const order = new Int32Array(n)
  // 0: not met, 1: on the way down being walked, 2: placed.
  const state = new Uint8Array(n)
  const way: number[] = []
  let count = 0
  for (let k = 0; k < n; k++) {
    let i = rising[k]
    if (state[i] === 2) continue
    // Nearly always, the way down is already placed.
    const to = receiver[i]
    if (to < 0 || state[to] === 2) { state[i] = 2; order[count++] = i; continue }
    while (i >= 0 && state[i] !== 2) {
      if (state[i] === 1) {
        let j: number
        do {
          j = way.pop()!
          state[j] = 0
          receiver[j] = flood[j]
        } while (j !== i)
      }
      state[i] = 1
      way.push(i)
      i = receiver[i]
    }
    while (way.length) {
      const j = way.pop()!
      state[j] = 2
      order[count++] = j
    }
  }
  return order
}

/** How much passes through each cell, itself included, when every cell brings `each`. */
export function gathered({ receiver, order }: Pick<Flow, 'receiver' | 'order'>, each = 1): Float32Array {
  const out = new Float32Array(order.length).fill(each)
  for (let k = order.length - 1; k >= 0; k--) {
    const to = receiver[order[k]]
    if (to >= 0) out[to] += out[order[k]]
  }
  return out
}
