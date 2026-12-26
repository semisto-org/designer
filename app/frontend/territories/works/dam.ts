import type { Crest } from './drawing'

/**
 * A grassed earth dam as triangles: a crest three metres wide, gentle sides
 * down to the field, a spillway lined with stones in the middle and, at its
 * foot, the opening the brook goes through. The crest, its height and its
 * place come from the plan; the slope of the sides and the stones are how such
 * dams are usually built.
 */
export const FLOATS = 8
/** Half the crest's width, and metres of side for each metre of height. */
const HALF = 1.5
const SIDE = 2.5
/** The stones: half their width, and how much lower the water goes over (metres). */
const STONES = 4
const LOWER = 0.35
/** How deep the foot goes under the land, so that no gap shows. */
const FOOT = 0.6
/** The opening: half its width and its height. */
const MOUTH = [1.1, 1.3]

type Vector = [number, number]
/** Along the dam: where, the way across it, the land, the top, whether stones cover it. */
type Rib = { at: Vector; across: Vector; ground: number; top: number; stones: boolean }

export const GRASS = 0
export const STONE = 1
export const DARK = 2

/**
 * `points`: the crest in metres, x east and y south. Each corner: x, y, the
 * land there, its height over it, the normal, what it is made of.
 */
export function damMesh(points: Vector[], { grounds, top, opening }: Pick<Crest, 'grounds' | 'top' | 'opening'>): number[] {
  if (points.length < 2) return []
  const ribs = ribsOf(points, grounds, top, opening)
  const corners: number[] = []
  const triangle = (a: number[], b: number[], c: number[], stuff: number) => {
    const [u, v] = [b, c].map((p) => [p[0] - a[0], p[1] - a[1], p[2] + p[3] - a[2] - a[3]])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const long = Math.hypot(...n) || 1
    const up = n[2] < 0 ? -1 : 1
    for (const p of [a, b, c]) corners.push(...p, ...n.map((k) => (k * up) / long), stuff)
  }
  const quad = (a: number[], b: number[], c: number[], d: number[], stuff: number) => { triangle(a, b, c, stuff); triangle(a, c, d, stuff) }
  // Foot, crest, crest, foot: x, y, the land, metres over it.
  const cut = ({ at, across, ground, top: high }: Rib) => {
    const tall = Math.max(high - ground, 0.2)
    const place = (away: number, over: number) => [at[0] + across[0] * away, at[1] + across[1] * away, ground, over]
    return [place(-HALF - tall * SIDE, -FOOT), place(-HALF, tall), place(HALF, tall), place(HALF + tall * SIDE, -FOOT)]
  }
  for (let k = 1; k < ribs.length; k++) {
    const [a, b] = [cut(ribs[k - 1]), cut(ribs[k])]
    const stuff = ribs[k - 1].stones && ribs[k].stones ? STONE : GRASS
    for (let j = 0; j < 3; j++) quad(a[j], b[j], b[j + 1], a[j + 1], stuff)
  }
  // Its two ends, and the dark mouth on either side.
  for (const rib of [ribs[0], ribs[ribs.length - 1]]) { const [a, b, c, d] = cut(rib); quad(a, b, c, d, GRASS) }
  const low = ribs.reduce((a, b) => (Math.hypot(b.at[0] - points[opening][0], b.at[1] - points[opening][1]) < Math.hypot(a.at[0] - points[opening][0], a.at[1] - points[opening][1]) ? b : a))
  const tall = Math.max(low.top - low.ground, 0.2)
  const along: Vector = [-low.across[1], low.across[0]]
  const mouth = Math.min(MOUTH[1], tall * 0.7)
  for (const way of [-1, 1]) {
    // Standing a little out of the side, where the side is as high as the mouth.
    const away = way * (HALF + (tall - mouth) * SIDE + 0.25)
    const place = (beside: number, over: number, out = 0) => [low.at[0] + low.across[0] * (away + way * out) + along[0] * beside, low.at[1] + low.across[1] * (away + way * out) + along[1] * beside, low.ground, over]
    quad(place(-MOUTH[0] - 0.6, -FOOT), place(MOUTH[0] + 0.6, -FOOT), place(MOUTH[0] + 0.6, mouth + 0.4), place(-MOUTH[0] - 0.6, mouth + 0.4), STONE)
    quad(place(-MOUTH[0], -FOOT, 0.15), place(MOUTH[0], -FOOT, 0.15), place(MOUTH[0], mouth, 0.15), place(-MOUTH[0], mouth, 0.15), DARK)
  }
  return corners
}

/** The crest's points and, around the opening, those of the stones. */
function ribsOf(points: Vector[], grounds: number[], top: number, opening: number): Rib[] {
  const far = points.map(() => 0)
  for (let k = 1; k < points.length; k++) far[k] = far[k - 1] + Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1])
  const total = far[far.length - 1]
  const middle = Math.min(Math.max(far[opening] ?? total / 2, STONES + 1), Math.max(total - STONES - 1, STONES + 1))
  const stones = total > 4 * STONES ? [middle - STONES - 1, middle - STONES, middle + STONES, middle + STONES + 1] : []
  const stops = [...new Set([...far, ...stones])].sort((a, b) => a - b).filter((at, k, all) => k === 0 || at - all[k - 1] > 0.05)
  return stops.map((stop) => {
    const k = Math.max(1, far.findIndex((at) => at >= stop - 1e-6))
    const share = (stop - far[k - 1]) / (far[k] - far[k - 1] || 1)
    const mix = (a: number, b: number) => a + (b - a) * share
    const inside = stones.length > 0 && stop >= stones[1] - 1e-6 && stop <= stones[2] + 1e-6
    // The way across is that of the crest around, so that the sides do not cross in a bend.
    const [before, after] = [points[Math.max(k - 2, 0)], points[Math.min(k + 1, points.length - 1)]]
    const long = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1
    return {
      at: [mix(points[k - 1][0], points[k][0]), mix(points[k - 1][1], points[k][1])], across: [-(after[1] - before[1]) / long, (after[0] - before[0]) / long],
      ground: mix(grounds[k - 1], grounds[k]), top: inside ? top - Math.min(LOWER, (top - Math.min(...grounds)) / 3) : top, stones: inside,
    }
  })
}
