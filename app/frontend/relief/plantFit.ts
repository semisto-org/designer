// Whether a spot suits a plant, read from the relief while it is placed in
// 3D: its sun at noon in June (the relief, the buildings and the plants of
// the year shown), its wetness and its frost pocket (station.ts), against
// the exposures, soil moisture and flowering months of its catalogue sheet.
// Everything here is a model: a spot that does not plainly suit the plant
// asks the person to go and look (`checks`), on the day that tells.
// Pure functions, no three.js: tested in test/frontend/relief.

import type { FrostClass, WetnessClass } from './station.ts'
import type { Underfoot } from './underfoot.ts'

/** What the catalogue says the plant needs (PlantSpecies exposures, soil_moisture, flowering months). */
export type PlantNeeds = {
  exposures: string[]
  soilMoisture: string[]
  flowering?: number[]
  /** Its stratum: an aquatic plant is at home in a pond. */
  strata?: string
  /** The coldest zone it stands (USDA, 1 to 13), null when its sheet does not say. */
  hardinessZone?: number | null
}

/** What the relief says of a spot. `sunJune`: in the sun at solar noon on 21 June, null when unknown. */
export type SpotReading = {
  sunJune: boolean | null
  wetness: WetnessClass | null
  frost: FrostClass | null
  /** What already stands there. */
  underfoot?: Underfoot | null
  /** Something within its reach it could go up: a wall, a fence, a pergola, a grown tree. Null when nobody looked. */
  support?: boolean | null
  /** The hardiness zone of the place, null when unknown. */
  zone?: number | null
}

export type FitTone = 'good' | 'warn' | 'bad'
/** One thing said about the spot; `key` under relief.page.plant_tool.fit.*. */
export type FitNote = { key: string; tone: FitTone }
/** When to go and see: a June noon, after a heavy rain, a spring frost morning. */
export type FitCheck = 'june_noon' | 'after_rain' | 'spring_frost'
export type FitLevel = 'good' | 'fair' | 'poor' | 'unknown'
export type PlantFit = { level: FitLevel; notes: FitNote[]; checks: FitCheck[] }

/** The plant's moisture classes, driest first. */
const PLANT_WET: Record<string, number> = { dry: 0, moist: 1, wet: 2, waterlogged: 3 }
/** The relief's wetness classes on the same scale (fresh ground suits a « frais » plant). */
const SITE_WET: Record<WetnessClass, number> = { dry: 0, fresh: 1, moist: 2, wet: 3 }
/** Flowers this early meet the late frosts of a cold pocket. */
const EARLY_FLOWERS = [2, 3, 4, 5]
/** In a dip that is only cooler, those of May are mostly past it. */
const FIRST_FLOWERS = [2, 3, 4]
/** Where cold air settles, a winter night goes about a zone lower: what is hardy to the place's own zone, or one below it, is at its limit. */
const MILD_ZONE = 8
/** Wood goes down to a tank; a herb needs a spade's depth over it. */
const LOW = new Set(['herbaceous', 'ground_cover', 'root'])

/** A sun lover: in the shade at noon in June, it will not fruit. */
export const needsSun = ({ exposures }: Pick<PlantNeeds, 'exposures'>): boolean => exposures.includes('sun') && !exposures.includes('partial-shade') && !exposures.includes('shade')

