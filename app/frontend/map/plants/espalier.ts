// An espalier on the plan: the band its branches cover along their wires, and
// the wall, fence or trellis next to it that its wires follow. Pure functions,
// tested in test/frontend/plants/espalier.test.ts.
import type { Feature, Geometry, Polygon, Position } from 'geojson'
import type { MapFeature } from '../../types/index.ts'
import { ESPALIER_BEARING, ESPALIER_DEPTH } from '../../relief/growth.ts'

const M_PER_DEG = 111_320

/** The band an espalier covers, `widthM` along its wires and hardly deeper than an arm. */
export function espalierBand([lng, lat]: [number, number], widthM: number, bearing: number | null): Feature<Polygon, null> {
  const angle = ((bearing ?? ESPALIER_BEARING) * Math.PI) / 180
  const half = Math.max(widthM, 0.3) / 2
  const depth = Math.min(ESPALIER_DEPTH, widthM) / 2
  const east = M_PER_DEG * Math.cos((lat * Math.PI) / 180)
  const corner = (along: number, across: number): Position => [
    lng + (along * Math.sin(angle) + across * Math.cos(angle)) / east,
    lat + (along * Math.cos(angle) - across * Math.sin(angle)) / M_PER_DEG,
  ]
  const ring = [corner(-half, -depth), corner(half, -depth), corner(half, depth), corner(-half, depth)]
  return { type: 'Feature', properties: null, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } }
}

/** What an espalier is trained along: walls, buildings, fences and trellises. */
export const ESPALIER_SUPPORTS: ReadonlySet<string> = new Set(['wall', 'building', 'fence', 'climber_support', 'greenhouse', 'shed', 'shelter'])

/** The direction of the support standing nearest an espalier on the map (ESPALIER_SUPPORTS), or null. */
export function supportBearing(plant: MapFeature, features: MapFeature[]): number | null {
  if (plant.geometry.type !== 'Point') return null
  const supports = features.filter((f) => ESPALIER_SUPPORTS.has(f.properties.kind) && f.properties.status === 'active')
  return nearestBearing(plant.geometry.coordinates as [number, number], supports.map((f) => f.geometry))
}

function lines(geometry: Geometry): Position[][] {
  switch (geometry.type) {
    case 'LineString': return [geometry.coordinates]
    case 'MultiLineString': case 'Polygon': return geometry.coordinates
    case 'MultiPolygon': return geometry.coordinates.flat()
    default: return []
  }
}

/** The direction (degrees from north, 0–179) of the nearest edge within `reachM` of a plant, or null when nothing is that near. */
export function nearestBearing([lng, lat]: [number, number], geometries: Geometry[], reachM = 5): number | null {
  const east = M_PER_DEG * Math.cos((lat * Math.PI) / 180)
  const local = (p: Position) => [(p[0] - lng) * east, (p[1] - lat) * M_PER_DEG]
  let best: { distance: number; bearing: number } | null = null
  for (const line of geometries.flatMap(lines)) {
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = local(line[i - 1])
      const [bx, by] = local(line[i])
      const [dx, dy] = [bx - ax, by - ay]
      const length2 = dx * dx + dy * dy
      if (length2 === 0) continue
      const t = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length2))
      const distance = Math.hypot(ax + t * dx, ay + t * dy)
      if (distance > reachM || (best && distance >= best.distance)) continue
      best = { distance, bearing: Math.round((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 180 }
    }
  }
  return best && best.bearing
}
