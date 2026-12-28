import { formatArea, formatNumber, t } from '@/lib/i18n'
import { measure } from '@/map/editor/measure'
import { SOAKAWAY_VOID } from '@/map/water/collection'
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

/** Share of a basin's area × depth that holds water: steep walls (a pond's gentle banks hold 0.5). */
export const BASIN_SHAPE = 0.8
/** Summer evaporation of open water, m per day (about 4 mm in July in Belgium). */
const SUMMER_EVAPORATION_M = 0.004

/** Water a soakaway takes at once (m³): a cylinder of gravel. */
export function soakawayVolume(p: Record<string, unknown>): number | null {
  const diameter = num(p.diameter_m)
  const depth = num(p.depth_m)
  return diameter && depth ? Math.PI * (diameter / 2) ** 2 * depth * SOAKAWAY_VOID : null
}

/** Half-moons of a feature: one for a point, one every `spacing_m` along a line. */
export function halfMoonCount(p: Record<string, unknown>, m: { length: number | null }): number | null {
  if (m.length == null) return 1
  const spacing = num(p.spacing_m)
  return spacing ? Math.floor(m.length / spacing) + 1 : null
}

// Formulas of the `computed` entries of the element library. Each returns
// null when an input is missing: never a number without its data.
const FORMULAS: Record<string, (p: Record<string, unknown>, m: { area: number | null; length: number | null }) => string | null> = {
  pond_volume: (p, m) => (m.area != null && num(p.depth_m) != null ? volume(m.area * num(p.depth_m)! * 0.5) : null),
  swale_volume: (p, m) =>
    (p.use == null || p.use === 'swale') && m.length != null && num(p.width_m) != null && num(p.depth_m) != null ? volume(m.length * num(p.width_m)! * num(p.depth_m)! * 0.5) : null,
  bank_soil: (p, m) =>
    m.length != null && num(p.width_m) != null && num(p.height_m) != null ? volume(m.length * num(p.width_m)! * num(p.height_m)! * 0.5) : null,
  half_moon_count: (p, m) => {
    const count = halfMoonCount(p, m)
    return count == null ? null : t('drawing.computed.half_moons', { count })
  },
  half_moon_volume: (p, m) => {
    const count = halfMoonCount(p, m)
    const diameter = num(p.diameter_m)
    const depth = num(p.depth_m)
    if (count == null || !diameter || !depth) return null
    return volume(count * (Math.PI * (diameter / 2) ** 2 / 2) * depth * 0.5)
  },
  gravity_pressure: (p) => {
    const height = num(p.above_ground_m)
    return height ? t('drawing.computed.pressure_from_height', { pressure: bar(height * BAR_PER_M), height: `${formatNumber(height)} m` }) : null
  },
  // A cistern drawn as an outline: its area × its water depth, straight walls (its capacity field then no longer counts).
  tank_volume: (p, m) => (m.area != null && num(p.depth_m) != null ? volume(m.area * num(p.depth_m)!) : null),
  basin_volume: (p, m) => (m.area != null && num(p.depth_m) != null ? volume(m.area * num(p.depth_m)! * BASIN_SHAPE) : null),
  basin_evaporation: (_p, m) => (m.area != null ? volume(m.area * SUMMER_EVAPORATION_M) : null),
  soakaway_volume: (p) => {
    const value = soakawayVolume(p)
    return value == null ? null : volume(value)
  },
  rain_garden_volume: (p, m) => (m.area != null && num(p.depth_m) != null ? volume(m.area * num(p.depth_m)!) : null),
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
    const value = FORMULAS[key]?.(feature.properties, m)
    if (value == null) return []
    return [{ key, label: t(`drawing.computed.${key}.label`), hint: t(`drawing.computed.${key}.hint`), value }]
  })
}
