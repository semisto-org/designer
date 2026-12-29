// The halo of a plant in hand: the crown it will have, and the ground it
// will shade over a whole day of December and of June. Pure, in grid metres
// (x east, y south), tested in test/frontend/relief.

import type { SunPosition } from '../sun.ts'
import type { Spot } from './drain.ts'

const RAD = Math.PI / 180
/** Under this height the sun's shadows run too far and too pale to count. */
const LOW_SUN = 9 * RAD
/** Sides of the shaded outline. */
const SIDES = 72

/** The sun every twenty minutes of a day, high enough to throw a shadow that counts. */
export function daySuns(
  year: number, month: number, day: number, lat: number, lng: number,
  position: (date: Date, lat: number, lng: number) => SunPosition,
): SunPosition[] {
  const start = Date.UTC(year, month - 1, day) - (lng / 15) * 3_600_000
  const suns: SunPosition[] = []
  for (let k = 0; k < 72; k++) {
    const sun = position(new Date(start + k * 1_200_000), lat, lng)
    if (sun.altitude > LOW_SUN) suns.push(sun)
  }
  // The winter sun of the North hardly climbs that high: its noon still counts.
  if (!suns.length) {
    let best: SunPosition | null = null
    for (let k = 0; k < 72; k++) {
      const sun = position(new Date(start + k * 1_200_000), lat, lng)
      if (sun.altitude > 0.02 && (!best || sun.altitude > best.altitude)) best = sun
    }
    if (best) suns.push(best)
  }
  return suns
}

/** The middle of the day, when the sun counts most: what a row takes away from its neighbours. */
export function middaySuns(suns: readonly SunPosition[]): SunPosition[] {
  const middle = suns.filter((sun) => Math.abs(sun.azimuth - Math.PI) < 32 * RAD)
  return middle.length ? middle : [...suns]
}

/**
 * The outline of the ground a crown shades at some time of the day: around
 * its foot, each direction as far as the longest shadow reaches. `falls`:
 * how far the ground drops (m) between the foot and a spot: downhill, a
 * shadow runs longer.
 */
export function dayShade(foot: Spot, radius: number, height: number, suns: readonly SunPosition[], falls?: (p: Spot) => number): Spot[] {
  if (!(radius > 0) || !(height > 0) || !suns.length) return []
  const throws = suns.map((sun) => {
    const [dx, dy] = [-Math.sin(sun.azimuth), Math.cos(sun.azimuth)]
    const slope = Math.tan(sun.altitude)
    let reach = Math.min(200, height / slope)
    if (falls) {
      // Two steps are enough to find where the ray meets the slope.
      for (let k = 0; k < 2; k++) reach = Math.min(200, Math.max(radius, (height + falls({ x: foot.x + dx * reach, y: foot.y + dy * reach })) / slope))
    }
    // The top of a crown is narrower than its middle: the tip of the shadow ends inside its disc.
    const far = Math.max(0, reach - radius * 0.7)
    return { x: dx * far, y: dy * far }
  })
  return Array.from({ length: SIDES }, (_, i) => {
    const angle = (i / SIDES) * 2 * Math.PI
    const [ux, uy] = [Math.cos(angle), Math.sin(angle)]
    let best = radius
    for (const t of throws) best = Math.max(best, capsuleReach(t.x, t.y, radius, ux, uy))
    return { x: foot.x + ux * best, y: foot.y + uy * best }
  })
}

/** From the foot, how far a ray stays inside the strip from the foot to `t`, `radius` wide on each side. */
function capsuleReach(tx: number, ty: number, radius: number, ux: number, uy: number): number {
  const along = tx * ux + ty * uy
  const across = Math.abs(tx * uy - ty * ux)
  if (along <= 0) return radius
  if (across <= radius) return along + Math.sqrt(radius * radius - across * across)
  // Out through the side of the strip.
  const length = Math.hypot(tx, ty)
  return (radius * length) / across
}

export function ringAround(centre: Spot, radius: number, sides = 48): Spot[] {
  return Array.from({ length: sides }, (_, i) => {
    const angle = (i / sides) * 2 * Math.PI
    return { x: centre.x + Math.cos(angle) * radius, y: centre.y + Math.sin(angle) * radius }
  })
}
