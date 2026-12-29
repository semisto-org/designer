// What one brings back from the land: a stake that stands elsewhere, a level
// measured, a few words. And what it does to the plan, shown before anything
// is changed. Pure, tested in test/frontend/relief.

import { distance, offset, travel, type LngLat } from './geodesy.ts'
import { chainage, downTo, through } from './setOut.ts'
import type { Seen, Staking } from './types.ts'

/** By rank on the page, not by number: the page of a long line starts at stake 22. */
export type SeenThere = {
  /** Where a stake really stands. */
  moved: Record<number, LngLat>
  /** Its level against the first stake of the page as measured (m). */
  levels: Record<number, number>
  remarks: Record<number, string>
  /** Whether the stakes too high or too low go to the level of the first one. */
  follow: boolean
}
export const NOTHING: SeenThere = { moved: {}, levels: {}, remarks: {}, follow: false }

/** Under this, an A-frame says « level » (m). */
export const LEVEL_ENOUGH_M = 0.02
/** From this on, a line measured off the level no longer spreads its water (m). */
const OFF_LEVEL_M = 0.05

/** The level a stake stands at (m), and who says so: the relief, the hose, or the move that brought it to the level. */
export type Stands = { m: number; how: 'relief' | 'measured' | 'level' }

export type Change = {
  /** Where each stake will stand, null when it stays. */
  to: Array<LngLat | null>
  /** Stakes that go down (or up) to the level, by how many metres on the ground. */
  levelled: Array<{ n: number; metres: number; down: boolean }>
  /** Stakes too high or too low that no short move brings to the level. */
  stubborn: number[]
  /** The level of each stake where it will stand, null where nobody knows. */
  stands: Array<Stands | null>
  /** What the relief alone says of each, where it will stand. */
  relief: Array<number | null>
  /** The new line, its first point again at the end of a closed one; null when nothing moves. */
  line: LngLat[] | null
  length: { before: number; after: number } | null
  /** Highest to lowest stake (m): as the relief believed and as measured; or, when the line goes back to the level, as measured and once moved. */
  drop: { before: number; after: number } | null
  /** A line that should be level and will clearly not be: by how much, and where its water will run to. */
  offLevel: { m: number; low: number } | null
}

const flatOf = (staking: Staking) => staking.stakes.map((s): LngLat => [s.lng, s.lat])
/** Every stake of the work, and the rank of the page's first one among them. */
const wholeOf = (staking: Staking) => ({ whole: staking.part?.whole ?? flatOf(staking), first: (staking.part?.from ?? 1) - 1 })

/** What was read outside on an earlier day, by rank on this page. */
export function knownLevels({ stakes, seen }: Staking): Array<Stands | null> {
  return stakes.map(({ n }, i) => {
    if (!i) return null
    if (seen?.levelled?.includes(n)) return { m: 0, how: 'level' }
    const m = seen?.levels?.[n]
    return m == null ? null : { m, how: 'measured' }
  })
}

/**
 * `path`: the line as the map draws it. `fall`: which way and how much the
 * ground goes down at a place (metres per metre, east and north).
 */
export function changeOf(staking: Staking, path: readonly LngLat[], seen: SeenThere, fall: (at: LngLat) => [number, number] | null, level: (at: LngLat) => number | null): Change {
  const stakes = flatOf(staking)
  const levelled: Change['levelled'] = []
  const stubborn: number[] = []
  const to = stakes.map((at, i): LngLat | null => {
    const stands = seen.moved[i] ?? null
    const measured = seen.levels[i]
    if (!staking.levelLine || !seen.follow || i === 0 || measured == null || Math.abs(measured) < LEVEL_ENOUGH_M) return stands
    const { n } = staking.stakes[i]
    const slope = fall(stands ?? at)
    const by = slope && downTo(measured, slope)
    if (!by) { stubborn.push(n); return stands }
    levelled.push({ n, metres: Math.hypot(...by), down: measured > 0 })
    return travel(stands ?? at, ...by)
  })
  const moves = to.some((at, i) => at && distance(at, stakes[i]) > 0.01)
  const closed = staking.shape === 'outline' || staking.shape === 'corners'
  const { whole, first } = wholeOf(staking)
  const line = moves && staking.shape !== 'points' ? through(path, whole, whole.map((_, k) => to[k - first] ?? null), { closed, square: staking.shape === 'corners' }) : null
  const long = (points: readonly LngLat[]) => chainage(points).slice(-1)[0] ?? 0
  const relief = believed(staking, to, level)
  const stands = standing(staking, seen, to, levelled, relief)
  const drop = dropOf(staking, seen, stands)
  return {
    to: moves ? to : to.map(() => null), levelled, stubborn, stands, relief, line, drop,
    length: line ? { before: long(path), after: long(line) } : null, offLevel: offLevel(staking, stands, drop),
  }
}

