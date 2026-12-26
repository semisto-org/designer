import type { Feature, FeatureCollection, LineString, MultiLineString, MultiPolygon, Point, Polygon, Position } from 'geojson'
import type { BBox } from '@/types'
import type { PlanKind, PlanSpot } from '@/types/territories'

/** The line a dam follows, the land under each of its points and its top (metres above the sea); `opening`: which point its opening is at. */
export type Crest = { line: [number, number][]; grounds: number[]; top: number; opening: number }
/** A work worth a label: its kind, where, and what is known of it. */
export type Spot = PlanSpot & { lng: number; lat: number }
/** The outline of a small valley where to start. */
export type ValleyShape = Feature<Polygon | MultiPolygon, { kind: 'pilot'; valley: number }>
/** What the map draws of a plan (Flood::Drawing), sorted. */
export type PlanDrawing = { shapes: FeatureCollection; crests: Crest[]; spots: Spot[]; valleys: ValleyShape[] }

/** Drawn by layers of their own. */
const APART = ['spot', 'pilot']
/** Points around a pond, and how unevenly it was dug. */
const ROUND = 18
const UNEVEN = 0.16
/** A pond is about this deep (metres): it says how wide so many m³ lie. */
const DEEP = 1

/**
 * Reads the plan's file: the outlines go to the map as they are, the ponds
 * as the water they hold would lie, the dams and the labels to their own
 * layers. A plan laid before it had labels and crests still reads.
 */
export function readDrawing({ features }: FeatureCollection): PlanDrawing {
  const of = (kind: string) => features.filter(({ properties }) => properties?.kind === kind)
  const spots = of('spot').map(({ properties, geometry }): Spot => {
    const { kind: _, work, ...figures } = properties as Record<string, unknown>
    const [lng, lat] = (geometry as Point).coordinates
    return { ...figures, kind: work as PlanKind, lng, lat }
  })
  const crests = of('crest').map(({ properties, geometry }): Crest => ({
    line: (geometry as LineString).coordinates as [number, number][], grounds: properties?.grounds, top: properties?.top, opening: properties?.opening,
  }))
  const ponds = spots.filter(({ kind, m3 }) => kind === 'pond' && m3).map(pond)
  const hedges = of('hedge').map(({ geometry }): Feature => ({ type: 'Feature', properties: { kind: 'ditch' }, geometry: geometry as MultiLineString }))
  const dots = spots.filter(({ kind }) => kind === 'basin').map(({ lng, lat, ...figures }): Feature => ({ type: 'Feature', properties: { ...figures, kind: 'dot' }, geometry: { type: 'Point', coordinates: [lng, lat] } }))
  return {
    shapes: { type: 'FeatureCollection', features: [...features.filter(({ properties }) => !APART.includes(properties?.kind)), ...ponds, ...dots, ...hedges] },
    crests, spots, valleys: of('pilot') as ValleyShape[],
  }
}

/** A pond's edge: no two alike, and each always the same. */
function pond({ lng, lat, m3 = 0, drained_ha }: Spot): Feature<Polygon> {
  const reach = Math.sqrt(m3 / DEEP / Math.PI)
  const seed = (lng * 7919 + lat * 104729) % (2 * Math.PI)
  const [east, north] = [1 / (111_320 * Math.cos((lat * Math.PI) / 180)), 1 / 110_574]
  const edge = Array.from({ length: ROUND }, (_, k): [number, number] => {
    const way = (k / ROUND) * 2 * Math.PI
    const far = reach * (1 + UNEVEN * Math.sin(2 * way + seed) + (UNEVEN / 2) * Math.sin(3 * way + seed * 5))
    return [lng + Math.cos(way) * far * 1.15 * east, lat + Math.sin(way) * far * 0.87 * north]
  })
  return { type: 'Feature', properties: { kind: 'water', m3, drained_ha }, geometry: { type: 'Polygon', coordinates: [[...edge, edge[0]]] } }
}

/** The outer edge of each part of a valley, and the box around them all. */
export const edgesOf = ({ geometry }: ValleyShape): Position[][] => (geometry.type === 'Polygon' ? [geometry.coordinates[0]] : geometry.coordinates.map(([edge]) => edge))
export function boxOf(shape: ValleyShape): BBox {
  const points = edgesOf(shape).flat()
  const [lngs, lats] = [points.map(([lng]) => lng), points.map(([, lat]) => lat)]
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)]
}

const read = new Map<string, Promise<PlanDrawing>>()

/** The drawing at an address, read once: the plan, the rain on it and its story share it. */
export function fetchDrawing(address: string): Promise<PlanDrawing> {
  const known = read.get(address)
  if (known) return known
  const asked = fetch(address).then(async (response) => {
    if (!response.ok || response.status === 204) throw new Error(`Plan ${response.status}`)
    return readDrawing(await response.json() as FeatureCollection)
  })
  read.set(address, asked)
  asked.catch(() => read.delete(address))
  return asked
}
