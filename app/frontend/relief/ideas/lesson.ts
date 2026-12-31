// What the difference between two ideas means on this land, in the order it
// matters to someone who will live with it: the sun of a place as the trees
// grow, the height of the water, what the works keep, what there is to buy.
// Only what was counted is said. Pure, tested in test/frontend/relief.

import { DAYS, YEARS, type Day, type Year } from './figures.ts'
import { isVegetables, type PlacePair } from './places.ts'

type Two<T> = readonly [T, T]
/** The first or the second idea. */
type Which = 0 | 1

export type Facts = {
  /** Nothing differs yet. */
  same: boolean
  places: readonly PlacePair[]
  hours: Two<Partial<Record<Year, Partial<Record<Day, Record<string, number>>>>>>
  /** m³ kept of the storm, and what the ponds had before it. */
  held: Two<number | null>
  before: Two<number | null>
  /** Altitudes (m): the highest pond of each, and the vegetable garden. */
  ponds: Two<number | null>
  /** The land (m²) whose water comes down to that pond, once it is known. */
  reach: Two<number | null | undefined>
  garden: { name: string; altitude: number } | null
  plants: Two<number | null>
}

/** The land (m²) that feeds the higher pond, and the other. */
export type Reach = { its: number; other: number }

export type Lesson =
  | { is: 'same' }
  /** `more`: the idea with more sun there. `grows`: nearly nothing of it shows at year 5. `short`: under six hours in the other. */
  | { is: 'sun'; more: Which; place: PlacePair; year: Year; day: Day; hours: number; grows: boolean; short: boolean }
  /** The water of one comes down to the garden by itself, the other's has to be carried up. */
  | { is: 'falls'; idea: Which; metres: number; garden: string; reach: Reach | null }
  | { is: 'higher'; idea: Which; metres: number; reach: Reach | null }
  | { is: 'held'; more: Which; m3: number }
  /** Both keep as much, and their ponds were full before the storm: what differs is the land that feeds each, unless it was just said. */
  | { is: 'full'; fed: Two<number> | null }
  | { is: 'fewer'; idea: Which; plants: number }

/** Below that, the model does not know which has more. */
const SUN_H = 1
const HELD_M3 = 1
const RISE_M = 1
/** What vegetables ask for in June. */
export const VEGETABLES_H = 6

export function lessons(facts: Facts): Lesson[] {
  if (facts.same) return [{ is: 'same' }]
  const higher = height(facts)
  return [sun(facts), higher, water(facts, higher), buying(facts)].filter((one) => one != null)
}

function sun({ places, hours }: Facts): Lesson | null {
  let best: Extract<Lesson, { is: 'sun' }> | null = null
  const at = (idea: Which, year: Year, day: Day, key: string) => hours[idea][year]?.[day]?.[key]
  for (const place of places) {
    if (!place.first || !place.second) continue
    for (const year of YEARS) {
      for (const day of DAYS) {
        const [a, b] = [at(0, year, day, place.key), at(1, year, day, place.key)]
        if (a == null || b == null) continue
        const gap = Math.abs(a - b)
        if (gap < SUN_H || (best && gap <= best.hours)) continue
        const [young, other] = [at(0, YEARS[0], day, place.key), at(1, YEARS[0], day, place.key)]
        best = {
          is: 'sun', more: a > b ? 0 : 1, place, year, day, hours: gap,
          grows: year !== YEARS[0] && young != null && other != null && Math.abs(young - other) < gap / 3,
          short: day === 'summer' && isVegetables(place.name) && Math.min(a, b) < VEGETABLES_H && Math.max(a, b) >= VEGETABLES_H,
        }
      }
    }
  }
  return best
}

function height({ ponds: [a, b], garden, reach: fed }: Facts): Extract<Lesson, { is: 'falls' | 'higher' }> | null {
  if (a == null || b == null || Math.abs(a - b) < RISE_M) return null
  const [idea, top, low] = a > b ? [0 as const, a, b] : [1 as const, b, a]
  const [its, other] = [fed[idea], fed[1 - idea]]
  const reach = its && other ? { its, other } : null
  if (garden && top - garden.altitude >= RISE_M && low <= garden.altitude) return { is: 'falls', idea, metres: top - garden.altitude, garden: garden.name, reach }
  return { is: 'higher', idea, metres: top - low, reach }
}

function water({ held: [a, b], before, reach: [one, other] }: Facts, higher: ReturnType<typeof height>): Lesson | null {
  if (a == null || b == null) return null
  if (Math.abs(a - b) >= HELD_M3) return { is: 'held', more: a > b ? 0 : 1, m3: Math.abs(a - b) }
  return (before[0] ?? 0) > 0 && (before[1] ?? 0) > 0 && before[0] !== before[1] ? { is: 'full', fed: one && other && !higher?.reach ? [one, other] : null } : null
}

function buying({ plants: [a, b] }: Facts): Lesson | null {
  if (a == null || b == null || a === b) return null
  return { is: 'fewer', idea: a < b ? 0 : 1, plants: Math.abs(a - b) }
}
