// What one idea gives on this land, counted: the hours of direct sun of a few
// places at a year of the plan, the water its works hold after a storm. Same
// surfaces, same crowns, same storm as the view shows (relief/sun.ts,
// growth.ts, rainRun.ts). Heavy: run in a worker (ideas.worker.ts), the year
// looked at first. Pure, tested in test/frontend/relief.

import type { Geometry } from 'geojson'
import { polygonMask, toGrid, type GridMeta } from '../grid.ts'
import { plantShade, type ScenePlant } from '../growth.ts'
import { heldAfter, type RainLand, type Storm } from '../rainRun.ts'
import { sunHours } from '../sun.ts'

/** The years of the plan compared. */
export const YEARS = [5, 15, 30] as const
export type Year = (typeof YEARS)[number]
/** The longest and the shortest day. */
export type Day = 'summer' | 'winter'
export const DAYS: readonly Day[] = ['summer', 'winter']

/** The storm of the notebook of the first hour: 30 mm in an hour, on a soil neither dry nor soaked. */
export const STORM: Storm = { intensity: 30, duration: 60, soilState: 'normal' }

export type SunLand = {
  meta: GridMeta
  /** What the sun reads before the plants: the land with its trees, its roofs. */
  base: ArrayLike<number>
  plants: ScenePlant[]
  altitudes: Float32Array
  lat: number
  lng: number
  /** The start of each day (ms) and its month for the leaves. */
  days: Record<Day, { start: number; month: number }>
}

export type Ask = { sun: SunLand; rain: RainLand; places: Array<{ key: string; geometry: Geometry }>; first: Year }
export type Told =
  | { is: 'sun'; year: Year; day: Day; hours: Record<string, number>; daylight: number }
  /** `beforeM3`: what the ponds had in them already. */
  | { is: 'water'; heldM3: number; beforeM3: number }
  | { is: 'end' }

/** The cells of a place: those inside its outline, else the one it stands on. */
export function cellsOf(meta: GridMeta, geometry: Geometry): number[] {
  const surface = geometry.type === 'Polygon' || geometry.type === 'MultiPolygon'
  const cells: number[] = []
  if (surface) polygonMask(meta, geometry).forEach((inside, i) => { if (inside) cells.push(i) })
  if (cells.length) return cells
  const at = geometry.type === 'Point' ? geometry.coordinates : geometry.type === 'Polygon' ? geometry.coordinates[0][0] : null
  if (!at) return []
  const { x, y } = toGrid(meta, at)
  const [c, r] = [Math.round(x / meta.cellSizeM), Math.round(y / meta.cellSizeM)]
  return c >= 0 && r >= 0 && c < meta.cols && r < meta.rows ? [r * meta.cols + c] : []
}

/** Hours of direct sun on each place, on average over it, on one day of one year. */
export async function sunOn({ meta, base, plants, altitudes, lat, lng, days }: SunLand, places: ReadonlyArray<{ key: string; cells: readonly number[] }>, year: Year, day: Day): Promise<{ hours: Record<string, number>; daylight: number }> {
  const { cols, rows, cellSizeM } = meta
  const { heights, cover } = plantShade(base, cols, rows, cellSizeM, plants, altitudes, year, days[day].month)
  const { hours, daylight } = await sunHours(heights, cols, rows, cellSizeM, lat, lng, new Date(days[day].start), { cover })
  return {
    hours: Object.fromEntries(places.flatMap(({ key, cells }) => (cells.length ? [[key, cells.reduce((sum, i) => sum + hours[i], 0) / cells.length]] : []))),
    daylight,
  }
}

/** Counts it all, telling each figure as it comes: the year looked at, the water, then the other years. */
export async function count({ sun, rain, places: asked, first }: Ask, tell: (told: Told) => void): Promise<void> {
  const places = asked.map(({ key, geometry }) => ({ key, cells: cellsOf(sun.meta, geometry) }))
  const year = async (one: Year) => { for (const day of DAYS) tell({ is: 'sun', year: one, day, ...(await sunOn(sun, places, one, day)) }) }
  if (places.length) await year(first)
  const { held, before } = await heldAfter(rain, STORM)
  tell({ is: 'water', heldM3: held, beforeM3: before })
  if (places.length) for (const other of YEARS) if (other !== first) await year(other)
  tell({ is: 'end' })
}
