import { formatArea, formatNumber, t } from '@/lib/i18n'
import { measure } from '@/map/editor/measure'
import { waterCapacity } from '@/map/water/capacity'
import { pontoonGeometry } from '@/map/drawing/pontoonShape'
import { displayGeometry } from '@/map/zones/zones'
import type { MapFeature } from '@/types'
import type { ElementSpec } from '@/types/drawing'

export type ComputedValue = { key: string; label: string; value: string; hint: string }

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

function volume(m3: number): string {
  const liters = t('drawing.computed.liters', { value: formatNumber(Math.round(m3 * 1000)) })
  if (m3 < 1) return liters
  return `${t('drawing.computed.cubic_meters', { value: formatNumber(Math.round(m3 * 10) / 10) })} (${liters})`
}

/** Static pressure of a column of water: about 0.1 bar per metre (WaterLinks::Report). */
export const BAR_PER_M = 0.0981

export function bar(value: number): string {
  return t('drawing.computed.bar', { value: formatNumber(Math.round(value * 100) / 100) })
}

/** Summer evaporation of open water, m per day (about 4 mm in July in Belgium). */
const SUMMER_EVAPORATION_M = 0.004

/** Half-moons of a feature: one for a point, one every `spacing_m` along a line. */
export function halfMoonCount(p: Record<string, unknown>, m: { length: number | null }): number | null {
  if (m.length == null) return 1
  const spacing = num(p.spacing_m)
  return spacing ? Math.floor(m.length / spacing) + 1 : null
}

/** What a work holds: the figure of the 3D rain, the catchment and the plan. */
function waterVolume(p: Record<string, unknown>, _m: unknown, feature: MapFeature): string | null {
  const capacity = waterCapacity(feature.properties.kind, p, feature.geometry)
  return capacity == null ? null : volume(capacity)
}

// Formulas of the `computed` entries of the element library. Each returns
// null when an input is missing: never a number without its data.
const FORMULAS: Record<string, (p: Record<string, unknown>, m: { area: number | null; length: number | null }, feature: MapFeature) => string | null> = {
  pond_volume: waterVolume,
  swale_volume: waterVolume,
  bank_soil: (p, m) =>
    m.length != null && num(p.width_m) != null && num(p.height_m) != null ? volume(m.length * num(p.width_m)! * num(p.height_m)! * 0.5) : null,
  half_moon_count: (p, m) => {
    const count = halfMoonCount(p, m)
    return count == null ? null : t('drawing.computed.half_moons', { count })
  },
  half_moon_volume: waterVolume,
  gravity_pressure: (p) => {
    const height = num(p.above_ground_m)
    return height ? t('drawing.computed.pressure_from_height', { pressure: bar(height * BAR_PER_M), height: `${formatNumber(height)} m` }) : null
  },
  // A cistern drawn as an outline: its area × its water depth, straight walls (its capacity field then no longer counts).
  tank_volume: (p, m, feature) => (m.area != null && num(p.depth_m) != null ? waterVolume(p, m, feature) : null),
  basin_volume: waterVolume,
  basin_evaporation: (_p, m) => (m.area != null ? volume(m.area * SUMMER_EVAPORATION_M) : null),
  soakaway_volume: waterVolume,
  rain_garden_volume: waterVolume,
  raised_bed_soil: (p, m) => (m.area != null && num(p.height_m) != null ? volume(m.area * num(p.height_m)!) : null),
  deck_area: (_p, m) => (m.area ? formatArea(m.area) : null),
  // A heap settles as a cone.
  heap_volume: (p) => {
    const [diameter, height] = [num(p.diameter_m), num(p.height_m)]
    return diameter && height ? volume((Math.PI * (diameter / 2) ** 2 * height) / 3) : null
  },
  stacked_wood: (p) => {
    const [length, width, height] = [num(p.length_m), num(p.width_m), num(p.height_m)]
    return length && width && height ? t('drawing.computed.steres', { value: formatNumber(length * width * height) }) : null
  },
  hedge_plants: (p, m) => {
    const spacing = num(p.spacing_m)
    const rows = num(p.rows)
    if (m.length == null || !spacing || !rows) return null
    return t('drawing.computed.plants', { count: (Math.floor(m.length / spacing) + 1) * rows })
  },
  paddock_density: (p, m) => {
    const headcount = num(p.headcount)
    if (m.area == null || !headcount) return null
    return t('drawing.computed.per_head', { value: formatArea(m.area / headcount) })
  },
}

/** Derived values of a feature (pond volume, plants for a hedge…). */
export function computedValues(feature: MapFeature, spec: ElementSpec): ComputedValue[] {
  const m = measure(spec.kind === 'pontoon' ? pontoonGeometry(feature) : displayGeometry(feature))
  return spec.computed.flatMap((key) => {
    const value = FORMULAS[key]?.(feature.properties, m, feature)
    if (value == null) return []
    return [{ key, label: t(`drawing.computed.${key}.label`), hint: t(`drawing.computed.${key}.hint`), value }]
  })
}
