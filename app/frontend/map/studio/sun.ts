// The sun one holds above the land (map/studio/Sky): its hour and season,
// where it stands then, and the shadow a crown throws on flat ground. Pure
// functions, tested in test/frontend/studio.

import { sunPosition } from '../../relief/sun.ts'

export type SunSeason = 'june' | 'equinox' | 'december'
export const SUN_SEASONS: readonly SunSeason[] = ['june', 'equinox', 'december']

const DAY: Record<SunSeason, [number, number]> = { june: [5, 21], equinox: [8, 22], december: [11, 21] }

/** The clock of the place: minutes after midnight, in the viewer's own time zone, on that season's day of `year`. */
export function sunDate(season: SunSeason, minutes: number, year: number): Date {
  const [month, day] = DAY[season]
  return new Date(year, month, day, Math.floor(minutes / 60), Math.round(minutes % 60))
}

export type HeldSun = { azimuth: number; altitude: number }

export const heldSun = (season: SunSeason, minutes: number, year: number, [lng, lat]: [number, number]): HeldSun =>
  sunPosition(sunDate(season, minutes, year), lat, lng)

const STEP = 5

/** Minutes of sunrise and sunset over a flat horizon, to five minutes; null when the sun never rises or never sets. */
export function daylight(season: SunSeason, year: number, at: [number, number]): { rise: number; set: number } | null {
  let rise: number | null = null
  let set: number | null = null
  let before = heldSun(season, 0, year, at).altitude > 0
  if (before) return null
  for (let m = STEP; m < 24 * 60; m += STEP) {
    const up = heldSun(season, m, year, at).altitude > 0
    if (up && !before) rise = m
    if (!up && before) set = m
    before = up
  }
  return rise != null && set != null ? { rise, set } : null
}

/** Where the sun sits along its arc: 0 at sunrise, 1 at sunset. */
export const alongArc = (minutes: number, { rise, set }: { rise: number; set: number }) =>
  Math.min(1, Math.max(0, (minutes - rise) / (set - rise)))

/** The minute a place on the arc stands for, to the quarter of an hour. */
export function minuteAt(along: number, { rise, set }: { rise: number; set: number }): number {
  const minutes = rise + Math.min(1, Math.max(0, along)) * (set - rise)
  return Math.min(set, Math.max(rise, Math.round(minutes / 15) * 15))
}

/** « 14 h », « 9 h 15 ». */
export function clockParts(minutes: number): { hours: number; minutes: string | null } {
  const rounded = Math.round(minutes)
  const rest = rounded % 60
  return { hours: Math.floor(rounded / 60), minutes: rest ? String(rest).padStart(2, '0') : null }
}

/** Lower than this (radians, about 5°) every shadow is longer than the garden: nothing useful to draw. */
export const LOWEST_SUN = 0.09
