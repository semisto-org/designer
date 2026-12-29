// A hedge on the editor's time strip: its age at the moment shown, the band
// of foliage it covers then and the shadow it casts at noon on the
// solstices. Its growth is the 3D view's (relief/hedges.ts), never a second
// one. Pure functions, tested in test/frontend/time.

import { bandHulls, hedgeSizeAt, type HedgeGrowth, type XY } from '../../relief/hedges.ts'
import { isFuture, momentDate, yearsBetween, type Moment, type Timeline } from './moment.ts'
import { noonElevation, type Season } from './growth.ts'

type Properties = Record<string, unknown> | null | undefined

/** Hedges lower than this leave the ground in the light, as a low crown does (growth.ts). */
const SHADING_HEIGHT = 0.8
const M_PER_DEG_LAT = 111_320
const DECLINATION: Record<Season, number> = { june: 23.44, december: -23.44 }

/**
 * Years since the hedge was planted at the moment shown, 'adult' when it
 * is grown (already there, date unknown; or still to plant, shown today at
 * the footprint it will have), null when it is not there yet. A planned
 * hedge goes into the ground at the next planting season, as a planned
 * plant does; one marked done (`built_on`) grows from that day.
 */
export function hedgeAge(properties: Properties, moment: Moment, line: Timeline): number | 'adult' | null {
  const date = momentDate(moment, line)
  if (properties?.planned === true) {
    if (moment === 'arrival') return null
    if (!isFuture(moment)) return 'adult'
    return Math.max(0, yearsBetween(line.nextSeason, date))
  }
  const built = typeof properties?.built_on === 'string' && /^\d{4}-\d{2}-\d{2}/.test(properties.built_on) ? properties.built_on.slice(0, 10) : null
  if (!built) return 'adult'
  const age = yearsBetween(built, date)
  if (age < 0) return moment === 'arrival' ? null : 0
  return age
}

/** Height and width of the hedge at the moment shown, or null when it is not there. */
export function hedgeSizeAtMoment(properties: Properties, growth: HedgeGrowth, moment: Moment, line: Timeline) {
  const age = hedgeAge(properties, moment, line)
  return age == null ? null : hedgeSizeAt(growth, age)
}

type Ring = [number, number][]

/** A [lng, lat] line in metres around its first point (x east, y north), and back. */
function local(line: [number, number][]) {
  const [lng0, lat0] = line[0]
  const kx = M_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180)
  return {
    points: line.map(([lng, lat]) => ({ x: (lng - lng0) * kx, y: (lat - lat0) * M_PER_DEG_LAT })),
    back: (hull: XY[]): Ring => {
      const ring = hull.map(({ x, y }) => [lng0 + x / kx, lat0 + y / M_PER_DEG_LAT] as [number, number])
      if (ring.length) ring.push(ring[0])
      return ring
    },
  }
}

/** The ground the hedge's foliage covers, `width` metres wide, as rings of [lng, lat] (one per segment). */
export function hedgeBand(line: [number, number][], width: number): Ring[] {
  if (line.length < 2 || width <= 0) return []
  const { points, back } = local(line)
  return bandHulls(points, width).filter((h) => h.length >= 3).map(back)
}

/**
 * The shadow the hedge casts on flat ground at solar noon on the solstice:
 * its band pushed away from the sun, from its foot to as far as its top
 * throws, as rings of [lng, lat]. None for a low hedge or a sun under the horizon.
 */
export function hedgeShadow(line: [number, number][], size: { height: number; width: number }, season: Season): Ring[] {
  if (line.length < 2) return []
  const lat = line[0][1]
  // At noon the sun is due south (north under the tropics): the shadow falls the other way.
  return hedgeShadowUnder(line, size, { azimuth: lat >= DECLINATION[season] ? Math.PI : 0, altitude: (noonElevation(lat, season) * Math.PI) / 180 })
}

/** The same shadow under a sun standing anywhere (radians: azimuth from north clockwise, altitude above the horizon). */
export function hedgeShadowUnder(line: [number, number][], size: { height: number; width: number }, sun: { azimuth: number; altitude: number }): Ring[] {
  if (line.length < 2 || size.height < SHADING_HEIGHT || sun.altitude <= Math.PI / 180) return []
  const k = 1 / Math.tan(sun.altitude)
  const { points, back } = local(line)
  return bandHulls(points, size.width, { dx: -Math.sin(sun.azimuth), dy: -Math.cos(sun.azimuth), from: 0, to: k * size.height }).filter((h) => h.length >= 3).map(back)
}
