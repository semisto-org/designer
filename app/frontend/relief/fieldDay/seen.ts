// What one brings back from the land: a stake that stands elsewhere, a level
// measured, a few words. And what it does to the plan, shown before anything
// is changed. Pure, tested in test/frontend/relief.

import { distance, offset, travel, type LngLat } from './geodesy.ts'
import { chainage, downTo, through } from './setOut.ts'
import type { Staking } from './types.ts'

export type SeenThere = {
  /** Where a stake really stands, by its rank. */
  moved: Record<number, LngLat>
  /** Its level against stake 1 as measured (m). */
  levels: Record<number, number>
  remarks: Record<number, string>
  /** Whether the stakes too high or too low go to the level of stake 1. */
  follow: boolean
}
export const NOTHING: SeenThere = { moved: {}, levels: {}, remarks: {}, follow: false }

/** Under this, an A-frame says « level » (m). */
export const LEVEL_ENOUGH_M = 0.02

export type Change = {
  /** Where each stake will stand, null when it stays. */
  to: Array<LngLat | null>
  /** Stakes that go down (or up) to the level, by how many metres on the ground. */
  levelled: Array<{ n: number; metres: number; down: boolean }>
  /** Stakes too high or too low that no short move brings to the level. */
  stubborn: number[]
  /** The new line, its first point again at the end of a closed one; null when nothing moves. */
  line: LngLat[] | null
  length: { before: number; after: number } | null
  /** Highest to lowest stake (m): as the relief believed and as measured; or, when the line goes back to the level, as measured and once moved. */
  drop: { before: number; after: number } | null
}

/**
 * `path`: the line as the map draws it. `fall`: which way and how much the
 * ground goes down at a place (metres per metre, east and north).
 */
export function changeOf(staking: Staking, path: readonly LngLat[], seen: SeenThere, fall: (at: LngLat) => [number, number] | null, level: (at: LngLat) => number | null): Change {
  const stakes = staking.stakes.map((s): LngLat => [s.lng, s.lat])
  const levelled: Change['levelled'] = []
  const stubborn: number[] = []
  const to = stakes.map((at, i): LngLat | null => {
    const stands = seen.moved[i] ?? null
    const measured = seen.levels[i]
    if (!staking.levelLine || !seen.follow || i === 0 || measured == null || Math.abs(measured) < LEVEL_ENOUGH_M) return stands
    const slope = fall(stands ?? at)
    const by = slope && downTo(measured, slope)
    if (!by) { stubborn.push(i + 1); return stands }
    levelled.push({ n: i + 1, metres: Math.hypot(...by), down: measured > 0 })
    return travel(stands ?? at, ...by)
  })
  const moves = to.some((at, i) => at && distance(at, stakes[i]) > 0.01)
  const closed = staking.shape === 'outline' || staking.shape === 'corners'
  const line = moves && staking.shape !== 'points' ? through(path, stakes, to, { closed, square: staking.shape === 'corners' }) : null
  const long = (points: readonly LngLat[]) => chainage(points).slice(-1)[0] ?? 0
  return { to: moves ? to : to.map(() => null), levelled, stubborn, line, length: line ? { before: long(path), after: long(line) } : null, drop: dropOf(staking, seen, to, level) }
}

/** What the model said of the level of the stakes, and what is known of it now. */
function dropOf(staking: Staking, seen: SeenThere, to: ReadonlyArray<LngLat | null>, level: (at: LngLat) => number | null): Change['drop'] {
  const first = staking.stakes[0]
  const origin = level(to[0] ?? [first.lng, first.lat])
  const spread = (values: Array<number | null | undefined>) => { const known = values.filter((v): v is number => v != null); return known.length > 1 ? Math.max(...known) - Math.min(...known) : null }
  const levelled = staking.levelLine && seen.follow
  // Brought back to the level, the line is compared with what the hose said, not with what the relief believed.
  const before = spread(staking.stakes.map((s, i) => (levelled ? seen.levels[i] : null) ?? s.level))
  const after = spread(staking.stakes.map((s, i) => {
    const at = to[i]
    // Where the ground was measured, the model no longer has a say; moved to the level, it stands on it.
    if (seen.levels[i] != null) return levelled && at && Math.abs(seen.levels[i]) >= LEVEL_ENOUGH_M ? 0 : seen.levels[i]
    if (!at || origin == null) return s.level
    const there = level(at)
    return there == null ? s.level : there - origin
  }))
  return before != null && after != null ? { before, after } : null
}

/** What the element remembers of its stakes, once one is back. */
export function remembered(staking: Staking, seen: SeenThere, change: Change, on: string): Record<string, unknown> {
  const levels = Object.fromEntries(Object.entries(seen.levels).filter(([i]) => !change.levelled.some(({ n }) => n === Number(i) + 1)).map(([i, m]) => [String(Number(i) + 1), Math.round(m * 100) / 100]))
  const moved = change.to.flatMap((at, i) => (at ? [i + 1] : []))
  return {
    on: staking.takenOn ?? on, spacing: staking.spacing, fixed: [staking.fixed.a?.key, staking.fixed.b?.key].filter(Boolean),
    stakes: staking.stakes.map((s, i) => (change.to[i] ?? [s.lng, s.lat]).map((v) => Number(v.toFixed(8)))),
    seen: { on, ...(Object.keys(levels).length ? { levels } : {}), ...(moved.length ? { moved } : {}) },
  }
}

/** Metres between where a stake was meant to be and where it stands. */
export const movedBy = (staking: Staking, i: number, to: LngLat) => Math.hypot(...offset([staking.stakes[i].lng, staking.stakes[i].lat], to))
