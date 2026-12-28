// A finer mesh where the ground is reshaped (feedback 33). The relief's mesh
// has one vertex every 1 to 3 m, more on a phone or a large terrain: a 2 m
// swale is two triangles wide there, a bank melts into the slope. Around the
// works the squares of that mesh are cut into smaller ones, and the works dug
// again at that finer step: same dimensions, same levels, read properly.
//
// The simulations keep the relief grid: this only draws. Coordinates: metres
// on the grid, x east, y SOUTH. No three.js here.

import { applyDesigns, digDesigns, heightAt, type Design, type GridPoint } from './design.ts'

/** Finest step first (m): the first one that fits the budget is kept. */
const STEPS = [0.25, 0.35, 0.5, 0.75, 1, 1.5, 2]
/** How far around a work its levels read the ground (m). */
const READS = 4

export type DetailBudget = {
  /** Vertices of the finer mesh. */
  vertices: number
  /** Cells of the largest window the works are dug again in. */
  window: number
}
export const DETAIL_BUDGET: DetailBudget = { vertices: 400_000, window: 3_000_000 }
export const COMPACT_DETAIL_BUDGET: DetailBudget = { vertices: 110_000, window: 1_000_000 }

export type FineGround = {
  /** Squares of the mesh across, and cuts per side of a square. */
  squareCols: number
  cuts: number
  /** Side of a mesh square (m). */
  size: number
  /** The squares refined (row · squareCols + col), and for each square its rank among them or -1. */
  squares: Int32Array
  rank: Int32Array
  /** Per refined square, its (cuts + 1)² vertices, row by row. */
  ids: Uint32Array
  /** Per vertex: position (m), height of the dug ground (m) and share of it drawn: 0 on the seam with the mesh, 1 from the next vertex of the mesh. */
  x: Float32Array
  y: Float32Array
  ground: Float32Array
  weight: Float32Array
}

type Relief = {
  base: ArrayLike<number>
  dug: ArrayLike<number>
  cols: number
  rows: number
  cell: number
  /** Relief cells per side of a mesh square. */
  factor: number
}

function pointsOf(design: Design): GridPoint[] {
  const { ring, points, centres } = design as { ring?: GridPoint[]; points?: GridPoint[]; centres?: GridPoint[] }
  return [...(ring ?? []), ...(points ?? []), ...(centres ?? [])]
}

function moved(design: Design, dx: number, dy: number): Design {
  const move = (p: GridPoint) => ({ x: p.x - dx, y: p.y - dy })
  const copy = { ...design } as Record<string, unknown>
  for (const key of ['ring', 'points', 'centres']) if (Array.isArray(copy[key])) copy[key] = (copy[key] as GridPoint[]).map(move)
  if (copy.spillway) copy.spillway = move(copy.spillway as GridPoint)
  return copy as Design
}

/** Grows a mask of squares by one square all round. */
function grown(mask: Uint8Array, cols: number, rows: number): Uint8Array {
  const out = new Uint8Array(mask.length)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!mask[r * cols + c]) continue
      for (let rr = Math.max(0, r - 1); rr <= Math.min(rows - 1, r + 1); rr++) out.fill(1, rr * cols + Math.max(0, c - 1), rr * cols + Math.min(cols - 1, c + 1) + 1)
    }
  }
  return out
}

/** Each drawn cell takes the weighted mean of the nine around it. */
function eased(values: Float32Array, cols: number, rows: number, drawn: ReadonlyArray<readonly [vertex: number, cell: number]>): Float32Array {
  const out = new Float32Array(values.length)
  for (const [, at] of drawn) {
    const c = at % cols
    const r = (at - c) / cols
    let sum = 0
    for (let dr = -1; dr <= 1; dr++) {
      const row = Math.min(rows - 1, Math.max(0, r + dr)) * cols
      for (let dc = -1; dc <= 1; dc++) sum += values[row + Math.min(cols - 1, Math.max(0, c + dc))] * (2 - Math.abs(dr)) * (2 - Math.abs(dc))
    }
    out[at] = sum / 16
  }
  return out
}

