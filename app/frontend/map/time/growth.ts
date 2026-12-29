// A plant's size on the 2D map at a moment of the time strip, with the
// growth model of the 3D view (relief/growth.ts), never a second one; and
// the shadow its crown casts at noon in June or December. Pure functions,
// tested in test/frontend/time.

import { crownFormOf, ESPALIER_BEARING, graftTrunk, inLeaf, monthOfDay, plantForm, plantShape, sizeAt, type Graft, type KeptSize, type Measured, type PlantStrata, type PlantTraining } from '../../relief/growth.ts'

/** What the server says of a species or cultivar's growth on this map (PlantingState#growth). */
export type GrowthEntry = { heightM: number; spreadM: number; maturityYears: number; indicative: boolean; crownForm?: string | null }

/** A plant as the 2D map grows it. */
export type GrowingPlant = {
  strata: PlantStrata
  plantType: string | null
  growth: GrowthEntry
  training: PlantTraining
  graft: Graft | null
  /** The size pruning keeps it to (m), or null. */
  kept?: KeptSize | null
  /** An espalier: the direction of its wires (degrees from north), or null. */
  bearing?: number | null
  /** A support plant removed this many years after its planting, or null. */
  supportUntil: number | null
  /** What someone measured on it, or null. */
  measured?: Measured | null
  /** Deciduous, evergreen, semi-evergreen or marcescent, from its sheet (null: unknown). */
  foliage?: string | null
}

/** The key PlantingState#growth uses for a species and its cultivar. */
export const growthKey = (speciesId: number | null, varietyId: number | null) => `${speciesId ?? ''}:${varietyId ?? ''}`

/**
 * Height and spread (m) at `age` years after planting, or null when it is
 * not there (a support plant that gave way). 'adult' is the size it is kept
 * at once grown, whatever its support years.
 */
export function plantSizeAt(plant: GrowingPlant, age: number | 'adult'): { height: number; spread: number } | null {
  const model = {
    strata: plant.strata,
    heightM: plant.growth.heightM,
    spreadM: plant.growth.spreadM,
    maturityYears: plant.growth.maturityYears,
    training: plant.training,
    graft: plant.training === 'free' ? plant.graft : null,
    kept: plant.kept ?? null,
    until: age === 'adult' ? null : plant.supportUntil,
    measured: plant.measured ?? null,
  }
  return sizeAt(model, age === 'adult' ? 1000 : age)
}

export type Season = 'june' | 'december'
export const SEASONS: readonly Season[] = ['june', 'december']

/** The sun's declination at the solstices (degrees). */
const DECLINATION: Record<Season, number> = { june: 23.44, december: -23.44 }

/** Height of the sun above the horizon at solar noon on the solstice (degrees). */
export function noonElevation(lat: number, season: Season): number {
  return 90 - Math.abs(lat - DECLINATION[season])
}

/**
 * Whether the plant is in leaf at noon on that solstice (the leaves'
 * calendar of relief/growth.ts, flipped south of the equator): in December
 * a deciduous tree is bare, its branches let most of the sun through.
 */
export function leafyOn(plant: Pick<GrowingPlant, 'strata' | 'plantType' | 'foliage'> & { growth?: Pick<GrowthEntry, 'crownForm'> }, season: Season, lat: number): boolean {
  const winter = (season === 'december') !== lat < 0
  const form = plantForm(plant.strata, plant.plantType)
  return inLeaf({ foliage: plant.foliage ?? null, form, strata: plant.strata, crownForm: crownFormOf(plant.growth?.crownForm) }, winter ? monthOfDay(12, 21) : monthOfDay(6, 21))
}

/** Crowns lower than this leave the ground in the light, as in the 3D shade (relief/growth.ts). */
const SHADING_CROWN = 0.8

const M_PER_DEG_LAT = 111_320

/**
 * The shadow a plant's crown casts on flat ground at solar noon on the
 * solstice, as a closed ring of [lng, lat]: the exact projection of the
 * crown's ellipsoid (the same volume as the 3D view) along the sun's rays,
 * an ellipse as wide as the crown, stretched away from the sun. Null for a
 * low plant, a climber, or a sun under the horizon.
 */
export function crownShadow(
  at: [number, number], plant: ShadingPlant, size: { height: number; spread: number }, season: Season, steps = 36,
): [number, number][] | null {
  const lat = at[1]
  // At noon the sun is due south of the place (north of it under the tropics): the shadow falls the other way.
  return crownShadowUnder(at, plant, size, { azimuth: lat >= DECLINATION[season] ? Math.PI : 0, altitude: (noonElevation(lat, season) * Math.PI) / 180 }, steps)
}

type ShadingPlant = Pick<GrowingPlant, 'strata' | 'plantType' | 'training' | 'graft' | 'bearing'> & { growth?: Pick<GrowthEntry, 'crownForm'> }

/** The same shadow under a sun standing anywhere (radians: azimuth from north clockwise, altitude above the horizon). */
export function crownShadowUnder(
  [lng, lat]: [number, number], plant: ShadingPlant, size: { height: number; spread: number }, sun: { azimuth: number; altitude: number }, steps = 36,
): [number, number][] | null {
  const form = plantForm(plant.strata, plant.plantType)
  const shape = plantShape(form, plant.strata, size.height, size.spread, plant.training, graftTrunk({ training: plant.training, graft: plant.graft }), crownFormOf(plant.growth?.crownForm))
  if (shape.kind !== 'crown' || shape.centre + shape.half < SHADING_CROWN || shape.radius <= 0) return null
  if (sun.altitude <= Math.PI / 180) return null
  const k = 1 / Math.tan(sun.altitude)
  // The way the shadow falls: away from the sun.
  const [dx, dy] = [-Math.sin(sun.azimuth), -Math.cos(sun.azimuth)]
  // Half-width of the crown as seen from above, in the direction (east, north) of angle `a`: a disc, or the flat ellipse of an espalier.
  const bearing = ((plant.bearing ?? ESPALIER_BEARING) * Math.PI) / 180
  const depth = shape.depth ?? shape.radius
  const offset = k * shape.centre
  const mPerDegLng = M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180)
  const ring: [number, number][] = []
  for (let i = 0; i < steps; i++) {
    const a = (2 * Math.PI * i) / steps
    // The outline of the ellipsoid's projection: its support point in direction `a`.
    const [ux, uy] = [Math.cos(a), Math.sin(a)]
    const [lx, ly] = [Math.sin(bearing), Math.cos(bearing)]
    const l = (ux * lx + uy * ly) * shape.radius ** 2
    const c = (ux * ly - uy * lx) * depth ** 2
    const v = (ux * dx + uy * dy) * (k * shape.half) ** 2
    const reach = Math.sqrt((ux * lx + uy * ly) * l + (ux * ly - uy * lx) * c + (ux * dx + uy * dy) * v) || 1
    const east = dx * offset + (l * lx + c * ly + dx * v) / reach
    const north = dy * offset + (l * ly - c * lx + dy * v) / reach
    ring.push([lng + east / mPerDegLng, lat + north / M_PER_DEG_LAT])
  }
  ring.push(ring[0])
  return ring
}
