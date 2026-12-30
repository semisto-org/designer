// Pulling an outline or a line into another shape. A building keeps its
// square corners, a swale its level (RepairHand), a line of few points bends at
// them; a line drawn by hand, all points, gives way around the hand as a rope
// would. Pure, in grid metres, tested in test/frontend/relief.

import type { Spot } from '../stroke/drain.ts'

/** Up to so many points, each is a corner one takes; past that, the line gives way as a whole. */
export const CORNERS_MOST = 14
/** So many places to take a line drawn by hand. */
const BENDS = 8

/** `corner`: one point. `side`: between two corners, a new one is made there. `bend`: the line gives way around it. `edge`: a side of a rectangle. */
export type Grip = { is: 'corner' | 'side' | 'bend' | 'edge'; index: number; at: Spot }
export type Outline = { line: readonly Spot[]; closed: boolean; square: boolean }

const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)
const half = (a: Spot, b: Spot): Spot => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/** Four corners, square to within three degrees: a building, a tank, a bed of planks. */
export function isSquare(ring: readonly Spot[]): boolean {
  return ring.length === 4 && ring.every((p, i) => {
    const [a, b] = [ring[(i + 3) % 4], ring[(i + 1) % 4]]
    const [u, v] = [far(a, p), far(b, p)]
    return u > 0.05 && v > 0.05 && Math.abs((a.x - p.x) * (b.x - p.x) + (a.y - p.y) * (b.y - p.y)) / (u * v) < 0.055
  })
}

export function gripsOf({ line, closed, square }: Outline): Grip[] {
  const n = line.length
  if (square) return line.flatMap((at, index): Grip[] => [{ is: 'corner', index, at }, { is: 'edge', index, at: half(at, line[(index + 1) % n]) }])
  if (n <= CORNERS_MOST) {
    return [
      ...line.map((at, index): Grip => ({ is: 'corner', index, at })),
      ...line.slice(0, closed ? n : n - 1).map((at, index): Grip => ({ is: 'side', index, at: half(at, line[(index + 1) % n]) })),
    ]
  }
  const at = lengths(line, closed)
  const total = at[at.length - 1]
  const count = closed ? BENDS : BENDS - 1
  return Array.from({ length: BENDS }, (_, k) => {
    const s = (k / count) * total
    let index = at.findIndex((d) => d >= s - 1e-6)
    if (index < 0 || index >= n) index = closed ? 0 : n - 1
    return { is: 'bend' as const, index, at: line[index] }
  })
}

/** Anywhere on the outline is a place to take it: the grip there, and how far it is (m). */
export function gripNear({ line, closed, square }: Outline, p: Spot): { grip: Grip; metres: number } {
  let best = { index: 0, at: line[0], metres: Infinity }
  const n = line.length
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b] = [line[i], line[(i + 1) % n]]
    const [ux, uy] = [b.x - a.x, b.y - a.y]
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * ux + (p.y - a.y) * uy) / (ux * ux + uy * uy || 1)))
    const at = { x: a.x + ux * t, y: a.y + uy * t }
    const metres = far(p, at)
    if (metres < best.metres) best = { index: i, at, metres }
  }
  const { index, at, metres } = best
  if (square) return { grip: { is: 'edge', index, at }, metres }
  if (n <= CORNERS_MOST) return { grip: { is: 'side', index, at }, metres }
  const next = (index + 1) % n
  return { grip: { is: 'bend', index: far(at, line[index]) <= far(at, line[next]) ? index : next, at }, metres }
}

/** The outline once the grip was pulled to `to`; its points left where they were are the very same objects. */
export function pulled(outline: Outline, grip: Grip, to: Spot): Spot[] {
  const { line, closed, square } = outline
  if (square) return stretched(line, grip, to)
  if (grip.is === 'corner') return line.map((p, i) => (i === grip.index ? to : p))
  if (grip.is === 'side') return [...line.slice(0, grip.index + 1), to, ...line.slice(grip.index + 1)]
  // The rope: what is near the hand goes with it, what is far does not move.
  const at = lengths(line, closed)
  const total = at[at.length - 1]
  const reach = Math.max(total / (closed ? 5 : 3.5), 0.5)
  const s0 = at[grip.index]
  const [dx, dy] = [to.x - line[grip.index].x, to.y - line[grip.index].y]
  return line.map((p, i) => {
    let d = Math.abs(at[i] - s0)
    if (closed) d = Math.min(d, total - d)
    if (d >= reach) return p
    const share = Math.cos((d / reach) * (Math.PI / 2)) ** 2
    return { x: p.x + dx * share, y: p.y + dy * share }
  })
}

/** Distance of each point from the first; a ring's last figure is its whole length. */
function lengths(line: readonly Spot[], closed: boolean): number[] {
  const at = [0]
  for (let i = 1; i < line.length; i++) at.push(at[i - 1] + far(line[i - 1], line[i]))
  if (closed) at.push(at[at.length - 1] + far(line[line.length - 1], line[0]))
  return at
}

/** The least a side of a building may be (m). */
const SIDE_M = 0.5

/** A corner or a side of a rectangle goes to the hand, the opposite one stays: it remains a rectangle. */
function stretched(ring: readonly Spot[], { is, index }: Grip, to: Spot): Spot[] {
  const at = (k: number) => ring[(index + k) % 4]
  const [origin, next, across] = [at(0), at(1), at(2)]
  const u = unit(origin, next)
  const v = unit(next, across)
  if (is === 'edge') {
    // The side from `index` to the next one slides away from the other.
    const deep = far(next, across)
    const by = Math.min(deep - SIDE_M, (to.x - origin.x) * v.x + (to.y - origin.y) * v.y)
    return ring.map((p, i) => (i === index || i === (index + 1) % 4 ? { x: p.x + v.x * by, y: p.y + v.y * by } : p))
  }
  // `across` stays; the two others follow each along its own side.
  const [a, b] = [(to.x - across.x) * u.x + (to.y - across.y) * u.y, (to.x - across.x) * v.x + (to.y - across.y) * v.y]
  const [long, deep] = [Math.min(-SIDE_M, a), Math.min(-SIDE_M, b)]
  const corner = (p: number, q: number) => ({ x: across.x + u.x * p + v.x * q, y: across.y + u.y * p + v.y * q })
  const out = [...ring]
  out[index] = corner(long, deep)
  out[(index + 1) % 4] = corner(0, deep)
  out[(index + 3) % 4] = corner(long, 0)
  return out
}

const unit = (a: Spot, b: Spot) => { const d = far(a, b) || 1; return { x: (b.x - a.x) / d, y: (b.y - a.y) / d } }
