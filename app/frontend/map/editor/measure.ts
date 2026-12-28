import { area as turfArea, length as turfLength } from '@turf/turf'
import type { Geometry } from 'geojson'

/** Area (m²) for polygons, length (m) for lines and polygon perimeters. */
export function measure(geometry: Geometry): { area: number | null; length: number | null } {
  const feature = { type: 'Feature' as const, geometry, properties: {} }
  switch (geometry.type) {
    case 'Polygon':
    case 'MultiPolygon': {
      const rings = geometry.type === 'Polygon' ? [geometry.coordinates[0]] : geometry.coordinates.map((p) => p[0])
      const perimeter = rings.reduce(
        (sum, ring) => sum + turfLength({ type: 'Feature', geometry: { type: 'LineString', coordinates: ring }, properties: {} }, { units: 'meters' }),
        0,
      )
      return { area: turfArea(feature), length: perimeter }
    }
    case 'LineString':
    case 'MultiLineString':
      return { area: null, length: turfLength(feature, { units: 'meters' }) }
    default:
      return { area: null, length: null }
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10

/** Stored values of a saved measure (shown on the map by its label layer). */
export function measureProperties(geometry: Geometry): Record<string, number> {
  const m = measure(geometry)
  return m.area != null ? { area_m2: round1(m.area), length_m: round1(m.length ?? 0) } : { length_m: round1(m.length ?? 0) }
}
