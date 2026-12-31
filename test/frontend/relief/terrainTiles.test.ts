import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boundTiles, cutTiles, heightsOf, seenRuns, squareIndices, tileIndices } from '../../../app/frontend/relief/terrainTiles.ts'

/** The triangles of an index buffer, each as a key that does not depend on the order drawn. */
const triangles = (indices: ArrayLike<number>) => Array.from({ length: indices.length / 3 }, (_, k) => `${indices[k * 3]},${indices[k * 3 + 1]},${indices[k * 3 + 2]}`).sort()

/** The triangles of a grid, square after square, row after row. */
function plain(cols: number, rows: number): number[] {
  const out: number[] = []
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = r * cols + c
    out.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1)
  }
  return out
}

/** A mesh of 1 m squares centred on the origin, `height` high. */
function mesh(cols: number, rows: number, height: (c: number, r: number) => number): Float32Array {
  const positions = new Float32Array(cols * rows * 3)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) positions.set([c - (cols - 1) / 2, height(c, r), r - (rows - 1) / 2], (r * cols + c) * 3)
  return positions
}

test('the tiles hold the triangles of the whole grid, each once', () => {
  for (const [cols, rows] of [[70, 45], [33, 33], [34, 3], [2, 2]]) {
    const tiles = cutTiles(cols, rows)
    assert.deepEqual(triangles(tileIndices(tiles)), triangles(plain(cols, rows)))
    assert.equal(new Set(tiles.ranks).size, (cols - 1) * (rows - 1))
    assert.equal(tiles.starts[tiles.starts.length - 1], (cols - 1) * (rows - 1))
  }
})

test('a square is found at its rank, where the finer ground takes its place', () => {
  const tiles = cutTiles(70, 45)
  const indices = tileIndices(tiles)
  for (const square of [0, 31, 32, 68, 69, 1500, 69 * 44 - 1]) {
    assert.deepEqual([...indices.subarray(tiles.ranks[square] * 6, tiles.ranks[square] * 6 + 6)], squareIndices(70, square))
  }
})

test('each tile is as large as its squares, up and down included', () => {
  const [cols, rows] = [70, 45]
  const tiles = cutTiles(cols, rows)
  const positions = mesh(cols, rows, (c, r) => Math.sin(c / 5) * 3 + r / 7)
  boundTiles(tiles, positions)
  const indices = tileIndices(tiles)
  for (let k = 0; k < tiles.starts.length - 1; k++) {
    const box = tiles.boxes.subarray(k * 6, k * 6 + 6)
    const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]
    for (let at = tiles.starts[k] * 6; at < tiles.starts[k + 1] * 6; at++) {
      for (let axis = 0; axis < 3; axis++) {
        const value = positions[indices[at] * 3 + axis]
        low[axis] = Math.min(low[axis], value)
        high[axis] = Math.max(high[axis], value)
      }
    }
    assert.deepEqual([...box], [...low, ...high])
  }
  const { low, high } = heightsOf(tiles)
  const ys = positions.filter((_, i) => i % 3 === 1)
  assert.equal(low, Math.min(...ys))
  assert.equal(high, Math.max(...ys))
})

test('what is seen is drawn in few runs, and nothing seen is left out', () => {
  const [cols, rows] = [457, 422]
  const tiles = cutTiles(cols, rows)
  boundTiles(tiles, mesh(cols, rows, () => 0))
  const all = seenRuns(tiles, () => true)
  assert.deepEqual(all, [{ start: 0, count: (cols - 1) * (rows - 1) * 6 }])
  assert.deepEqual(seenRuns(tiles, () => false), [])

  // The land within 40 m of a point.
  const near = (at: number, boxes: Float32Array) => boxes[at] < 60 && boxes[at + 3] > -20 && boxes[at + 2] < 50 && boxes[at + 5] > -30
  const runs = seenRuns(tiles, near)
  const drawn = (rank: number) => runs.some(({ start, count }) => rank * 6 >= start && rank * 6 < start + count)
  let seen = 0
  for (let k = 0; k < tiles.starts.length - 1; k++) {
    if (!near(k * 6, tiles.boxes)) continue
    seen += tiles.starts[k + 1] - tiles.starts[k]
    assert.ok(drawn(tiles.starts[k]) && drawn(tiles.starts[k + 1] - 1))
  }
  const count = runs.reduce((sum, run) => sum + run.count, 0) / 6
  assert.ok(runs.length <= 6, `${runs.length} runs`)
  assert.ok(count < seen * 1.5 && count < (cols - 1) * (rows - 1) / 4, `${count} squares drawn for ${seen} seen`)
})

test('the ground in sight takes at most so many calls, and none of it is missing', () => {
  const [cols, rows] = [321, 257]
  const tiles = cutTiles(cols, rows)
  boundTiles(tiles, mesh(cols, rows, () => 0))
  // A slanting strip: a run for nearly every tile of it.
  const seen = (at: number, boxes: Float32Array) => Math.abs(boxes[at] - boxes[at + 2]) < 30
  const free = seenRuns(tiles, seen)
  assert.ok(free.length > 4)
  for (const most of [1, 3, 4]) {
    const runs = seenRuns(tiles, seen, most)
    assert.ok(runs.length <= most)
    for (const { start, count } of free) assert.ok(runs.some((run) => run.start <= start && run.start + run.count >= start + count))
    for (let k = 1; k < runs.length; k++) assert.ok(runs[k].start > runs[k - 1].start + runs[k - 1].count)
  }
  assert.deepEqual(seenRuns(tiles, seen, free.length), free)
})
