// What a stop looks at, to give it a name by itself, and flags that stand close. Pure (test/frontend/relief).

import type { Geometry, Position } from 'geojson'

const METRES = 111_320
type Thing = { id: number; layer: string; kind: string; named: boolean; geometry: Geometry }

/** Farther than this from the middle of the view, one looks at something else (m). */
const REACH_M = 14
/** What one walks on or between says less of a place than what stands there, and what someone named says more (m added). */
const LESS: Record<string, number> = { path: 7, track: 7, path_existing: 7, plant: 3, patch: 2, fence: 8, wall: 6, contour: 20 }
const NEVER = new Set(['boundary', 'measure', 'zone', 'sector', 'note', 'text', 'drawing', 'line', 'bubble'])

const linesOf = (geometry: Geometry): Position[][] => {
  if (geometry.type === 'Point') return [[geometry.coordinates]]
  if (geometry.type === 'LineString' || geometry.type === 'MultiPoint') return [geometry.coordinates]
  if (geometry.type === 'Polygon' || geometry.type === 'MultiLineString') return geometry.coordinates
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat()
  return []
}

/** How far a place is from an element (m); 0 inside of it. */
export function farFrom(geometry: Geometry, [lng, lat]: [number, number]): number {
  const wide = METRES * Math.cos((lat * Math.PI) / 180)
  const at = (p: Position) => ({ x: (p[0] - lng) * wide, y: (p[1] - lat) * METRES })
  let best = Infinity
  let inside = false
  for (const line of linesOf(geometry)) {
    const points = line.map(at)
    if (points.length === 1) best = Math.min(best, Math.hypot(points[0].x, points[0].y))
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]]
      const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
      const along = length ? Math.max(0, Math.min(1, -(a.x * (b.x - a.x) + a.y * (b.y - a.y)) / length)) : 0
      best = Math.min(best, Math.hypot(a.x + along * (b.x - a.x), a.y + along * (b.y - a.y)))
      if (geometry.type.endsWith('Polygon') && (a.y > 0) !== (b.y > 0) && a.x + (-a.y / (b.y - a.y)) * (b.x - a.x) > 0) inside = !inside
    }
  }
  return inside ? 0 : best
}

/** The element a view is about; null: nothing in particular. */
export function lookedAt(things: Iterable<Thing>, center: [number, number]): number | null {
  let found: { id: number; far: number } | null = null
  for (const { id, layer, kind, named, geometry } of things) {
    if (NEVER.has(kind) || layer === 'networks' || layer === 'notes' || layer === 'drawings') continue
    const far = farFrom(geometry, center) + (LESS[kind] ?? 0) - (named ? 4 : 0)
    if (far <= REACH_M && (!found || far < found.far)) found = { id, far }
  }
  return found?.id ?? null
}

export type Flag = { id: number; x: number; y: number; width: number; height: number }
export type Box = { left: number; right: number; top: number; bottom: number }

/** Where the clients' flags stand in the image in sight, for what else hangs from the land (relief/proposals): it keeps clear of them. */
export const flagsInSight: { boxes: readonly Box[]; moved: (() => void) | null } = { boxes: [], moved: null }

export const boxOf = (flag: Flag, lift = 0): Box => ({ left: flag.x, right: flag.x + flag.width, top: flag.y - lift - flag.height, bottom: flag.y - lift })

/** Flags planted close to each other: the ones behind get a longer stake, so that each can be read (px added to it). `around`: what stands there already. */
export function liftsOf(flags: readonly Flag[], highest = 260, around: readonly Box[] = []): Map<number, number> {
  const lifts = new Map<number, number>()
  const stood: Box[] = [...around]
  for (const flag of [...flags].sort((a, b) => b.y - a.y || a.id - b.id)) {
    const [left, right] = [flag.x, flag.x + flag.width]
    let bottom = flag.y
    for (let again = true; again;) {
      again = false
      for (const one of stood) if (left < one.right && right > one.left && bottom > one.top && bottom - flag.height < one.bottom) { bottom = one.top - 4; again = true }
    }
    const lift = Math.min(highest, flag.y - bottom)
    stood.push(boxOf(flag, lift))
    lifts.set(flag.id, lift)
  }
  return lifts
}
