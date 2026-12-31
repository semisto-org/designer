// The ground of the 3D view cut into tiles, so that what stands behind the
// eye or beside the screen is not sent to the graphics card. The mesh stays
// one (its vertices, its light, the finer ground of detail.ts): only the
// order of its triangles changes, tile after tile, along a curve that keeps
// neighbours together. What is seen then comes down to a few runs of that
// order: a single one from afar, a handful from close.
//
// No simpler tiles far away: on a map one cell of the mesh is several pixels
// wide even with the whole land on the screen, so that a coarser ground would
// show. Pure functions, no three.js: tested in test/frontend/relief.

/** Squares per side of a tile. */
export const TILE = 32
/** Tiles out of sight between two runs that are drawn all the same: one call less. */
const GAP = 1
/** Runs the ground is drawn in at the most: a call costs more than a few tiles out of sight. */
export const MOST_RUNS = 6
/** On each half of a picture of two lands. */
export const MOST_RUNS_BESIDE = 3

export type TerrainTiles = {
  /** Vertices of the mesh across and down. */
  cols: number
  rows: number
  /** Per square (row · (cols − 1) + col): its rank among the squares drawn. */
  ranks: Uint32Array
  /** The tiles in the order drawn: the rank of their first square, then one more for the end. */
  starts: Uint32Array
  /** Per tile, its first and last column and row of vertices: [c0, r0, c1, r1]. */
  spans: Uint32Array
  /** Per tile, in the mesh's own frame: [minX, minY, minZ, maxX, maxY, maxZ]. */
  boxes: Float32Array
}
/** A run of the index buffer to draw. */
export type Run = { start: number; count: number }

/** Bits of `c` and `r` in turn: two tiles that touch are seldom far apart along it (Morton's order). */
function curve(c: number, r: number): number {
  let at = 0
  for (let bit = 0; bit < 12; bit++) at |= (((c >> bit) & 1) << (bit * 2)) | (((r >> bit) & 1) << (bit * 2 + 1))
  return at
}

export function cutTiles(cols: number, rows: number, side = TILE): TerrainTiles {
  const across = cols - 1
  const down = rows - 1
  const tiles: Array<{ c: number; r: number; at: number }> = []
  for (let r = 0; r * side < down; r++) for (let c = 0; c * side < across; c++) tiles.push({ c, r, at: curve(c, r) })
  tiles.sort((a, b) => a.at - b.at)
  const ranks = new Uint32Array(across * down)
  const starts = new Uint32Array(tiles.length + 1)
  const spans = new Uint32Array(tiles.length * 4)
  let rank = 0
  tiles.forEach(({ c, r }, k) => {
    const c0 = c * side
    const r0 = r * side
    const c1 = Math.min(across, c0 + side)
    const r1 = Math.min(down, r0 + side)
    starts[k] = rank
    spans.set([c0, r0, c1, r1], k * 4)
    for (let row = r0; row < r1; row++) for (let col = c0; col < c1; col++) ranks[row * across + col] = rank++
  })
  starts[tiles.length] = rank
  return { cols, rows, ranks, starts, spans, boxes: new Float32Array(tiles.length * 6) }
}

/** The six indices of a square's two triangles. */
export function squareIndices(cols: number, square: number): [number, number, number, number, number, number] {
  const a = square + Math.floor(square / (cols - 1))
  return [a, a + cols, a + 1, a + 1, a + cols, a + cols + 1]
}

/** Every square of the mesh, two triangles each, tile after tile. */
export function tileIndices({ cols, ranks }: TerrainTiles): Uint32Array {
  const indices = new Uint32Array(ranks.length * 6)
  for (let square = 0; square < ranks.length; square++) indices.set(squareIndices(cols, square), ranks[square] * 6)
  return indices
}

/** Reads again the space each tile takes, from the mesh's vertices (x, y, z). */
export function boundTiles({ cols, spans, boxes }: TerrainTiles, positions: ArrayLike<number>) {
  for (let k = 0; k * 4 < spans.length; k++) {
    const [c0, r0, c1, r1] = [spans[k * 4], spans[k * 4 + 1], spans[k * 4 + 2], spans[k * 4 + 3]]
    let low = Infinity
    let high = -Infinity
    for (let r = r0; r <= r1; r++) {
      for (let at = (r * cols + c0) * 3 + 1, last = (r * cols + c1) * 3 + 1; at <= last; at += 3) {
        const y = positions[at]
        if (y < low) low = y
        if (y > high) high = y
      }
    }
    const first = (r0 * cols + c0) * 3
    const last = (r1 * cols + c1) * 3
    boxes[k * 6] = positions[first]
    boxes[k * 6 + 1] = low
    boxes[k * 6 + 2] = positions[first + 2]
    boxes[k * 6 + 3] = positions[last]
    boxes[k * 6 + 4] = high
    boxes[k * 6 + 5] = positions[last + 2]
  }
}

/** The lowest and the highest point of the whole mesh. */
export function heightsOf({ boxes }: TerrainTiles): { low: number; high: number } {
  let low = Infinity
  let high = -Infinity
  for (let at = 0; at < boxes.length; at += 6) {
    low = Math.min(low, boxes[at + 1])
    high = Math.max(high, boxes[at + 4])
  }
  return { low, high }
}

/**
 * The runs of the index buffer that hold every tile `seen` (told where its box
 * starts in `boxes`), `most` at the most: past that, the smallest gaps between
 * two runs are drawn too.
 */
export function seenRuns({ starts, boxes }: TerrainTiles, seen: (box: number, boxes: Float32Array) => boolean, most = Infinity): Run[] {
  const runs: Run[] = []
  let last = -Infinity
  for (let k = 0; k < starts.length - 1; k++) {
    if (!seen(k * 6, boxes)) continue
    const end = starts[k + 1] * 6
    const run = runs[runs.length - 1]
    if (run && k - last - 1 <= GAP) run.count = end - run.start
    else runs.push({ start: starts[k] * 6, count: end - starts[k] * 6 })
    last = k
  }
  if (runs.length <= most) return runs
  const gaps = runs.slice(1).map((run, k) => ({ k: k + 1, wide: run.start - runs[k].start - runs[k].count }))
  const kept = new Set(gaps.sort((a, b) => b.wide - a.wide).slice(0, most - 1).map(({ k }) => k))
  const joined: Run[] = []
  runs.forEach((run, k) => {
    if (!k || kept.has(k)) joined.push(run)
    else joined[joined.length - 1].count = run.start + run.count - joined[joined.length - 1].start
  })
  return joined
}
