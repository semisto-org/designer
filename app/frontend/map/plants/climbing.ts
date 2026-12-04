import { booleanPointInPolygon, distance, point, pointToLineDistance, polygonToLine } from '@turf/turf'
import type { Feature, LineString, MultiLineString } from 'geojson'
import type { MapFeature } from '@/types'

// What a climber climbs on (« Grimpe sur », a plant's `climbs_on`: the id of
// another element of the map). Twin of ClimbingSupport (Ruby), which reads
// it for the 3D view and the planting alerts.

/** Elements a climber can be set to climb on. */
export const CLIMBING_KINDS: readonly string[] = ['climber_support', 'plant', 'existing_tree', 'building', 'shed', 'shelter', 'greenhouse', 'wall', 'fence']
/** How far from the climber a support is offered (m). */
export const CLIMBING_REACH_M = 6

export type ClimbingCandidate = { feature: MapFeature; distanceM: number }

/** The id the plant names as its support, or null. */
export function climbsOn(feature: MapFeature): number | null {
  const value = feature.properties.climbs_on
  if (typeof value === 'number' && Number.isInteger(value)) return value
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value)
  return null
}

/** Metres from a point to an element: 0 inside an outline. */
export function distanceTo(at: [number, number], feature: MapFeature): number | null {
  const here = point(at)
  const g = feature.geometry
  switch (g?.type) {
    case 'Point':
      return distance(here, point(g.coordinates as [number, number]), { units: 'meters' })
    case 'LineString':
    case 'MultiLineString':
      return lineDistance(here, g)
    case 'Polygon': {
      if (booleanPointInPolygon(here, g)) return 0
      const outline = polygonToLine(g) as Feature<LineString | MultiLineString>
      return lineDistance(here, outline.geometry)
    }
    default:
      return null
  }
}

function lineDistance(here: ReturnType<typeof point>, g: LineString | MultiLineString): number {
  const lines = g.type === 'LineString' ? [g.coordinates] : g.coordinates
  return Math.min(...lines.filter((l) => l.length >= 2).map((l) => pointToLineDistance(here, { type: 'LineString', coordinates: l }, { units: 'meters' })))
}

const removed = (f: MapFeature) => typeof f.properties.removed_on === 'string'

/**
 * What a climber at `plant` could climb on: the supports, trees, buildings,
 * walls and fences of the map within CLIMBING_REACH_M, nearest first; never
 * itself nor another climber (`isClimber`). The one it names already is
 * always kept, however far.
 */
export function climbingCandidates(plant: MapFeature, features: readonly MapFeature[], isClimber: (f: MapFeature) => boolean): ClimbingCandidate[] {
  if (plant.geometry?.type !== 'Point') return []
  const at = plant.geometry.coordinates as [number, number]
  const chosen = climbsOn(plant)
  const found: ClimbingCandidate[] = []
  for (const f of features) {
    const p = f.properties
    if (p.id === plant.properties.id || !CLIMBING_KINDS.includes(p.kind) || p.status !== 'active' || removed(f)) continue
    if (p.kind === 'plant' && isClimber(f)) continue
    const d = distanceTo(at, f)
    if (d == null) continue
    if (d <= CLIMBING_REACH_M || p.id === chosen) found.push({ feature: f, distanceM: Math.round(d * 10) / 10 })
  }
  return found.sort((a, b) => a.distanceM - b.distanceM)
}

/** The support a climber names, when it is still on the map and can carry it. */
export function chosenSupport(plant: MapFeature, features: readonly MapFeature[]): MapFeature | null {
  const id = climbsOn(plant)
  if (id == null) return null
  const f = features.find((x) => x.properties.id === id)
  return f && CLIMBING_KINDS.includes(f.properties.kind) && f.properties.status === 'active' && !removed(f) ? f : null
}