export function plantFit(needs: PlantNeeds, spot: SpotReading): PlantFit {
  const notes: FitNote[] = []
  const checks = new Set<FitCheck>()

  // A pond, a building or a path is there: its sun and its soil say nothing any more.
  const { underfoot } = spot
  const inWater = underfoot === 'pond' || underfoot === 'basin' || underfoot === 'river'
  const likesWet = needs.strata === 'aquatic' || needs.soilMoisture.some((m) => m === 'wet' || m === 'waterlogged')
  // Dug to hold the rain: a willow likes it, an apple tree drowns there. Over a buried tank, what has shallow roots may grow.
  const dug = underfoot === 'ditch' && likesWet
  const overTank = underfoot === 'tank' && !!needs.strata && LOW.has(needs.strata)
  const atHome = inWater && needs.strata === 'aquatic'
  if (underfoot && !atHome && !dug && !overTank) return { level: 'poor', notes: [{ key: `${inWater || underfoot === 'ditch' ? 'in' : 'on'}_${underfoot}`, tone: 'bad' }], checks: [] }
  if (atHome) notes.push({ key: 'in_water', tone: 'good' })

  // Sun: a sun lover in the shade at midsummer noon will not fruit there.
  const exposures = new Set(needs.exposures)
  if (spot.sunJune != null && exposures.size) {
    const sunOnly = needsSun(needs)
    const shadeOnly = exposures.has('shade') && !exposures.has('sun') && !exposures.has('partial-shade')
    if (spot.sunJune) {
      if (shadeOnly) { notes.push({ key: 'sun_for_shade', tone: 'warn' }); checks.add('june_noon') }
      else notes.push({ key: 'sun', tone: 'good' })
    } else if (sunOnly) {
      notes.push({ key: 'shade_for_sun', tone: 'bad' })
      checks.add('june_noon')
    } else {
      notes.push({ key: 'shade_ok', tone: 'good' })
    }
  }

  // Water: how far the spot's wetness lies from what the plant likes.
  const likes = needs.soilMoisture.map((m) => PLANT_WET[m]).filter((v): v is number => v != null)
  if (dug) notes.push({ key: 'ditch_ok', tone: 'good' })
  else if (spot.wetness && likes.length && !atHome) {
    const site = SITE_WET[spot.wetness]
    const distance = Math.min(...likes.map((v) => Math.abs(v - site)))
    const wetter = likes.every((v) => v < site)
    if (distance === 0) notes.push({ key: 'soil_match', tone: 'good' })
    else {
      notes.push({ key: wetter ? 'soil_wetter' : 'soil_drier', tone: distance === 1 ? 'warn' : 'bad' })
      checks.add('after_rain')
    }
  }

  if (overTank) notes.push({ key: 'over_tank', tone: 'warn' })
  if (needs.strata === 'vine' && spot.support === false) notes.push({ key: 'no_support', tone: 'warn' })

  // Hardiness: what the winters of the place already kill needs no pocket.
  const { hardinessZone: hardy } = needs
  if (hardy != null && spot.zone != null && hardy > spot.zone) notes.push({ key: 'too_cold', tone: 'bad' })
  // Frost: where cold air settles on clear nights, the flowers of spring and what is barely hardy here suffer first.
  else if ((spot.frost === 'high' || spot.frost === 'moderate') && !atHome) {
    const months = needs.flowering ?? []
    const early = spot.frost === 'high' ? EARLY_FLOWERS : FIRST_FLOWERS
    const key = months.some((m) => early.includes(m)) ? (spot.frost === 'high' ? 'frost_flowers' : 'cool_flowers')
      : hardy != null && hardy >= (spot.zone ?? MILD_ZONE) - 1 ? 'frost_tender'
        : hardy == null || !months.length ? 'frost_unsaid'
          : spot.frost === 'high' ? 'frost_pocket' : null
    if (key) { notes.push({ key, tone: 'warn' }); checks.add('spring_frost') }
  }

  const level: FitLevel = notes.some((n) => n.tone === 'bad') ? 'poor'
    : notes.some((n) => n.tone === 'warn') ? 'fair'
      : notes.length ? 'good' : 'unknown'
  return { level, notes, checks: [...checks] }
}

/**
 * The shadow of a crown on flat ground, as a polygon (grid metres, x east,
 * y SOUTH): the crown's disc, and its copy thrown away from the sun, joined
 * by their outer tangents. `crownBottom`/`crownTop` in metres above the ground.
 */
export function crownShadow(
  x: number, y: number, radius: number, crownBottom: number, crownTop: number,
  sun: { azimuth: number; altitude: number }, segments = 16,
): Array<{ x: number; y: number }> {
  if (sun.altitude <= 0.02 || radius <= 0) return []
  // Away from the sun: azimuth from north clockwise, y grows southward.
  const dx = -Math.sin(sun.azimuth)
  const dy = Math.cos(sun.azimuth)
  const reach = (h: number) => Math.min(200, h / Math.tan(sun.altitude))
  const near = reach(crownBottom)
  const far = reach(crownTop)
  const a = { x: x + dx * near, y: y + dy * near }
  const b = { x: x + dx * Math.max(near, far - radius), y: y + dy * Math.max(near, far - radius) }
  // Half circle around `a` on the sun's side, half circle around `b` beyond.
  const base = Math.atan2(dy, dx)
  const ring: Array<{ x: number; y: number }> = []
  for (let i = 0; i <= segments; i++) {
    const t = base + Math.PI / 2 + (i / segments) * Math.PI
    ring.push({ x: a.x + Math.cos(t) * radius, y: a.y + Math.sin(t) * radius })
  }
  for (let i = 0; i <= segments; i++) {
    const t = base - Math.PI / 2 + (i / segments) * Math.PI
    ring.push({ x: b.x + Math.cos(t) * radius, y: b.y + Math.sin(t) * radius })
  }
  return ring
}

type Day = { year: number; month: number; day: number }
type SunAt = (date: Date, lat: number, lng: number) => { azimuth: number; altitude: number }

/** The moment the sun is at its highest on a day (solar noon), sampled every 5 minutes around midday UTC. */
export function noonAt(date: Day, lat: number, lng: number, position: SunAt): Date {
  // Solar noon falls near 12:00 minus the longitude's hours.
  const guess = Date.UTC(date.year, date.month - 1, date.day, 12) - (lng / 15) * 3_600_000
  let best = { at: new Date(guess), altitude: position(new Date(guess), lat, lng).altitude }
  for (let k = -24; k <= 24; k++) {
    const at = new Date(guess + k * 300_000)
    const { altitude } = position(at, lat, lng)
    if (altitude > best.altitude) best = { at, altitude }
  }
  return best.at
}

/** The sun at that moment. */
export const noonSun = (date: Day, lat: number, lng: number, position: SunAt) => position(noonAt(date, lat, lng, position), lat, lng)

/** What the clock says there when the sun of 21 June is at its highest, to the ten minutes: 13 h 40 in Belgium, not midday. In minutes since midnight. */
export function juneNoonClock(lat: number, lng: number, timeZone: string, position: SunAt): number {
  const at = noonAt({ year: new Date().getUTCFullYear(), month: 6, day: 21 }, lat, lng, position)
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at)
  const [hour, minute] = ['hour', 'minute'].map((type) => Number(parts.find((part) => part.type === type)?.value))
  return Math.round((hour * 60 + minute) / 10) * 10
}
