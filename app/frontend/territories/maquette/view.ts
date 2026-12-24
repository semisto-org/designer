/** The little geometry the detailed model needs each frame; matrices are column by column, like WebGL's. */

export const EARTH = 40_075_016.7

/** `matrix` × (move to a tile's corner, and size its side to 1). `up`: how much one metre rises, in the map's own unit. */
export function tileMatrix(matrix: ArrayLike<number>, x: number, y: number, size: number, up: number): number[] {
  const out = new Array<number>(16)
  for (let r = 0; r < 4; r++) {
    out[r] = matrix[r] * size
    out[4 + r] = matrix[4 + r] * size
    out[8 + r] = matrix[8 + r] * up
    out[12 + r] = matrix[r] * x + matrix[4 + r] * y + matrix[12 + r]
  }
  return out
}

/** Where the camera stands, in the space `m` reads: the one point it cannot place on the screen (x, y and w all 0). */
export function eyeOf(m: ArrayLike<number>): [number, number, number] {
  const row = (r: number) => [m[r], m[4 + r], m[8 + r], m[12 + r]]
  const [a, b, c] = [row(0), row(1), row(3)]
  const det = (p: number[], q: number[], s: number[]) =>
    p[0] * (q[1] * s[2] - q[2] * s[1]) - p[1] * (q[0] * s[2] - q[2] * s[0]) + p[2] * (q[0] * s[1] - q[1] * s[0])
  const swap = (p: number[], k: number) => p.slice(0, 3).map((v, i) => (i === k ? -p[3] : v))
  const whole = det(a, b, c)
  return [0, 1, 2].map((k) => det(swap(a, k), swap(b, k), swap(c, k)) / whole) as [number, number, number]
}

/** Whether a box may show on screen: false when all its corners are beyond the same edge. */
export function inView(m: ArrayLike<number>, [x0, y0, z0]: number[], [x1, y1, z1]: number[]): boolean {
  const beyond = [0, 0, 0, 0, 0]
  for (let i = 0; i < 8; i++) {
    const [x, y, z] = [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]
    const at = (r: number) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]
    const [px, py, w] = [at(0), at(1), at(3)]
    if (px < -w) beyond[0]++
    if (px > w) beyond[1]++
    if (py < -w) beyond[2]++
    if (py > w) beyond[3]++
    if (w <= 0) beyond[4]++
  }
  return !beyond.includes(8)
}

/** How far a point is from a box, all in the same unit. */
export function distanceToBox(p: number[], low: number[], high: number[]): number {
  return Math.hypot(...p.map((v, k) => Math.max(low[k] - v, 0, v - high[k])))
}
