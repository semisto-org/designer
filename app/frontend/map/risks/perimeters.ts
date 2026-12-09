// The « Périmètres de sécurité » of a map (C18 and C19, Eric, December
// 2026), as shapes in metres around what is drawn: the strip kept clear
// under an overhead power line, the band to keep clear around a zone that
// burns easily, and the circle a tree would reach if it fell. Pure
// functions, tested in test/frontend/risks; the overlays give them the
// heights of the time strip's moment.

import { buffer, circle, featureCollection } from '@turf/turf'
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from 'geojson'

/** Server defaults (Networks::PowerCorridor, Risks::Assessment). */
export const DEFAULT_CLEARANCE_M = 3
export const DEFAULT_FIRE_BUFFER_M = 20

type Properties = Record<string, unknown>
type Drawn = { id?: number | string; geometry: Geometry; properties: Properties }
export type PerimeterKind = 'corridor' | 'fire' | 'fall'
export type Perimeters = FeatureCollection<Polygon | MultiPolygon, { kind: PerimeterKind; id: number | string | null; metres: number }>

const positive = (value: unknown): number | null => {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  return Number.isFinite(number) && number > 0 ? number : null
}

/** An electric line drawn overhead with its height: its height and the strip kept clear on each side. */
export function overheadLine(properties: Properties): { heightM: number; clearanceM: number } | null {
  if (properties.kind !== 'electric_line' || properties.buried !== false) return null
  const heightM = positive(properties.height_m)
  if (!heightM) return null
  return { heightM, clearanceM: positive(properties.clearance_m) ?? DEFAULT_CLEARANCE_M }
}

/** A zone marked at fire risk: the width of the band to keep clear around it. */
export function fireBuffer(properties: Properties): number | null {
  if (properties.kind !== 'land_cover' || properties.fire_risk !== true) return null
  return positive(properties.fire_buffer_m) ?? DEFAULT_FIRE_BUFFER_M
}

function around(feature: Drawn, metres: number, kind: PerimeterKind): Feature<Polygon | MultiPolygon, { kind: PerimeterKind; id: number | string | null; metres: number }> | null {
  try {
    const shape = buffer({ type: 'Feature', geometry: feature.geometry, properties: {} }, metres, { units: 'meters', steps: 12 })
    if (!shape || (shape.geometry.type !== 'Polygon' && shape.geometry.type !== 'MultiPolygon')) return null
    return { type: 'Feature', geometry: shape.geometry, properties: { kind, id: feature.id ?? null, metres } }
  } catch {
    return null
  }
}

/** The strip under each overhead line (C18). */
export function corridorBands(features: Drawn[]): Perimeters {
  return featureCollection(features.flatMap((feature) => {
    const line = feature.geometry.type === 'LineString' ? overheadLine(feature.properties) : null
    const band = line && around(feature, line.clearanceM, 'corridor')
    return band ? [band] : []
  }))
}

/** The band around each zone at fire risk (C19). */
export function fireBands(features: Drawn[]): Perimeters {
  return featureCollection(features.flatMap((feature) => {
    const metres = feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon' ? fireBuffer(feature.properties) : null
    const band = metres && around(feature, metres, 'fire')
    return band ? [band] : []
  }))
}

/** The ground a tree of `heightM` would reach if it fell (C19). */
export function fallCircle(center: [number, number], heightM: number, id: number | string | null = null) {
  const shape = circle(center, heightM, { units: 'meters', steps: 48 })
  return { type: 'Feature' as const, geometry: shape.geometry, properties: { kind: 'fall' as PerimeterKind, id, metres: heightM } }
}

/** Trees tall enough to count: a fall circle under this height says nothing. */
export const FALL_MIN_HEIGHT_M = 4
export const FALL_STRATA = ['canopy', 'sub_canopy']