/** Rectangle of mesh squares [c0, r0, c1, r1], ends included, and the works read in it. */
type Window = { box: [number, number, number, number]; designs: number[] }

/** Works whose surroundings meet are dug together, in their order: a berm may stand in a pond's bowl. */
function windowsOf(boxes: Array<Window['box'] | null>): Window[] {
  let windows: Window[] = boxes.flatMap((box, index) => (box ? [{ box, designs: [index] }] : []))
  for (let merged = true; merged;) {
    merged = false
    const kept: Window[] = []
    for (const next of windows) {
      const other = kept.find(({ box: [c0, r0, c1, r1] }) => next.box[0] <= c1 && c0 <= next.box[2] && next.box[1] <= r1 && r0 <= next.box[3])
      if (!other) { kept.push(next); continue }
      other.box = [Math.min(other.box[0], next.box[0]), Math.min(other.box[1], next.box[1]), Math.max(other.box[2], next.box[2]), Math.max(other.box[3], next.box[3])]
      other.designs.push(...next.designs)
      merged = true
    }
    windows = kept
  }
  for (const window of windows) window.designs.sort((a, b) => a - b)
  return windows
}

/**
 * The ground around the works at a finer step than the mesh, or null when
 * there is nothing to refine: no work, or a budget the mesh already meets.
 */
