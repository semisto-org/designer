// The water a work of the map holds when full (m³), the one figure given for
// it everywhere: the element's card, the 3D rain, and, computed the same way
// on the server (MapFeature::WaterCapacity), the catchment, the plan and the
// MCP. Null without the sizes it needs.
import type { Geometry, Position } from 'geojson'

// WGS84, as PostGIS measures geographies.
const SEMI_MAJOR = 6378137
const ECCENTRICITY2 = 0.00669437999014

/** Share of a soakaway's volume left between the stones of its filling. */
export const SOAKAWAY_VOID = 0.35
/** Share of a basin's area × depth that holds water: steep walls (a pond's gentle banks hold 0.5). */
export const BASIN_SHAPE = 0.8

/** Metres per degree of longitude and latitude at a latitude, on the ellipsoid. */
function metresPerDegree(lat: number): [number, number] {
  const phi = (lat * Math.PI) / 180
  const w = 1 - ECCENTRICITY2 * Math.sin(phi) ** 2
  return [(SEMI_MAJOR / Math.sqrt(w)) * Math.cos(phi) * (Math.PI / 180), ((SEMI_MAJOR * (1 - ECCENTRICITY2)) / w ** 1.5) * (Math.PI / 180)]
}

/**
 * Area (m²) and length (m) of a drawing the size of a garden, on the
 * ellipsoid: what PostGIS answers on the server, to a few parts in a
 * million. (A sphere, as Turf's, is a third of a percent off here.)
 */
export function groundMeasure(geometry: Geometry | null | undefined): { area: number | null; length: number | null } {
  if (!geometry) return { area: null, length: null }
  switch (geometry.type) {
    case 'Polygon': return { area: polygonArea(geometry.coordinates), length: null }
    case 'MultiPolygon': return { area: geometry.coordinates.reduce((sum, rings) => sum + polygonArea(rings), 0), length: null }
    case 'LineString': return { area: null, length: lineLength(geometry.coordinates) }
    case 'MultiLineString': return { area: null, length: geometry.coordinates.reduce((sum, line) => sum + lineLength(line), 0) }
    default: return { area: null, length: null }
  }
}

function polygonArea(rings: Position[][]): number {
  if (!rings[0]?.length) return 0
  const [lng0, lat0] = rings[0][0]
  const [kx, ky] = metresPerDegree(rings[0].reduce((sum, p) => sum + p[1], 0) / rings[0].length)
  const ringArea = (ring: Position[]) => {
    let sum = 0
    for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
      sum += (ring[j][0] - lng0) * (ring[k][1] - lat0) - (ring[k][0] - lng0) * (ring[j][1] - lat0)
    }
    return (Math.abs(sum) / 2) * kx * ky
  }
  return Math.max(0, rings.slice(1).reduce((area, hole) => area - ringArea(hole), ringArea(rings[0])))
}

function lineLength(points: Position[]): number {
  let sum = 0
  for (let k = 1; k < points.length; k++) {
    const [a, b] = [points[k - 1], points[k]]
    const [kx, ky] = metresPerDegree((a[1] + b[1]) / 2)
    sum += Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * ky)
  }
  return sum
}

function positive(value: unknown): number | null {
  const n = typeof value === 'string' ? Number.parseFloat(value) : value
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null
}

/** m³ held by a work of this kind, properties and shape: MapFeature#water_capacity_m3, line for line. */
export function waterCapacity(kind: string, p: Record<string, unknown>, geometry: Geometry | null | undefined): number | null {
  const depth = positive(p.depth_m)
  const { area, length } = groundMeasure(geometry)
  if (kind === 'water_tank' || kind === 'storage_pit') {
    if (area != null && depth) return area * depth
    const liters = typeof p.capacity_l === 'number' ? positive(p.capacity_l) : null
    return liters ? liters / 1000 : null
  }
  if (!depth) return null
  const diameter = positive(p.diameter_m)
  const width = positive(p.width_m)
  switch (kind) {
    case 'pond':
    case 'wetland':
    case 'dry_pond': return area == null ? null : area * depth * 0.5
    case 'basin': return area == null ? null : area * depth * BASIN_SHAPE
    case 'rain_garden': return area == null ? null : area * depth
    case 'soakaway': return diameter ? Math.PI * (diameter / 2) ** 2 * depth * SOAKAWAY_VOID : null
    case 'keyline':
    case 'swale':
      if (kind === 'keyline' && p.use && p.use !== 'swale') return null
      return width && length != null ? length * width * depth * 0.5 : null
    case 'half_moon': {
      const spacing = positive(p.spacing_m)
      const count = length == null ? 1 : spacing ? Math.floor(length / spacing) + 1 : null
      return diameter && count ? count * ((Math.PI * (diameter / 2) ** 2) / 2) * depth * 0.5 : null
    }
    default: return null
  }
}