/** The relief's levels against the first stake: those the server gave, read again where one of the two moved. */
function believed(staking: Staking, to: ReadonlyArray<LngLat | null>, level: (at: LngLat) => number | null): Change['relief'] {
  const [first] = staking.stakes
  const origin = level(to[0] ?? [first.lng, first.lat])
  return staking.stakes.map((stake, i) => {
    if (!i || (!to[i] && !to[0])) return stake.level ?? null
    const there = level(to[i] ?? [stake.lng, stake.lat])
    return origin == null || there == null ? null : there - origin
  })
}

/** Where the ground was measured, the model no longer has a say; moved to the level, a stake stands on it. */
function standing(staking: Staking, seen: SeenThere, to: ReadonlyArray<LngLat | null>, levelled: Change['levelled'], relief: Change['relief']): Change['stands'] {
  const before = knownLevels(staking)
  return staking.stakes.map(({ n }, i): Stands | null => {
    if (levelled.some((one) => one.n === n)) return { m: 0, how: 'level' }
    if (seen.levels[i] != null) return { m: seen.levels[i], how: 'measured' }
    if (!to[i] && !to[0] && before[i]) return before[i]
    const m = relief[i]
    return m == null ? null : { m, how: 'relief' }
  })
}

const spread = (values: ReadonlyArray<number | null | undefined>) => {
  const known = values.filter((v): v is number => v != null)
  return known.length > 1 ? Math.max(...known) - Math.min(...known) : null
}

/** What the model said of the level of the stakes, and what is known of it now. */
function dropOf(staking: Staking, seen: SeenThere, stands: Change['stands']): Change['drop'] {
  const old = knownLevels(staking)
  // Brought back to the level, the line is compared with what the hose said, not with what the relief believed.
  const before = spread(staking.stakes.map((s, i) => (staking.levelLine && seen.follow ? seen.levels[i] : null) ?? old[i]?.m ?? s.level))
  const after = spread(stands.map((one) => one?.m))
  return before != null && after != null ? { before, after } : null
}

/** Said when it is measured, or when the stakes were moved farther off than the relief can doubt. */
function offLevel(staking: Staking, stands: Change['stands'], drop: Change['drop']): Change['offLevel'] {
  if (!staking.levelLine || !drop) return null
  const measured = spread([0, ...stands.map((one) => (one && one.how !== 'relief' ? one.m : null))]) ?? 0
  const drawn = drop.after > drop.before + LEVEL_ENOUGH_M && drop.after >= Math.max(0.1, staking.tolerance?.m ?? 0) ? drop.after : 0
  if (Math.max(measured, drawn) < OFF_LEVEL_M) return null
  const low = stands.reduce((best, one, i) => (one && one.m < (stands[best]?.m ?? Infinity) ? i : best), 0)
  return { m: drop.after, low: staking.stakes[low].n }
}

/**
 * What the element remembers of its stakes, once one is back. What was
 * measured stays written even when the stake then moved to the level, and
 * so does what an earlier day measured where nothing moved since. `saved`:
 * what it remembered until now (the other pages of a long line).
 */
export function remembered(staking: Staking, seen: SeenThere, change: Change, on: string, saved?: unknown): Record<string, unknown> {
  const { whole, first } = wholeOf(staking)
  const old: Partial<Seen> = staking.seen ?? {}
  const here = new Map(staking.stakes.map(({ n }, i) => [n, i]))
  // Where a stake moved, or the first one all levels start from, an old figure says nothing any more.
  const holds = (n: number) => { const i = here.get(n); return i == null || (!change.to[i] && !change.to[0] && seen.levels[i] == null) }
  const levels = {
    ...Object.fromEntries(Object.entries(old.levels ?? {}).filter(([n]) => holds(Number(n)))),
    ...Object.fromEntries(Object.entries(seen.levels).map(([i, m]) => [String(staking.stakes[Number(i)].n), Math.round(m * 100) / 100])),
  }
  const levelled = [...(old.levelled ?? []).filter(holds), ...change.levelled.map(({ n }) => n)].sort((p, q) => p - q)
  const moved = [...new Set([...(old.moved ?? []), ...change.to.flatMap((at, i) => (at ? [staking.stakes[i].n] : []))])].sort((p, q) => p - q)
  const page = { on: staking.takenOn ?? on, fixed: [staking.fixed.a?.key, staking.fixed.b?.key].filter(Boolean) }
  const parts = staking.kept ? (saved as { parts?: Record<string, unknown> } | undefined)?.parts : undefined
  return {
    spacing: staking.spacing, ...(staking.part ? { parts: { ...parts, [staking.part.n]: page } } : page),
    stakes: whole.map((at, k) => (change.to[k - first] ?? at).map((v) => Number(v.toFixed(8)))),
    seen: { on, ...(Object.keys(levels).length ? { levels } : {}), ...(levelled.length ? { levelled } : {}), ...(moved.length ? { moved } : {}) },
  }
}

/** Metres between where a stake was meant to be and where it stands. */
export const movedBy = (staking: Staking, i: number, to: LngLat) => Math.hypot(...offset([staking.stakes[i].lng, staking.stakes[i].lat], to))
