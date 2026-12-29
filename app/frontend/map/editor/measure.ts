import { area as turfArea } from '@turf/turf'
import type { Geometry, Position } from 'geojson'
import { distance, type LngLat } from '../../relief/fieldDay/geodesy.ts'

/** On the ellipsoid, as PostGIS and a tape: on turf's sphere a path of 130 m reads 25 cm short. */
const along = (line: readonly Position[]) => line.slice(1).reduce((sum, p, i) => sum + distance(line[i] as LngLat, p as LngLat), 0)

/** Area (m²) for polygons, length (m) for lines and polygon perimeters. */
export function measure(geometry: Geometry): { area: number | null; length: number | null } {
  const feature = { type: 'Feature' as const, geometry, properties: {} }
  switch (geometry.type) {
    case 'Polygon':
    case 'MultiPolygon': {
      const rings = geometry.type === 'Polygon' ? [geometry.coordinates[0]] : geometry.coordinates.map((p) => p[0])
      const perimeter = rings.reduce((sum, ring) => sum + along(ring), 0)
      return { area: turfArea(feature), length: perimeter }
    }
    case 'LineString':
      return { area: null, length: along(geometry.coordinates) }
    case 'MultiLineString':
      return { area: null, length: geometry.coordinates.reduce((sum, line) => sum + along(line), 0) }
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
