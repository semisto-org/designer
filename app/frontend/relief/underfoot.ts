// What already stands on a spot: a pond, a building, a path. A plant can go
// there all the same (the person decides), but the 3D says so instead of
// judging its sun and its soil. Pure functions, no three.js: tested in
// test/frontend/relief.

import type { Geometry, Position } from 'geojson'
import type { BuildingData } from './buildings.ts'
import { insideRing, segmentDistance } from './design.ts'
import { ribbons } from './fixtures.ts'
import { toGrid, type GridMeta } from './grid.ts'

export type Underfoot = 'pond' | 'basin' | 'building' | 'path'

type Feature = { geometry?: Geometry | null; properties?: Record<string, unknown> | null }
type XY = { x: number; y: number }
type Box = [west: number, north: number, east: number, south: number]
type Standing = { is: Underfoot; box: Box; covers: (p: XY) => boolean }

const WATERS = new Set(['pond', 'basin'])
const PATHS = new Set(['path', 'path_existing', 'track'])

/** Reads the map once; the answer is then quick enough for every plant of a row under a moving hand. */
export function underfoot(meta: GridMeta, features: readonly Feature[], buildings: readonly BuildingData[]): (p: XY) => Underfoot | null {
  const there: Standing[] = []
  // A greenhouse is a building one plants in.
  for (const { kind, rings } of buildings) if (kind !== 'greenhouse') surface('building', rings)
  for (const { geometry, properties: props } of features) {
    const kind = String(props?.kind)
    if (!WATERS.has(kind) || (props?.status && props.status !== 'active') || typeof props?.removed_on === 'string') continue
    const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : []
    for (const rings of polygons) surface(kind as 'pond' | 'basin', rings)
  }
  for (const { kind, points, spec } of ribbons(meta, features)) if (PATHS.has(kind)) band(points, spec.width / 2)

  // Even-odd over its rings: a courtyard is a hole in its building.
  function surface(is: Underfoot, rings: readonly (readonly Position[])[]) {
    const outlines = rings.map((ring) => ring.map((p) => toGrid(meta, p)))
    if (outlines[0]?.length > 2) there.push({ is, box: boxOf(outlines[0], 0), covers: (p) => outlines.reduce((inside, ring) => inside !== insideRing(p.x, p.y, ring), false) })
  }
  function band(points: readonly XY[], half: number) {
    there.push({ is: 'path', box: boxOf(points, half), covers: (p) => points.some((b, i) => i > 0 && segmentDistance(p.x, p.y, points[i - 1], b).distance <= half) })
  }
  return (p) => there.find(({ box, covers }) => p.x >= box[0] && p.x <= box[2] && p.y >= box[1] && p.y <= box[3] && covers(p))?.is ?? null
}

function boxOf(points: readonly XY[], around: number): Box {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { x, y } of points) {
    box[0] = Math.min(box[0], x - around); box[1] = Math.min(box[1], y - around)
    box[2] = Math.max(box[2], x + around); box[3] = Math.max(box[3], y + around)
  }
  return box
}
