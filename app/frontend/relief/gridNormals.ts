// The normals of the terrain's mesh (one vertex per cell, two triangles per
// square, `squareIndices` in terrainTiles.ts), computed on the grid itself:
// what three.js's `computeVertexNormals` gives, ten times faster, without
// going through the index, whatever squares it leaves to a finer mesh.
// Pure, no three.js: tested in test/frontend/relief.

/** `positions` (x, y, z per vertex, row after row) in, unit normals into `normals`. */
export function gridNormals(positions: ArrayLike<number>, cols: number, rows: number, normals: Float32Array): Float32Array {
  normals.fill(0)
  const stride = cols * 3
  const add = (at: number, x: number, y: number, z: number) => {
    normals[at] += x
    normals[at + 1] += y
    normals[at + 2] += z
  }
  const face = (a: number, b: number, c: number) => {
    const bx = positions[b]
    const by = positions[b + 1]
    const bz = positions[b + 2]
    const cx = positions[c] - bx
    const cy = positions[c + 1] - by
    const cz = positions[c + 2] - bz
    const ax = positions[a] - bx
    const ay = positions[a + 1] - by
    const az = positions[a + 2] - bz
    // As long as the triangle is wide: a larger one counts for more.
    const x = cy * az - cz * ay
    const y = cz * ax - cx * az
    const z = cx * ay - cy * ax
    add(a, x, y, z)
    add(b, x, y, z)
    add(c, x, y, z)
  }
  for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) {
    const a = r * stride + c * 3
    face(a, a + stride, a + 3)
    face(a + 3, a + stride, a + stride + 3)
  }
  for (let at = 0; at < normals.length; at += 3) {
    const length = Math.hypot(normals[at], normals[at + 1], normals[at + 2]) || 1
    normals[at] /= length
    normals[at + 1] /= length
    normals[at + 2] /= length
  }
  return normals
}
