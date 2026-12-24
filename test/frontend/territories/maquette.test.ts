import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CORNER_BYTES, crown } from '../../../app/frontend/territories/maquette/crowns.ts'
import { BUILDING_BYTES, HOME_WALL, ROOF, TREE_BYTES, readBuildings, readTrees } from '../../../app/frontend/territories/maquette/tileFiles.ts'
import { distanceToBox, eyeOf, inView, tileMatrix } from '../../../app/frontend/territories/maquette/view.ts'

/** Writes little-endian numbers: [size, value]… (negative size: signed). */
function bytes(parts: [number, number][]): ArrayBuffer {
  const out = new DataView(new ArrayBuffer(parts.reduce((sum, [size]) => sum + Math.abs(size), 0)))
  let at = 0
  for (const [size, value] of parts) {
    if (size === 1) out.setUint8(at, value)
    if (size === 2) out.setUint16(at, value, true)
    if (size === -2) out.setInt16(at, value, true)
    if (size === 4) out.setUint32(at, value, true)
    at += Math.abs(size)
  }
  return out.buffer
}

const plain = () => {}

test('a house becomes a roof and its walls, footed in the ground', () => {
  // One square house at 100 m, flat at 6 m; three walls, the fourth against a neighbour.
  const square: [number, number][] = [[0, 0], [1638, 0], [1638, 1638], [0, 1638]]
  const file = bytes([[4, 1], [2, 2000], [1, 1], [1, 5], [1, 1], [1, 90], [1, 60], [1, 50], [1, 4],
    ...square.flatMap(([x, y], i): [number, number][] => [[-2, x], [-2, y], [2, 120], [2, i === 3 ? 0xffff : 0], [2, i === 3 ? 0xffff : 0]])])
  const { vertices, count, lowest, highest } = readBuildings(file, 1000, plain)
  assert.equal(count, 2 * 3 + 3 * 6)
  assert.equal(vertices.byteLength, count * BUILDING_BYTES)
  assert.deepEqual([lowest, highest], [100, 106])
  const at = (i: number) => {
    const floats = new Float32Array(vertices, i * BUILDING_BYTES, 8)
    return { height: floats[2], normal: [...new Int8Array(vertices, i * BUILDING_BYTES + 32, 3)], what: new Uint8Array(vertices)[i * BUILDING_BYTES + 39], length: floats[6] }
  }
  assert.deepEqual(at(0).normal, [0, 0, 127])
  assert.equal(at(0).what, ROOF)
  // The first wall runs along the north side: it looks north, 100 m long.
  const wall = at(6)
  assert.equal(wall.what, HOME_WALL)
  assert.deepEqual(wall.normal.map((v) => v || 0), [0, -127, 0])
  assert.ok(Math.abs(wall.length - 100) < 0.1)
  assert.ok(at(7).height < 0, 'the wall goes into the ground')
})

test('trees are sorted into cells with their size and colour', () => {
  const tree = (x: number, y: number, needles: number): [number, number][] => [[-2, x], [-2, y], [2, 1000], [1, 48], [1, 35], [1, 80], [1, 100], [1, 60], [1, needles]]
  const cells = readTrees(bytes([[4, 3], ...tree(100, 100, 0), ...tree(200, 300, 1), ...tree(16_000, 100, 0)]), 2, plain)
  assert.deepEqual(cells.map((cell) => cell?.count ?? 0), [2, 1, 0, 0])
  const first = cells[0]!
  assert.deepEqual([first.lowest, first.highest], [50, 62])
  const [, , ground, height, radius] = new Float32Array(first.trees, TREE_BYTES, 6)
  assert.deepEqual([ground, height, Math.round(radius * 10)], [50, 12, 35])
  assert.deepEqual([...new Uint8Array(first.trees, TREE_BYTES + 24, 4)], [80, 100, 60, 1])
})

test('crowns get lighter with distance and point to corners that exist', () => {
  const [near, middle, far] = [crown(1, true, 70), crown(1, true), crown(0, false)]
  assert.equal(far.order.length / 3, 20)
  assert.equal(middle.order.length / 3, 80 + 10)
  assert.equal(near.order.length / 3, 80 + 10 + 70 * 4)
  for (const { corners, order } of [near, middle, far]) assert.ok(Math.max(...order) < corners.byteLength / CORNER_BYTES)
})

// A camera at (1, 2, 10) looking straight down, 90° wide.
const DOWN = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, -1, -2, 9, 10]

test('the eye is found from the matrix alone, in the tile’s own space', () => {
  assert.deepEqual(eyeOf(DOWN).map((v) => Math.round(v * 1e6) / 1e6 || 0), [1, 2, 10])
  const tile = tileMatrix(DOWN, 1, 0, 2, 0.5)
  assert.deepEqual(eyeOf(tile).map((v) => Math.round(v * 1e6) / 1e6 || 0), [0, 1, 20])
})

test('what is behind or beside the camera is left out', () => {
  assert.equal(inView(DOWN, [0, 0, 0], [1, 1, 1]), true)
  assert.equal(inView(DOWN, [50, 0, 0], [51, 1, 1]), false)
  assert.equal(inView(DOWN, [0, 0, 12], [1, 1, 13]), false)
  assert.equal(distanceToBox([0, 0, 10], [3, 0, 0], [5, 1, 6]), 5)
})
