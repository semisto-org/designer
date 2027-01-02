// What a spot offers a plant, and which plants to propose there first
// (map/studio/PlantFirst). Pure functions, tested in test/frontend/studio.

import { daylight, heldSun, LOWEST_SUN, type HeldSun, type SunSeason } from './sun.ts'

/** Hours of sun in June and in December, and the metres left before the nearest adult crown (null: nothing near). */
export type Spot = { june: number; december: number; room: number | null }

const STEP = 30

/** Hours of sun a day at a spot, by half hours, under what throws a shadow there. */
export function hoursOfSun(season: SunSeason, year: number, at: [number, number], shaded: (sun: HeldSun) => boolean): number {
  const day = daylight(season, year, at)
  if (!day) return 0
  let lit = 0
  for (let m = day.rise + STEP / 2; m < day.set; m += STEP) {
    const sun = heldSun(season, m, year, at)
    if (sun.altitude >= LOWEST_SUN && !shaded(sun)) lit += STEP
  }
  return Math.round(lit / 60)
}

/** The catalogue's word for that much sun in June. */
export const exposureOf = (hours: number) => (hours >= 7 ? 'sun' : hours >= 4 ? 'partial-shade' : 'shade')

type Grown = { crownM: number; exposures: string[]; edibleRating?: number | null }

/** Its adult crown stays clear of the ones around, give or take a little overlap. */
export const fits = (plant: Pick<Grown, 'crownM'>, spot: Spot) => spot.room == null || plant.crownM / 2 <= spot.room + 0.5

/** The plants that fit and like the light first, one's own palette before the catalogue; the order given within a rank. */
export function rankPlants<T>(choices: T[], spot: Spot, of: (choice: T) => Grown, mine: (choice: T) => boolean): T[] {
  const light = exposureOf(spot.june)
  const score = (choice: T) => {
    const plant = of(choice)
    // Where nothing fits, the smallest come first.
    return (fits(plant, spot) ? 4 : -plant.crownM / 10) + (plant.exposures.length === 0 ? 1 : plant.exposures.includes(light) ? 2 : 0) + (mine(choice) ? 1.5 : 0) + (plant.edibleRating ?? 0) / 10
  }
  return choices.map((choice, index) => ({ choice, index, score: score(choice) })).sort((a, b) => b.score - a.score || a.index - b.index).map((c) => c.choice)
}
