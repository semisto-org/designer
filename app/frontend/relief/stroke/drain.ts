// The land draining to the stroke, as the hand draws it. The same reading as
// the server's Relief::FlowGrid and Relief::Catchment (what the element's
// sheet says afterwards), on the relief already in the browser: heights
// averaged by blocks to 300 000 cells, D8 with a priority flood through the
// hollows, then a walk upstream from the cells under the stroke.
// Pure, no three.js, tested in test/frontend/relief.

import { MinHeap } from '../hydro.ts'

/** Grid metres: x east, y south. */
export type Spot = { x: number; y: number }

// The settings of Relief::FlowGrid and Relief::Catchment.
const MAX_CELLS = 300_000
const EPSILON = 1e-5
const REACH_CELLS = 0.75
/** Cells worked between two looks at the clock. */
const SLICE = 8000

/** What drains to a stroke. */
export type Catchment = {
  areaM2: number
  /** It touches the edge of the relief: the land beyond drains there too. */
  beyond: boolean
  /** Its outlines, in grid metres. */
  rings: Spot[][]
}

export class DrainField {
  readonly cols: number
  readonly rows: number
  /** Side of a cell (m), and where the first one's centre stands on the terrain (m). */
  readonly cell: number
  private readonly offset: number
  /** Donors of each cell, one after the other: `from[first[i]] … from[first[i + 1] - 1]`. */
  private readonly first: Int32Array
  private readonly from: Int32Array
  /** Where each cell drains, without a loop (Relief::FlowGrid#receivers). */
  private readonly to: Int32Array
  private readonly seen: Int32Array
  private readonly queue: Int32Array
  private turn = 0

  private constructor(grid: { cols: number; rows: number; cell: number; offset: number }, first: Int32Array, from: Int32Array, to: Int32Array) {
    this.cols = grid.cols
    this.rows = grid.rows
    this.cell = grid.cell
    this.offset = grid.offset
    this.first = first
    this.from = from
    this.to = to
    this.seen = new Int32Array(grid.cols * grid.rows)
    this.queue = new Int32Array(grid.cols * grid.rows)
  }

