// What the surfaces of a map collect when it rains: a roof, a terrace, a
// paved yard, a path or a drawn zone linked to a tank, a pond or a swale
// (MapFeature::WaterLinks) sends it the share of its rain that runs off
// (config/water_runoff.json, `runoff_pct` on the element). A roof
// with downspouts gives each of them the part of the roof nearest to it.
//
// Shared by the 3D rain (relief/waterNetwork.ts), the map (the zones each
// downspout drains) and the inspector. WaterLinks::Collection computes the
// same on the server for the MCP.
import { area as turfArea, featureCollection, pointOnFeature, intersect, length as turfLength, point, pointToLineDistance, polygon as turfPolygon, polygonToLine, voronoi, booleanPointInPolygon, bbox as turfBbox } from '@turf/turf'
import type { Feature, Geometry, Polygon, Position } from 'geojson'
import RUNOFF_TABLE from '../../../../config/water_runoff.json' with { type: 'json' }

type RunoffTable = { roof: Record<string, number>; surface: Record<string, number>; default: number; roof_kinds: string[] }
const RUNOFF = RUNOFF_TABLE as RunoffTable

/** Share of a soakaway's volume left between the stones of its filling. */
export const SOAKAWAY_VOID = 0.35

export type WaterFeature = Pick<Feature<Geometry, Record<string, unknown> | null>, 'geometry' | 'properties'>

/** A downspout snaps to the roof whose edge is within this distance (m), like a link's end. */
export const DOWNSPOUT_SNAP_M = 2

const LINE_COLLECTORS = new Set(['path', 'track', 'path_existing'])
const NOT_COLLECTING_LAYERS = new Set(['water', 'networks', 'plants'])

const props = (feature: WaterFeature) => (feature.properties ?? {}) as Record<string, unknown>
const active = (feature: WaterFeature) => {
  const status = props(feature).status
  return !status || status === 'active'
}

export function isRoof(kind: string): boolean {
  return RUNOFF.roof_kinds.includes(kind)
}

/** Share (0..1) of the rain on an element that runs off it. */
export function runoffShare(kind: string, properties: Record<string, unknown>): number {
  const own = properties.runoff_pct
  if (typeof own === 'number' && Number.isFinite(own)) return Math.min(100, Math.max(0, own)) / 100
  if (isRoof(kind)) {
    const roof = typeof properties.roof === 'string' ? properties.roof : 'default'
    return (RUNOFF.roof[roof] ?? RUNOFF.roof.default) / 100
  }
  const surface = typeof properties.surface === 'string' ? RUNOFF.surface[properties.surface] : undefined
  return (surface ?? RUNOFF.default) / 100
}

/** Tanks and pits: a point with its capacity, or an outline (a masonry cistern under a kiosk) with its water depth. */
export const TANK_KINDS = new Set(['water_tank', 'storage_pit'])
const TANK_DEFAULT_L: Record<string, number> = { water_tank: 5000, storage_pit: 20000 }

/**
 * What a tank or a pit holds (m³): an outline's area × its water depth
 * (`depth_m`, straight walls), else `capacity_l`, else its kind's default.
 * MapFeature::WaterCapacity does the same on the server.
 */