export function refineGround(relief: Relief, designs: Design[], footprints: ReturnType<typeof applyDesigns>['footprints'], budget: DetailBudget = DETAIL_BUDGET): FineGround | null {
  const { base, dug, cols, rows, cell, factor } = relief
  const squareCols = Math.floor(cols / factor) - 1
  const squareRows = Math.floor(rows / factor) - 1
  if (squareCols < 1 || squareRows < 1) return null
  const size = cell * factor
  const clampCol = (c: number) => Math.min(squareCols - 1, Math.max(0, c))
  const clampRow = (r: number) => Math.min(squareRows - 1, Math.max(0, r))

  // The squares a reshaped cell touches, then one more all round where the
  // finer ground meets the mesh.
  const touched = new Uint8Array(squareCols * squareRows)
  let any = false
  for (let i = 0; i < base.length; i++) {
    if (Math.abs(dug[i] - base[i]) < 1e-4) continue
    const c = (i % cols) / factor
    const r = Math.floor(i / cols) / factor
    for (const rr of [Math.ceil(r) - 1, Math.floor(r)]) for (const cc of [Math.ceil(c) - 1, Math.floor(c)]) touched[clampRow(rr) * squareCols + clampCol(cc)] = 1
    any = true
  }
  if (!any) return null
  const refined = grown(touched, squareCols, squareRows)

  const margin = Math.max(READS, 2 * size)
  const windows = windowsOf(designs.map((design, index) => {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity
    const take = (x: number, y: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    for (const i of footprints[index].cells) take((i % cols) * cell, Math.floor(i / cols) * cell)
    if (x0 === Infinity) return null
    for (const p of pointsOf(design)) take(p.x, p.y)
    return [clampCol(Math.floor((x0 - margin) / size)), clampRow(Math.floor((y0 - margin) / size)), clampCol(Math.floor((x1 + margin) / size)), clampRow(Math.floor((y1 + margin) / size))]
  }))
  const squares = Int32Array.from({ length: refined.reduce((sum, on) => sum + on, 0) })
  let n = 0
  refined.forEach((on, s) => { if (on) squares[n++] = s })
  const widest = windows.reduce((most, { box: [c0, r0, c1, r1] }) => Math.max(most, (c1 - c0 + 1) * (r1 - r0 + 1)), 0)
  const cuts = STEPS.map((step) => Math.round(size / step)).find((k) => squares.length * k * k <= budget.vertices && widest * k * k <= budget.window) ?? 1
  if (cuts < 2) return null

  const rank = new Int32Array(squareCols * squareRows).fill(-1)
  squares.forEach((s, k) => { rank[s] = k })
  const side = cuts + 1
  const ids = new Uint32Array(squares.length * side * side)
  const x: number[] = []
  const y: number[] = []
  const weight: number[] = []
  const isRefined = (c: number, r: number) => c >= 0 && r >= 0 && c < squareCols && r < squareRows && refined[r * squareCols + c] === 1
  // A vertex of the mesh takes the finer ground once every square around it is refined.
  const inner = (c: number, r: number) => (isRefined(c - 1, r - 1) && isRefined(c, r - 1) && isRefined(c - 1, r) && isRefined(c, r) ? 1 : 0)
  squares.forEach((s, k) => {
    const c = s % squareCols
    const r = (s - c) / squareCols
    const west = isRefined(c - 1, r) ? rank[s - 1] : -1
    const north = isRefined(c, r - 1) ? rank[s - squareCols] : -1
    const corners = [inner(c, r), inner(c + 1, r), inner(c, r + 1), inner(c + 1, r + 1)]
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const slot = (k * side + j) * side + i
        // Shared with the square before: one vertex, one normal, no seam.
        if (i === 0 && west >= 0) { ids[slot] = ids[(west * side + j) * side + cuts]; continue }
        if (j === 0 && north >= 0) { ids[slot] = ids[(north * side + cuts) * side + i]; continue }
        const u = i / cuts
        const v = j / cuts
        ids[slot] = x.length
        x.push((c + u) * size)
        y.push((r + v) * size)
        weight.push((corners[0] * (1 - u) + corners[1] * u) * (1 - v) + (corners[2] * (1 - u) + corners[3] * u) * v)
      }
    }
  })

  const ground = Float32Array.from(x, (at, i) => heightAt(base, cols, rows, cell, at, y[i]))
  const step = size / cuts
  for (const { box: [c0, r0, c1, r1], designs: members } of windows) {
    const width = (c1 - c0 + 1) * cuts + 1
    const height = (r1 - r0 + 1) * cuts + 1
    const [left, top] = [c0 * size, r0 * size]
    const fine = new Float32Array(width * height)
    for (let r = 0; r < height; r++) for (let c = 0; c < width; c++) fine[r * width + c] = heightAt(base, cols, rows, cell, left + c * step, top + r * step)
    // Only the cells drawn are dug.
    const only = new Uint8Array(width * height)
    const drawn: Array<[vertex: number, cell: number]> = []
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const k = rank[r * squareCols + c]
        if (k < 0) continue
        for (let j = 0; j < side; j++) {
          for (let i = 0; i < side; i++) {
            const at = ((r - r0) * cuts + j) * width + (c - c0) * cuts + i
            if (only[at]) continue
            only[at] = 1
            drawn.push([ids[(k * side + j) * side + i], at])
          }
        }
      }
    }
    const { heights } = digDesigns(fine, width, height, step, members.map((index) => moved(designs[index], left, top)), only)
    // A trench is dug with upright walls, which a grid draws as a saw: they
    // lean over about half a metre instead, on the same line. Only what the
    // works change is eased, never the ground as it was measured.
    let change: Float32Array = heights.map((z, at) => z - fine[at])
    for (let pass = 0; pass < (step < 0.4 ? 2 : 1); pass++) change = eased(change, width, height, drawn)
    for (const [vertex, at] of drawn) ground[vertex] = fine[at] + change[at]
  }
  return { squareCols, cuts, size, squares, rank, ids, x: Float32Array.from(x), y: Float32Array.from(y), ground, weight: Float32Array.from(weight) }
}

/** A value of the finer mesh's vertices at a point (m), or null where the mesh is not refined. */
export function fineAt(fine: FineGround, values: ArrayLike<number>, x: number, y: number, stride = 1, offset = 0): number | null {
  const { squareCols, cuts, size, rank, ids } = fine
  const c = Math.floor(x / size)
  const r = Math.floor(y / size)
  if (c < 0 || r < 0 || c >= squareCols || r * squareCols + c >= rank.length) return null
  const k = rank[r * squareCols + c]
  if (k < 0) return null
  const fx = (x / size - c) * cuts
  const fy = (y / size - r) * cuts
  const i = Math.min(cuts - 1, Math.floor(fx))
  const j = Math.min(cuts - 1, Math.floor(fy))
  const [u, v] = [fx - i, fy - j]
  const side = cuts + 1
  const at = (a: number, b: number) => values[ids[(k * side + b) * side + a] * stride + offset]
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
}
