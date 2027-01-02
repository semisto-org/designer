// The closed shape of a loop drawn by hand: the hand passes its start, or
// crosses its own way; what is kept is one outline that never crosses itself.
// Pure, in grid metres, tested in test/frontend/relief.

import type { Spot } from './drain.ts'
import { areaOf } from './planting.ts'

function crossing(a: Spot, b: Spot, c: Spot, d: Spot): Spot | null {
  const [rx, ry, sx, sy] = [b.x - a.x, b.y - a.y, d.x - c.x, d.y - c.y]
  const base = rx * sy - ry * sx
  if (Math.abs(base) < 1e-12) return null
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / base
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / base
  return t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9 ? { x: a.x + rx * t, y: a.y + ry * t } : null
}

/** The largest loop of a hand's way, closed: its loose ends and its small knots left out. */
export const closedLoop = (way: readonly Spot[]): Spot[] => loopOf(way).ring

/** The same, with the largest of the loops it leaves out (m²): a figure of eight has two of a size. */
export function loopOf(way: readonly Spot[]): { ring: Spot[]; leftM2: number } {
  let leftM2 = 0
  let ring = way.length > 2 && Math.hypot(way[0].x - way[way.length - 1].x, way[0].y - way[way.length - 1].y) < 1e-6 ? way.slice(0, -1) : [...way]
  // Each pass undoes one crossing; a scribble has a few at most.
  for (let pass = 0; pass < 12; pass++) {
    const cut = firstCrossing(ring)
    if (!cut) return { ring, leftM2 }
    const { i, j, at } = cut
    const inner = [at, ...ring.slice(i + 1, j + 1)]
    const outer = [...ring.slice(0, i + 1), at, ...ring.slice(j + 1)]
    const [within, around] = [areaOf(inner), areaOf(outer)]
    leftM2 = Math.max(leftM2, Math.min(within, around))
    ring = within >= around ? inner : outer
  }
  return { ring, leftM2 }
}

function firstCrossing(ring: readonly Spot[]): { i: number; j: number; at: Spot } | null {
  const n = ring.length
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const at = crossing(ring[i], ring[i + 1], ring[j], ring[(j + 1) % n])
      if (at) return { i, j, at }
    }
  }
  return null
}
