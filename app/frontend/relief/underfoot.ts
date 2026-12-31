// What already stands on a spot: a pond, a building, a path. A plant can go
// there all the same (the person decides), but the 3D says so instead of
// judging its sun and its soil. Pure functions, no three.js: tested in
// test/frontend/relief.

import type { Geometry, Position } from 'geojson'
import type { BuildingData } from './buildings.ts'
import { insideRing, segmentDistance } from './design.ts'
import { ribbons } from './fixtures.ts'
import { toGrid, type GridMeta } from './grid.ts'
import { tankAcross } from './tank.ts'

/** `ditch`: what is dug to hold or lead the rain; `tank` under the ground, `cistern` on it. */
export type Underfoot = 'pond' | 'basin' | 'river' | 'building' | 'path' | 'ditch' | 'tank' | 'cistern'

type Feature = { geometry?: Geometry | null; properties?: Record<string, unknown> | null }
type XY = { x: number; y: number }
type Box = [west: number, north: number, east: number, south: number]
type Standing = { is: Underfoot; box: Box; covers: (p: XY) => boolean }

const WATERS = new Set(['pond', 'basin'])
const PATHS = new Set(['path', 'path_existing', 'track'])
/** Dug lines and their usual width (m), dug surfaces. */
const DITCHES: Record<string, number> = { swale: 1, ditch: 0.6, diversion: 0.6 }
/** A hole dug this near (m) to the edge of a ditch opens into it. */
const BANK_M = 0.3
const HOLLOWS = new Set(['rain_garden', 'dry_pond', 'soakaway', 'storage_pit'])
/** What a climber goes up (ClimbingSupport::KINDS, trees apart: `climbable`). */
export const SUPPORTS = new Set(['climber_support', 'building', 'shed', 'shelter', 'greenhouse', 'wall', 'fence'])
/** Planted this near (m) to its support, it finds it. */
export const HOLDS_M = 1

/** Reads the map once; the answer is then quick enough for every plant of a row under a moving hand. */
export function underfoot(meta: GridMeta, features: readonly Feature[], buildings: readonly BuildingData[]): (p: XY) => Underfoot | null {
  const there: Standing[] = []
  // A greenhouse is a building one plants in.
  for (const { kind, rings } of buildings) if (kind !== 'greenhouse') surface('building', rings)
  for (const { geometry, properties: props } of features) {
    const kind = String(props?.kind)
    if (!WATERS.has(kind) || !stands(props)) continue
    for (const rings of polygonsOf(geometry)) surface(kind as 'pond' | 'basin', rings)
  }
  for (const { kind, points, spec } of ribbons(meta, features)) {
    if (PATHS.has(kind)) band('path', points, spec.width / 2)
    else if (kind === 'river') band('river', points, spec.width / 2)
  }
  for (const { geometry, properties: props } of features) {
    const kind = String(props?.kind)
    if (!stands(props)) continue
    if (kind === 'water_tank') tank(geometry, props ?? {})
    else if (HOLLOWS.has(kind)) for (const rings of polygonsOf(geometry)) surface('ditch', rings)
    else if (kind in DITCHES || (kind === 'keyline' && (props?.use ?? 'swale') === 'swale')) {
      const width = Number(props?.width_m) || (DITCHES[kind] ?? DITCHES.swale)
      const lines = geometry?.type === 'LineString' ? [geometry.coordinates] : geometry?.type === 'MultiLineString' ? geometry.coordinates : []
      for (const line of lines) band('ditch', line.map((p) => toGrid(meta, p)), width / 2 + BANK_M)
    }
  }

  function tank(geometry: Geometry | null | undefined, props: Record<string, unknown>) {
    const is = (props.tank_type ?? 'buried') === 'buried' ? 'tank' : 'cistern'
    if (geometry?.type !== 'Point') return void polygonsOf(geometry).forEach((rings) => surface(is, rings))
    const at = toGrid(meta, geometry.coordinates)
    const half = tankAcross(props) / 2
    there.push({ is, box: boxOf([at], half), covers: (p) => Math.hypot(p.x - at.x, p.y - at.y) <= half })
  }

  // Even-odd over its rings: a courtyard is a hole in its building.
  function surface(is: Underfoot, rings: readonly (readonly Position[])[]) {
    const outlines = rings.map((ring) => ring.map((p) => toGrid(meta, p)))
    if (outlines[0]?.length > 2) there.push({ is, box: boxOf(outlines[0], 0), covers: (p) => outlines.reduce((inside, ring) => inside !== insideRing(p.x, p.y, ring), false) })
  }
  function band(is: Underfoot, points: readonly XY[], half: number) {
    there.push({ is, box: boxOf(points, half), covers: (p) => points.some((b, i) => i > 0 && segmentDistance(p.x, p.y, points[i - 1], b).distance <= half) })
  }
  return (p) => there.find(({ box, covers }) => p.x >= box[0] && p.x <= box[2] && p.y >= box[1] && p.y <= box[3] && covers(p))?.is ?? null
}

const stands = (props: Record<string, unknown> | null | undefined) => (!props?.status || props.status === 'active') && typeof props?.removed_on !== 'string'
const polygonsOf = (geometry: Geometry | null | undefined): Position[][][] => (geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [])

/** Whether a wall, a fence or a pergola stands within a climber's reach of a spot. */
export function climbable(meta: GridMeta, features: readonly Feature[], buildings: readonly BuildingData[]): (p: XY) => boolean {
  const lines: { box: Box; points: XY[]; ring: boolean }[] = []
  const add = (points: XY[], ring: boolean) => { if (points.length) lines.push({ points, ring, box: boxOf(points, HOLDS_M) }) }
  for (const { rings } of buildings) if (rings[0]) add(rings[0].map((p) => toGrid(meta, p)), true)
  for (const { geometry, properties: props } of features) {
    if (!geometry || !SUPPORTS.has(String(props?.kind)) || !stands(props)) continue
    if (geometry.type === 'Point') add([toGrid(meta, geometry.coordinates)], false)
    else if (geometry.type === 'LineString') add(geometry.coordinates.map((p) => toGrid(meta, p)), false)
    else for (const rings of polygonsOf(geometry)) add(rings[0].map((p) => toGrid(meta, p)), true)
  }
  return (p) => lines.some(({ box, points, ring }) => p.x >= box[0] && p.x <= box[2] && p.y >= box[1] && p.y <= box[3] && (
    points.length === 1 ? Math.hypot(p.x - points[0].x, p.y - points[0].y) <= HOLDS_M
      : (ring && insideRing(p.x, p.y, points)) || points.some((b, i) => i > 0 && segmentDistance(p.x, p.y, points[i - 1], b).distance <= HOLDS_M)))
}

function boxOf(points: readonly XY[], around: number): Box {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { x, y } of points) {
    box[0] = Math.min(box[0], x - around); box[1] = Math.min(box[1], y - around)
    box[2] = Math.max(box[2], x + around); box[3] = Math.max(box[3], y + around)
  }
  return box
}