  /** Works the relief out a slice at a time: `next()` until done, the page keeps answering in between. */
  static *build(heights: ArrayLike<number>, cols: number, rows: number, cellM: number): Generator<void, DrainField> {
    const factor = Math.min(100, Math.max(1, Math.ceil(Math.sqrt((cols * rows) / MAX_CELLS))))
    const grid = { cols: Math.floor(cols / factor), rows: Math.floor(rows / factor), cell: cellM * factor, offset: ((factor - 1) / 2) * cellM }
    const [w, h] = [grid.cols, grid.rows]
    const n = w * h
    const z = new Float64Array(n)
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        let sum = 0
        for (let dr = 0; dr < factor; dr++) for (let dc = 0; dc < factor; dc++) sum += heights[(r * factor + dr) * cols + c * factor + dc]
        z[r * w + c] = sum / (factor * factor)
      }
      if (r % 16 === 15) yield
    }

    // The flood from the edges: where each hollow spills.
    const flood = new Int32Array(n).fill(-1)
    const filled = new Float64Array(n)
    const done = new Uint8Array(n)
    const heap = new MinHeap(n)
    const edge = (i: number) => {
      const c = i % w
      const r = (i - c) / w
      return c === 0 || r === 0 || c === w - 1 || r === h - 1
    }
    for (let i = 0; i < n; i++) {
      if (!edge(i)) continue
      done[i] = 1
      filled[i] = z[i]
      heap.push(i, z[i])
    }
    for (let count = 1; heap.size; count++) {
      const i = heap.pop()
      const c = i % w
      const r = (i - c) / w
      const level = filled[i] + EPSILON
      for (let dc = -1; dc <= 1; dc++) {
        for (let dr = -1; dr <= 1; dr++) {
          if ((!dc && !dr) || c + dc < 0 || r + dr < 0 || c + dc >= w || r + dr >= h) continue
          const j = (r + dr) * w + c + dc
          if (done[j]) continue
          done[j] = 1
          flood[j] = i
          filled[j] = z[j] > level ? z[j] : level
          heap.push(j, filled[j])
        }
      }
      if (count % SLICE === 0) yield
    }
    yield

    // Down the steepest slope; out of a pit, along the flood.
    const own = Int32Array.from(flood)
    const pits: number[] = []
    for (let i = 0; i < n; i++) {
      const c = i % w
      const r = (i - c) / w
      let best = -1
      let steepest = 0
      for (let dc = -1; dc <= 1; dc++) {
        for (let dr = -1; dr <= 1; dr++) {
          if ((!dc && !dr) || c + dc < 0 || r + dr < 0 || c + dc >= w || r + dr >= h) continue
          const j = (r + dr) * w + c + dc
          const slope = (z[i] - z[j]) / (dc && dr ? Math.SQRT2 : 1)
          if (slope > steepest) { steepest = slope; best = j }
        }
      }
      if (best >= 0) own[i] = best
      else pits.push(i)
      if (i % (SLICE * 2) === 0) yield
    }
    const to = Int32Array.from(own)
    const route = new Uint8Array(n)
    for (const pit of pits) {
      for (let k = pit; k >= 0 && !route[k]; k = flood[k]) {
        route[k] = 1
        to[k] = flood[k]
        if (k !== pit && filled[k] <= z[k]) break
      }
    }
    yield

    // Who gives its water to whom, along both ways.
    const first = new Int32Array(n + 1)
    for (let i = 0; i < n; i++) {
      if (to[i] >= 0) first[to[i] + 1]++
      if (own[i] >= 0 && own[i] !== to[i]) first[own[i] + 1]++
    }
    for (let i = 0; i < n; i++) first[i + 1] += first[i]
    yield
    const from = new Int32Array(first[n])
    const at = Int32Array.from(first)
    for (let i = 0; i < n; i++) {
      if (to[i] >= 0) from[at[to[i]]++] = i
      if (own[i] >= 0 && own[i] !== to[i]) from[at[own[i]]++] = i
    }
    return new DrainField(grid, first, from, to)
  }

  /** The same, worked out by small pieces: the page keeps answering meanwhile. */
  static async read(heights: ArrayLike<number>, cols: number, rows: number, cellM: number): Promise<DrainField> {
    const work = DrainField.build(heights, cols, rows, cellM)
    for (;;) {
      const until = performance.now() + 7
      while (performance.now() < until) {
        const step = work.next()
        if (step.done) return step.value
      }
      await new Promise((resolve) => setTimeout(resolve, 4))
    }
  }

  /** Of the places `within` keeps, the one the most water passes through (Relief::FlowGrid#accumulation). */
  busiest(within: (at: Spot) => boolean): Spot | null {
    const { cols, rows, cell, offset, to } = this
    const n = cols * rows
    const waits = new Int32Array(n)
    for (let i = 0; i < n; i++) if (to[i] >= 0) waits[to[i]]++
    const passing = new Int32Array(n).fill(1)
    const queue: number[] = []
    for (let i = 0; i < n; i++) if (!waits[i]) queue.push(i)
    let best: { at: Spot; passing: number } | null = null
    while (queue.length) {
      const i = queue.pop()!
      const at = { x: (i % cols) * cell + offset, y: Math.floor(i / cols) * cell + offset }
      if (passing[i] > (best?.passing ?? 0) && within(at)) best = { at, passing: passing[i] }
      if (to[i] < 0) continue
      passing[to[i]] += passing[i]
      if (!--waits[to[i]]) queue.push(to[i])
    }
    return best?.at ?? null
  }

  /** The cells under a line `widthM` wide, or under a closed outline. */
  under(points: readonly Spot[], closed: boolean, widthM = 0): number[] {
    const reach = Math.max(widthM / 2, this.cell * REACH_CELLS)
    const { cols, rows, cell, offset } = this
    const cells = new Set<number>()
    const add = (c: number, r: number) => { if (c >= 0 && r >= 0 && c < cols && r < rows) cells.add(r * cols + c) }
    const sides = closed ? points.length : points.length - 1
    if (points.length === 1) {
      const p = points[0]
      this.near(p, p, reach, add)
    }
    for (let i = 0; i < sides; i++) this.near(points[i], points[(i + 1) % points.length], reach, add)
    if (closed) {
      let top = Infinity
      let bottom = -Infinity
      for (const p of points) { top = Math.min(top, p.y); bottom = Math.max(bottom, p.y) }
      for (let r = Math.max(0, Math.ceil((top - offset) / cell)); r <= Math.min(rows - 1, Math.floor((bottom - offset) / cell)); r++) {
        const y = r * cell + offset
        const xs: number[] = []
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const a = points[j]
          const b = points[i]
          if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y))
        }
        xs.sort((a, b) => a - b)
        for (let k = 0; k + 1 < xs.length; k += 2) for (let c = Math.ceil((xs[k] - offset) / cell); c <= Math.floor((xs[k + 1] - offset) / cell); c++) add(c, r)
      }
    }
    return [...cells]
  }

  private near(a: Spot, b: Spot, reach: number, add: (c: number, r: number) => void) {
    const { cell, offset } = this
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const length2 = dx * dx + dy * dy
    const limit = (v: number) => (v - offset) / cell
    for (let r = Math.ceil(limit(Math.min(a.y, b.y) - reach)); r <= Math.floor(limit(Math.max(a.y, b.y) + reach)); r++) {
      for (let c = Math.ceil(limit(Math.min(a.x, b.x) - reach)); c <= Math.floor(limit(Math.max(a.x, b.x) + reach)); c++) {
        const x = c * cell + offset
        const y = r * cell + offset
        const t = length2 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / length2)) : 0
        if (Math.hypot(x - a.x - dx * t, y - a.y - dy * t) <= reach) add(c, r)
      }
    }
  }

  /** Everything whose water reaches one of `targets`. */
  upstream(targets: readonly number[]): Catchment {
    const { cols, rows, cell, first, from, seen, queue } = this
    const turn = ++this.turn
    let size = 0
    for (const i of targets) if (seen[i] !== turn) { seen[i] = turn; queue[size++] = i }
    let beyond = false
    for (let k = 0; k < size; k++) {
      const i = queue[k]
      const c = i % cols
      if (c === 0 || c === cols - 1 || i < cols || i >= cols * (rows - 1)) beyond = true
      for (let d = first[i]; d < first[i + 1]; d++) {
        const j = from[d]
        if (seen[j] !== turn) { seen[j] = turn; queue[size++] = j }
      }
    }
    return { areaM2: size * cell * cell, beyond, rings: this.outline(queue.subarray(0, size), turn) }
  }

  /** The outline of the cells just walked, along the middle of their sides so that stairs read as slopes. */
  private outline(cells: Int32Array, turn: number): Spot[][] {
    const { cols, rows, seen } = this
    const has = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows && seen[r * cols + c] === turn
    // Each side of the outline, walked with the inside on its right, keyed by its first corner.
    const w = cols + 1
    const sides = new Map<number, number[]>()
    const add = (a: number, b: number) => { const list = sides.get(a); if (list) list.push(b); else sides.set(a, [b]) }
    for (const i of cells) {
      const c = i % cols
      const r = (i - c) / cols
      if (!has(c, r - 1)) add(r * w + c, r * w + c + 1)
      if (!has(c + 1, r)) add(r * w + c + 1, (r + 1) * w + c + 1)
      if (!has(c, r + 1)) add((r + 1) * w + c + 1, (r + 1) * w + c)
      if (!has(c - 1, r)) add((r + 1) * w + c, r * w + c)
    }
    const rings: Spot[][] = []
    for (const [start] of sides) {
      while (sides.get(start)?.length) {
        const ring: Spot[] = []
        let a = start
        for (;;) {
          const next = sides.get(a)
          const b = next?.pop()
          if (b == null) break
          const [ac, bc] = [a % w, b % w]
          ring.push(this.corner((ac + bc) / 2, ((a - ac) / w + (b - bc) / w) / 2))
          a = b
          if (a === start) break
        }
        if (ring.length > 3) rings.push(straightened(ring))
      }
    }
    return rings
  }

  /** A corner of the cells, in grid metres. */
  private corner(c: number, r: number): Spot {
    return { x: (c - 0.5) * this.cell + this.offset, y: (r - 0.5) * this.cell + this.offset }
  }
}

/** Drops the points in the middle of a straight side. */
function straightened(ring: Spot[]): Spot[] {
  return ring.filter((p, i) => {
    const a = ring[(i || ring.length) - 1]
    const b = ring[(i + 1) % ring.length]
    return Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 1e-9
  })
}
