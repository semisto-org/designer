// The bud of a plant: pulled up, the years go by; its notches are the years
// one looks for. Pure, tested in test/frontend/relief.

import { GROWTH_YEARS } from '../growth.ts'

/** The whole pull, from the year shown today to the thirtieth (px). */
export const PULL_PX = 160
/** Years the bud settles on when it comes near. */
const NOTCHES = [1, 5, 15, 30]
const STICKY = 0.9

export type Notch = { year: number; share: number }

/** The notches above `from`, with their height along the pull (0 to 1). */
export function notches(from: number): Notch[] {
  const span = GROWTH_YEARS - from
  return span <= 0 ? [] : NOTCHES.filter((year) => year > from).map((year) => ({ year, share: (year - from) / span }))
}

/** The whole year at `px` above where the pull began. */
export function pulled(from: number, px: number): number {
  const year = from + (Math.min(PULL_PX, Math.max(0, px)) / PULL_PX) * (GROWTH_YEARS - from)
  const near = notches(from).find((notch) => Math.abs(notch.year - year) < STICKY)
  return near ? near.year : Math.round(year)
}
