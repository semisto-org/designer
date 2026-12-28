// Arranging the design in the 3D view: a loop drawn freely around elements,
// several of them carried together, and the names laid over the relief
// without covering one another. Pure functions, no three.js: the controller
// says where things stand on the ground and on the screen.

import type { Geometry, Position } from 'geojson'
import { densified, inside, type XY } from './shapeTool.ts'

/** Every point of a geometry on the grid, one list per line or ring. */
export function linesOf(geometry: Geometry, toGrid: (p: Position) => XY): XY[][] {
  switch (geometry.type) {
    case 'Point': return [[toGrid(geometry.coordinates)]]
    case 'MultiPoint': return geometry.coordinates.map((p) => [toGrid(p)])
    case 'LineString': return [geometry.coordinates.map(toGrid)]
    case 'MultiLineString':
    case 'Polygon': return geometry.coordinates.map((line) => line.map(toGrid))
    case 'MultiPolygon': return geometry.coordinates.flat().map((ring) => ring.map(toGrid))
    default: return []
  }
}

/** A geometry carried `by` metres (x east, y south): elements moved together keep their spacing. */
export function carried<G extends Geometry>(geometry: G, by: XY, toGrid: (p: Position) => XY, toLngLat: (p: XY) => [number, number]): G {
  if (geometry.type === 'GeometryCollection' || (!by.x && !by.y)) return geometry
  const move = (value: unknown): unknown => {
    if (Array.isArray(value) && typeof value[0] === 'number') {
      const at = toGrid(value as Position)
      return toLngLat({ x: at.x + by.x, y: at.y + by.y })
    }
    return (value as unknown[]).map(move)
  }
  return { ...geometry, coordinates: move((geometry as Exclude<Geometry, { type: 'GeometryCollection' }>).coordinates) } as G
}

/** Whether a loop drawn on screen encloses something (px²): a mere click does not. */
export function isLoop(loop: readonly XY[]): boolean {
  if (loop.length < 3) return false
  const twice = loop.reduce((sum, a, i) => {
    const b = loop[(i + 1) % loop.length]
    return sum + a.x * b.y - b.x * a.y
  }, 0)
  return Math.abs(twice) / 2 >= 16
}

/** An element is taken when all of it shows inside the loop: a wide zone the loop only crosses stays out. */
export function enclosed(points: ReadonlyArray<XY | null>, loop: readonly XY[]): boolean {
  return points.length > 0 && points.every((p) => p != null && inside(p, loop))
}

/** A line measured on the relief: along the ground, and from its first point to its last. */
export type GroundMeasure = { alongM: number; riseM: number }

export function groundMeasure(points: readonly XY[], step: number, heightAt: (p: XY) => number): GroundMeasure | null {
  if (points.length < 2) return null
  const line = densified(points, step)
  const heights = line.map(heightAt)
  let along = 0
  for (let i = 1; i < line.length; i++) along += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y, heights[i] - heights[i - 1])
  return { alongM: along, riseM: heights[heights.length - 1] - heights[0] }
}

export type NameSpot = { id: number; text: string; x: number; y: number; weight: number }

const NAME_HEIGHT = 26
const LETTER_WIDTH = 7.5

/** The names that fit on the screen, the weightiest first, none over another. */
export function namesThatFit<S extends NameSpot>(spots: readonly S[], most = 60): S[] {
  const kept: Array<{ spot: S; half: number }> = []
  for (const spot of [...spots].sort((a, b) => b.weight - a.weight || a.id - b.id)) {
    if (kept.length >= most) break
    const half = (Math.min(24, spot.text.length) * LETTER_WIDTH + 16) / 2
    const free = kept.every((k) => Math.abs(k.spot.x - spot.x) > k.half + half || Math.abs(k.spot.y - spot.y) > NAME_HEIGHT)
    if (free) kept.push({ spot, half })
  }
  return kept.map((k) => k.spot)
}

/** The line or the outline being measured. */
export const MEASURE_COLOR = '#5b5781'

/** Whether a spot lies among these ones: within the frame that holds them all. */
export function between(at: XY, points: XY[]): boolean {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return at.x >= Math.min(...xs) && at.x <= Math.max(...xs) && at.y >= Math.min(...ys) && at.y <= Math.max(...ys)
}
