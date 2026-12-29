// How a path climbs: its slope read along the line, stretch by stretch, and
// whether a barrow gets up it. Pure, in grid metres, tested in
// test/frontend/relief.

import type { Spot } from './drain.ts'
import { paced } from './curve.ts'

export type PathKind = 'path' | 'track'
/** easy: one goes up without thinking of it; hard: one pushes; steep: too much for a loaded barrow, or a car on wet gravel. */
export type Climb = 'easy' | 'hard' | 'steep'

/**
 * Slopes, in %, up to which a path is easy, then hard. An assumption, not a
 * rule: 8 % (1 m up in 12) is what a ramp for wheels usually keeps under, and
 * a loaded barrow is pushed up to about 15 % over a few metres; a car climbs a
 * dry gravel track to about 15 %, and starts to spin on a wet one past 10 %.
 * To be felt on the land, barrow in hand: the words say so (« ≈ »).
 */
export const CLIMBS: Record<PathKind, { easy: number; hard: number }> = {
  path: { easy: 8, hard: 15 },
  track: { easy: 10, hard: 15 },
}
/** Under this (%), a path is as good as flat. */
export const FLAT_PCT = 2
/** The slope is the one a barrow meets, over this length (m): the relief's own grain is not a hill. */
const STRETCH_M = 4
const PACE_M = 1

export type Stretch = { climb: Climb; points: Spot[] }
export type Profile = {
  /** The line cut where its slope changes class. */
  stretches: Stretch[]
  /** The steepest place: how steep (%), over how many metres, where, and the point after it. */
  steepest: { pct: number; lengthM: number; at: Spot; next: Spot } | null
}

export const climbOf = (kind: PathKind, pct: number): Climb => (pct <= CLIMBS[kind].easy ? 'easy' : pct <= CLIMBS[kind].hard ? 'hard' : 'steep')

export function profileOf(kind: PathKind, line: readonly Spot[], heightAt: (p: Spot) => number | null): Profile {
  const { points, at } = paced(line, PACE_M)
  const heights = points.map(heightAt)
  if (points.length < 2) return { stretches: [], steepest: null }
  const total = at[at.length - 1]
  const height = (s: number) => {
    let [low, i] = [1, at.length - 1]
    while (low < i) {
      const mid = (low + i) >> 1
      if (at[mid] < s) low = mid + 1
      else i = mid
    }
    const [a, b] = [heights[i - 1], heights[i]]
    if (a == null || b == null) return null
    const t = Math.min(1, Math.max(0, (s - at[i - 1]) / (at[i] - at[i - 1] || 1)))
    return a + (b - a) * t
  }
  // The slope around each point, whichever way one walks.
  const slopes = at.map((s) => {
    const from = Math.max(0, Math.min(s - STRETCH_M / 2, total - STRETCH_M))
    const to = Math.min(total, from + STRETCH_M)
    const [low, high] = [height(from), height(to)]
    return low == null || high == null ? null : (Math.abs(high - low) / (to - from)) * 100
  })
  const stretches: Stretch[] = []
  for (let i = 1; i < points.length; i++) {
    const climb = climbOf(kind, Math.max(slopes[i - 1] ?? 0, slopes[i] ?? 0))
    const last = stretches[stretches.length - 1]
    if (last?.climb === climb) last.points.push(points[i])
    else stretches.push({ climb, points: [points[i - 1], points[i]] })
  }
  let top = -1
  slopes.forEach((pct, i) => { if (pct != null && (top < 0 || pct > slopes[top]!)) top = i })
  if (top < 0) return { stretches, steepest: null }
  // As far as it stays nearly as steep.
  const most = slopes[top]!
  let [first, last] = [top, top]
  while (first > 0 && (slopes[first - 1] ?? 0) >= most * 0.8) first--
  while (last < slopes.length - 1 && (slopes[last + 1] ?? 0) >= most * 0.8) last++
  const lengthM = Math.min(total, Math.max(at[last] - at[first], Math.min(STRETCH_M, total)))
  const middle = Math.min((first + last) >> 1, points.length - 2)
  return { stretches, steepest: { pct: most, lengthM, at: points[middle], next: points[middle + 1] } }
}
