/**
 * The crowns of the maquette's trees, as small meshes the shader bends into
 * a broad oak or a pointed spruce (shaders.ts). Each corner is a direction
 * from the crown's middle, plus what it is part of (0 the crown, 1 the
 * trunk, 2 a spray of leaves, 3 the crown behind the sprays); then, for a
 * spray, how far it is from there and its place on the spray.
 */
export const CORNER_BYTES = 36
export type Mesh = { corners: Float32Array<ArrayBuffer>; order: Uint16Array<ArrayBuffer> }

/** A ball of triangles; `cuts` splits the twenty faces that many times (0: 20 triangles, 1: 80; -1: eight only, for woods far away); `sprays` of leaves stand out of it. */
export function crown(cuts: number, trunk: boolean, sprays = 0): Mesh {
  const g = (1 + Math.sqrt(5)) / 2
  let points: number[][] = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(unit)
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  if (cuts < 0) {
    points = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
    faces = [0, 1, 2, 3].flatMap((i) => [[i, (i + 1) % 4, 4], [(i + 1) % 4, i, 5]])
  }
  for (let cut = 0; cut < cuts; cut++) {
    const middles = new Map<string, number>()
    const middle = (a: number, b: number) => {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`
      const known = middles.get(key)
      if (known != null) return known
      points.push(unit([0, 1, 2].map((k) => points[a][k] + points[b][k])))
      middles.set(key, points.length - 1)
      return points.length - 1
    }
    points = [...points]
    faces = faces.flatMap(([a, b, c]) => {
      const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)]
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]
    })
  }
  const none = [0, 0, 0, 0, 0]
  const corners = points.flatMap((p) => [...p, sprays ? 3 : 0, ...none])
  const order = faces.flat()
  if (trunk) {
    const sides = 5
    const first = points.length
    for (let i = 0; i < sides; i++) {
      const [x, y] = [Math.cos((i / sides) * 2 * Math.PI), Math.sin((i / sides) * 2 * Math.PI)]
      corners.push(x, y, 0, 1, ...none, x, y, 1, 1, ...none)
      const [a, b] = [first + i * 2, first + ((i + 1) % sides) * 2]
      order.push(a, b, b + 1, a, b + 1, a + 1)
    }
  }
  for (let i = 0; i < sprays; i++) {
    // Evenly around the crown (a sunflower's spiral), each turned its own way.
    const z = 1 - (2 * (i + 0.5)) / sprays
    const around = i * Math.PI * (3 - Math.sqrt(5))
    const out = [Math.sqrt(1 - z * z) * Math.cos(around), Math.sqrt(1 - z * z) * Math.sin(around), z]
    const lean = unit([out[0] + Math.sin(i * 12.9) * 0.9, out[1] + Math.sin(i * 78.2) * 0.9, out[2] + Math.sin(i * 37.7) * 0.9])
    const a = unit(cross(lean, Math.abs(lean[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]))
    const b = cross(lean, a)
    const first = corners.length / 9
    // Fewer sprays are larger, and cover the crown as well.
    const half = (0.36 + 0.12 * Math.sin(i * 5.3)) * Math.sqrt(70 / sprays)
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) corners.push(...out, 2, ...a.map((k, n) => (k * u + b[n] * v) * half), u, v)
    // Both sides.
    order.push(first, first + 1, first + 2, first, first + 2, first + 3, first, first + 2, first + 1, first, first + 3, first + 2)
  }
  return { corners: new Float32Array(corners), order: new Uint16Array(order) }
}

function unit(p: number[]): number[] {
  const length = Math.hypot(...p)
  return p.map((v) => v / length)
}

function cross(a: number[], b: number[]): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
