// What the hand holds, as the sheet over the view draws it: the same strokes,
// colours and figures as when it was first drawn (relief/stroke).

import type { Geometry, Position } from 'geojson'
import { elementFor, featureColor } from '@/map/drawing/catalog'
import { footprintOf, footprintPolygon, headingOf } from '@/map/drawing/footprint'
import { measure } from '@/map/editor/measure'
import { isRounded, roundedGeometry, roundingLevel } from '@/map/zones/zones'
import { linesOf } from '@/relief/arrange'
import { toGrid, toLngLat } from '@/relief/grid'
import type { ScenePlant } from '@/relief/growth'
import type { PlantNeeds } from '@/relief/plantFit'
import { profileOf } from '@/relief/stroke/climb'
import type { Spot } from '@/relief/stroke/drain'
import { waterFigures } from '@/relief/stroke/figures'
import type { StrokeLand } from '@/relief/stroke/land'
import { sortOf } from '@/relief/stroke/near'
import type { PathShape } from '@/relief/stroke/pathStroke'
import { buildingOn, heightOf, SHELTER, type BuildingShape } from '@/relief/stroke/shelterStroke'
import type { SunPosition } from '@/relief/sun'
import type { WaterShape } from '@/relief/stroke/waterStroke'
import type { MapFeature } from '@/types'

export type Look =
  | { is: 'water'; shape: WaterShape }
  | { is: 'path'; shape: PathShape }
  | { is: 'building'; shape: BuildingShape; sides: { length: number; width: number } | null }
  | { is: 'area'; ring: Spot[]; leaf: boolean; areaM2: number }
  | { is: 'line'; line: Spot[]; color: string; width: number; lengthM: number }
  /** A bench, a tank: the ground it covers, and the side it faces. */
  | { is: 'spot'; at: Spot; ring: Spot[] | null; front: Spot | null }
  | { is: 'plant'; at: Spot; plant: ScenePlant; needs: PlantNeeds }

export const gridOf = (land: StrokeLand) => ({ toGrid: (p: Position) => toGrid(land.meta, p), toLngLat: (p: Spot) => toLngLat(land.meta, p) })

const open = (ring: readonly Spot[]) => (ring.length > 3 ? ring.slice(0, -1) : [...ring])

/** Whether an element says which side it faces: a bench does, a tree does not. */
export function turns(feature: MapFeature): boolean {
  if (feature.geometry.type !== 'Point') return true
  const spec = elementFor(feature.properties.kind)
  return !!spec?.fields.some((field) => field.key === 'rotation_deg') || feature.properties.rotation_deg != null
}

/** An element as it lies at `geometry`, `turned` by some degrees. */
export function lookOf(land: StrokeLand, feature: MapFeature, geometry: Geometry, turned: number, sun: SunPosition, standing: { plant: ScenePlant; needs: PlantNeeds } | null): Look | null {
  const { toGrid: grid } = gridOf(land)
  const { layer, kind } = feature.properties
  const props = feature.properties as Record<string, unknown>
  if (geometry.type === 'Point') {
    const at = grid(geometry.coordinates)
    if (standing) return { is: 'plant', at, plant: standing.plant, needs: standing.needs }
    const spec = elementFor(kind)
    if (!spec?.footprint) return { is: 'spot', at, ring: null, front: null }
    const heading = headingOf(props) + turned
    const covered = footprintOf(spec.footprint, { ...props, rotation_deg: heading }, spec.defaults)
    const ring = open(linesOf(footprintPolygon(geometry.coordinates, covered), grid)[0])
    const turn = (heading * Math.PI) / 180
    return { is: 'spot', at, ring, front: covered.round || !turns(feature) ? null : { x: at.x + Math.sin(turn) * (covered.width / 2 + 0.6), y: at.y - Math.cos(turn) * (covered.width / 2 + 0.6) } }
  }
  const drawn = isRounded(props) ? roundedGeometry(geometry, roundingLevel(props)) : geometry
  const lines = linesOf(drawn, grid)
  if (!lines[0]?.length) return null
  const lift = (points: Spot[]) => points.map((p) => ({ ...p, z: land.altitude(p) }))
  if (geometry.type === 'LineString') {
    const line = lines[0]
    if (layer === 'access') {
      const way = kind === 'path' || kind === 'path_existing' ? 'path' : 'track'
      const { length } = measure(drawn)
      return { is: 'path', shape: { kind: way, geometry, points: lift(line), lengthM: length ?? 0, profile: profileOf(way, line, heightOf(land)) } }
    }
    if (kind === 'swale' || kind === 'ditch') {
      const heights = [line[0], line[line.length - 1]].map(heightOf(land))
      return { is: 'water', shape: { kind, points: lift(line), geometry, level: null, figures: waterFigures(geometry, props), fallM: heights[0] != null && heights[1] != null ? Math.abs(heights[0] - heights[1]) : null, moved: false } }
    }
    return { is: 'line', line, color: featureColor(feature), width: Number(props.width_m) || 0, lengthM: measure(drawn).length ?? 0 }
  }
  const ring = open(lines[0])
  if (layer === 'water') return { is: 'water', shape: { kind: 'pond', points: lift(ring), geometry, level: null, figures: waterFigures(geometry, props), fallM: null, moved: false } }
  if (sortOf(layer, kind) === 'building') {
    const sides = ring.length === 4 ? [ring[1], ring[2]].map((p, i) => Math.round(Math.hypot(p.x - ring[i].x, p.y - ring[i].y) * 10) / 10) : null
    return { is: 'building', shape: buildingOn(land, ring, Number(props.height_m) || SHELTER.height_m, sun), sides: sides && { length: Math.max(...sides), width: Math.min(...sides) } }
  }
  return { is: 'area', ring, leaf: layer === 'plants', areaM2: measure(drawn).area ?? 0 }
}

/** The points an element shows by, on the ground: what a card keeps clear of. */
export function pointsOf(look: Look): Spot[] {
  switch (look.is) {
    case 'water':
    case 'path':
    case 'building': return look.shape.points
    case 'area': return look.ring
    case 'line': return look.line
    case 'spot': return look.ring ?? [look.at]
    case 'plant': return [look.at]
  }
}