export function tankCapacity(feature: WaterFeature): number {
  const p = props(feature)
  const geometry = feature.geometry
  const depth = Number(p.depth_m)
  if (geometry && (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') && depth > 0) return turfArea(geometry) * depth
  const liters = Number(p.capacity_l)
  return (liters > 0 ? liters : TANK_DEFAULT_L[String(p.kind)] ?? 5000) / 1000
}

/** Where a tank stands: its point, or a point inside its outline. */
export function tankPosition(feature: WaterFeature): Position | null {
  const geometry = feature.geometry
  if (!geometry) return null
  if (geometry.type === 'Point') return geometry.coordinates
  if (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') return pointOnFeature({ type: 'Feature', geometry, properties: {} }).geometry.coordinates
  return null
}

/** Area (m²) on which the rain is collected: a surface, or a path's length × width. Null for anything else. */
export function collectingArea(feature: WaterFeature): number | null {
  const geometry = feature.geometry
  if (!geometry) return null
  if (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') return turfArea(geometry)
  const kind = String(props(feature).kind ?? '')
  const width = Number(props(feature).width_m)
  if (geometry.type === 'LineString' && LINE_COLLECTORS.has(kind) && width > 0) {
    return turfLength({ type: 'Feature', geometry, properties: {} }, { units: 'meters' }) * width
  }
  return null
}

export type DownspoutZone = { id: number | string; roofId: number | string; zone: Polygon; area: number; share: number }

const idOf = (feature: WaterFeature) => props(feature).id as number | string | undefined

/** The roof (id) a downspout drains: the nearest roof edge within DOWNSPOUT_SNAP_M, or the roof it stands on. */
function roofOf(position: Position, roofs: Array<{ id: number | string; geometry: Polygon }>): number | string | null {
  let best: { id: number | string; distance: number } | null = null
  const at = point(position)
  for (const roof of roofs) {
    const shape = turfPolygon(roof.geometry.coordinates)
    const distance = booleanPointInPolygon(at, shape) ? 0 : pointToLineDistance(at, polygonToLine(shape) as Feature<import('geojson').LineString>, { units: 'meters' })
    if (distance <= DOWNSPOUT_SNAP_M && (!best || distance < best.distance)) best = { id: roof.id, distance }
  }
  return best?.id ?? null
}

/**
 * The part of its roof each downspout drains: the roof split between its
 * downspouts, every point of the roof going to the nearest one.
 */
export function downspoutZones(features: readonly WaterFeature[]): Map<number | string, DownspoutZone> {
  const roofs: Array<{ id: number | string; geometry: Polygon; share: number }> = []
  const downspouts: Array<{ id: number | string; position: Position }> = []
  for (const feature of features) {
    if (!active(feature)) continue
    const id = idOf(feature)
    const kind = String(props(feature).kind ?? '')
    if (id == null) continue
    if (isRoof(kind) && feature.geometry?.type === 'Polygon') roofs.push({ id, geometry: feature.geometry, share: runoffShare(kind, props(feature)) })
    else if (kind === 'downspout' && feature.geometry?.type === 'Point') downspouts.push({ id, position: feature.geometry.coordinates })
  }
  const zones = new Map<number | string, DownspoutZone>()
  if (!roofs.length || !downspouts.length) return zones
  const byRoof = new Map<number | string, typeof downspouts>()
  for (const downspout of downspouts) {
    const roofId = roofOf(downspout.position, roofs)
    if (roofId == null) continue
    byRoof.set(roofId, [...(byRoof.get(roofId) ?? []), downspout])
  }
  for (const [roofId, list] of byRoof) {
    const roof = roofs.find((r) => r.id === roofId)!
    const shape = turfPolygon(roof.geometry.coordinates)
    if (list.length === 1) {
      zones.set(list[0].id, { id: list[0].id, roofId, zone: roof.geometry, area: turfArea(shape), share: roof.share })
      continue
    }
    const [w, s, e, n] = turfBbox(shape)
    const pad = Math.max(e - w, n - s)
    const cells = voronoi(featureCollection(list.map((d) => point(d.position))), { bbox: [w - pad, s - pad, e + pad, n + pad] })
    list.forEach((downspout, k) => {
      const cell = cells.features[k]
      if (!cell) return
      const part = intersect(featureCollection([shape, cell]))
      if (!part) return
      // A thin roof can cut a cell in two: keep the largest piece.
      const zone: Polygon = part.geometry.type === 'Polygon'
        ? part.geometry
        : { type: 'Polygon', coordinates: part.geometry.coordinates.reduce((a, b) => (turfArea(turfPolygon(b)) > turfArea(turfPolygon(a)) ? b : a)) }
      zones.set(downspout.id, { id: downspout.id, roofId, zone, area: turfArea(part), share: roof.share })
    })
  }
  return zones
}

export type Collector = {
  id: number | string
  kind: string
  /** Area that collects (m²): the surface, a path's length × width, a downspout's part of its roof. */
  area: number
  /** Share of the rain that runs off it (0..1). */
  share: number
  /** On the ground (a terrace, a path): its rain is taken from the relief, not added to it. */
  ground: boolean
}

/**
 * The surfaces that send their rain somewhere: the downspouts (their part
 * of the roof) and every surface a link leaves from. A roof with
 * downspouts sends its rain through them only.
 */
export function collectors(features: readonly WaterFeature[], zones = downspoutZones(features)): Map<number | string, Collector> {
  const out = new Map<number | string, Collector>()
  const drained = new Set([...zones.values()].map((zone) => zone.roofId))
  const byId = new Map<unknown, WaterFeature>()
  for (const feature of features) if (idOf(feature) != null) byId.set(idOf(feature), feature)
  for (const zone of zones.values()) out.set(zone.id, { id: zone.id, kind: 'downspout', area: zone.area, share: zone.share, ground: false })
  for (const feature of features) {
    if (!active(feature)) continue
    const from = props(feature).from_id
    if (from == null || out.has(from as number) || drained.has(from as number)) continue
    const source = byId.get(from)
    if (!source || !active(source)) continue
    const kind = String(props(source).kind ?? '')
    // A pond or a tank a pipe leaves from passes its overflow on, it does not collect.
    if (kind === 'downspout' || NOT_COLLECTING_LAYERS.has(String(props(source).layer ?? ''))) continue
    const area = collectingArea(source)
    if (!area) continue
    out.set(from as number | string, { id: from as number | string, kind, area, share: runoffShare(kind, props(source)), ground: !isRoof(kind) })
  }
  return out
}
