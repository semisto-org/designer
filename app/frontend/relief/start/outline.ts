// The outline of a land as the hand works on it: its corners in grid metres,
// pulled, added, taken out, a side drawn again. A corner nobody touched keeps
// the very coordinates it had: correcting one side moves nothing else.
// Pure, tested in test/frontend/relief.

import type { Geometry, MultiPolygon, Position } from 'geojson'
import { toGrid, toLngLat, type GridMeta } from '../grid.ts'
import type { Spot } from '../stroke/drain.ts'
import { closedLoop, loopOf } from '../stroke/loop.ts'

/** `at`: the coordinates it came with, as long as it stays where it was. */
export type Corner = Spot & { at?: Position }
/** Polygons, each its outer ring then its holes; rings are open, the last corner joins the first. */
export type Shape = Corner[][][]
/** One corner of a shape, or the side that starts from it. */
export type Place = { polygon: number; ring: number; index: number }
export type Grip = { is: 'corner' | 'side'; place: Place; at: Spot; metres: number }

const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)

export function shapeOf(meta: GridMeta, geometry: Geometry | null | undefined): Shape {
  const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : []
  return polygons.map((rings) => rings.map((ring) => ring.slice(0, -1).map((at) => ({ ...toGrid(meta, at), at }))))
}

export function geometryOf(meta: GridMeta, shape: Shape): MultiPolygon | null {
  const polygons = shape.map((rings) => rings.filter((ring) => ring.length > 2).map((ring) => {
    const line = ring.map((corner) => corner.at ?? toLngLat(meta, corner))
    return [...line, line[0]]
  })).filter((rings) => rings.length)
  return polygons.length ? { type: 'MultiPolygon', coordinates: polygons } : null
}

/** What is nearest the hand: a corner within `reach` metres first, then a side. */
export function gripAt(shape: Shape, p: Spot, reach: number): Grip | null {
  const { corner, side } = nearest(shape, p, reach)
  return corner ?? side
}

/** The nearest side within `reach` metres, however near a corner is. */
export const sideAt = (shape: Shape, p: Spot, reach: number): Grip | null => nearest(shape, p, reach).side

function nearest(shape: Shape, p: Spot, reach: number): { corner: Grip | null; side: Grip | null } {
  let corner: Grip | null = null
  let side: Grip | null = null
  shape.forEach((rings, polygon) => rings.forEach((ring, r) => ring.forEach((a, index) => {
    const place = { polygon, ring: r, index }
    const metres = far(a, p)
    if (metres <= reach && metres < (corner?.metres ?? Infinity)) corner = { is: 'corner', place, at: a, metres }
    const b = ring[(index + 1) % ring.length]
    const [ux, uy] = [b.x - a.x, b.y - a.y]
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * ux + (p.y - a.y) * uy) / (ux * ux + uy * uy || 1)))
    const at = { x: a.x + ux * t, y: a.y + uy * t }
    const away = far(at, p)
    if (away <= reach && away < (side?.metres ?? Infinity)) side = { is: 'side', place, at, metres: away }
  })))
  return { corner, side }
}

const changed = (shape: Shape, { polygon, ring }: Place, next: (corners: Corner[]) => Corner[]): Shape =>
  shape.map((rings, p) => (p === polygon ? rings.map((corners, r) => (r === ring ? next(corners) : corners)) : rings))

/** The outline once a corner, or a new one on a side, went to `to`. */
export function pulled(shape: Shape, { is, place }: Pick<Grip, 'is' | 'place'>, to: Spot): Shape {
  const corner = { x: to.x, y: to.y }
  return changed(shape, place, (ring) => (is === 'corner'
    ? ring.map((p, i) => (i === place.index ? corner : p))
    : [...ring.slice(0, place.index + 1), corner, ...ring.slice(place.index + 1)]))
}

/** Without one of its corners; null when three only are left, which still make a land. */
export function without(shape: Shape, place: Place): Shape | null {
  const ring = shape[place.polygon]?.[place.ring]
  if (!ring || ring.length < 4) return null
  return changed(shape, place, (corners) => corners.filter((_, i) => i !== place.index))
}

const cross = (o: Spot, a: Spot, b: Spot) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
const meet = (a: Spot, b: Spot, c: Spot, d: Spot) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0

/** Whether the two sides around a corner cut another side: an outline that crosses itself encloses nothing one can say. */
export function crossesAt(shape: Shape, { polygon, ring, index }: Place): boolean {
  const corners = shape[polygon]?.[ring] ?? []
  const n = corners.length
  const at = (i: number) => corners[(i + n) % n]
  for (const from of [index - 1, index]) {
    const [a, b] = [at(from), at(from + 1)]
    for (let i = 0; i < n; i++) {
      const [c, d] = [at(i), at(i + 1)]
      if (c !== a && c !== b && d !== a && d !== b && meet(a, b, c, d)) return true
    }
  }
  return false
}

/** Douglas and Peucker: the points of a line that count, to within `tolerance` metres. */
export function thinned(line: readonly Spot[], tolerance: number): Spot[] {
  if (line.length < 3) return [...line]
  const [a, b] = [line[0], line[line.length - 1]]
  const long = far(a, b)
  let [index, most] = [0, 0]
  for (let i = 1; i < line.length - 1; i++) {
    const away = long < 1e-9 ? far(a, line[i]) : Math.abs(cross(a, b, line[i])) / long
    if (away > most) [index, most] = [i, away]
  }
  if (most <= tolerance) return [a, b]
  return [...thinned(line.slice(0, index + 1), tolerance).slice(0, -1), ...thinned(line.slice(index), tolerance)]
}

/** Under this, a loop is a slip of the hand (m²). */
export const LEAST_M2 = 20

/** A loop left out this large, against the one kept, was meant: the way crosses itself, it did not only tremble. */
const LOOP_SHARE = 0.1

/** Whether a way round goes over itself and makes two lands of one, like an eight. */
export function crossesItself(way: readonly Spot[]): boolean {
  const { ring, leftM2 } = loopOf(way)
  return leftM2 >= LEAST_M2 / 4 && leftM2 > flatArea(ring) * LOOP_SHARE
}

/** The corners of a land one's hand went round: `tolerance`, in metres, is how much it trembles. Null under `least` m². */
export function cornersOf(way: readonly Spot[], tolerance: number, least = LEAST_M2): Corner[] | null {
  const loop = closedLoop(way)
  if (loop.length < 3) return null
  // From the point farthest from the start, so that both halves have a chord to be measured on.
  const opposite = loop.reduce((best, p, i) => (far(p, loop[0]) > far(loop[best], loop[0]) ? i : best), 0)
  const ring = [...thinned(loop.slice(0, opposite + 1), tolerance).slice(0, -1), ...thinned([...loop.slice(opposite), loop[0]], tolerance).slice(0, -1)]
  // The hand starts and ends anywhere: that point is a corner only if it makes one.
  const [last, first, next] = [ring[ring.length - 1], ring[0], ring[1]]
  if (ring.length > 3 && Math.abs(cross(last, next, first)) / (far(last, next) || 1) <= tolerance) ring.shift()
  return ring.length > 2 && flatArea(ring) >= least ? ring.map(({ x, y }) => ({ x, y })) : null
}

export function flatArea(ring: readonly Spot[]): number {
  let twice = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) twice += ring[j].x * ring[i].y - ring[i].x * ring[j].y
  return Math.abs(twice) / 2
}

/**
 * One side drawn again: a line that leaves the outline and comes back to it
 * takes the place of what lay between. Of the two ways round, the one that
 * changes the land least; null when the line does not start and end on it.
 */
export function redrawn(shape: Shape, line: readonly Spot[], reach: number, tolerance: number): Shape | null {
  const [from, to] = [gripAt(shape, line[0], reach), gripAt(shape, line[line.length - 1], reach)]
  if (!from || !to || from.place.polygon !== to.place.polygon || from.place.ring !== to.place.ring) return null
  const ring = shape[from.place.polygon][from.place.ring]
  const way = thinned(line, tolerance).slice(1, -1)
  const n = ring.length
  const along = ({ is, place, at }: Grip) => (is === 'corner' ? place.index : place.index + far(ring[place.index], at) / (far(ring[place.index], ring[(place.index + 1) % n]) || 1))
  const [start, end] = [along(from), along(to)]
  // The corners kept, going on from where the line comes back to where it left.
  const kept = (a: number, b: number) => {
    const span = ((b - a) % n + n) % n || n
    return Array.from({ length: n }, (_, k) => (Math.floor(a) + 1 + k)).filter((i) => i - a < span - 1e-9).map((i) => ring[((i % n) + n) % n])
  }
  const forth = [spot(from), ...way, spot(to), ...kept(end, start)]
  const back = [spot(to), ...[...way].reverse(), spot(from), ...kept(start, end)]
  const area = flatArea(ring)
  const next = [forth, back].map(tidy).filter((corners) => corners.length > 2)
    .sort((a, b) => Math.abs(flatArea(a) - area) - Math.abs(flatArea(b) - area))[0]
  if (!next) return null
  const made = changed(shape, from.place, () => next)
  return next.some((_, index) => crossesAt(made, { ...from.place, index })) ? null : made
}

const spot = ({ is, at }: Grip): Corner => (is === 'corner' ? at as Corner : { x: at.x, y: at.y })
const tidy = (ring: Corner[]) => ring.filter((p, i) => far(p, ring[(i + 1) % ring.length]) > 0.05)

/** Along its sides a point every few metres, so that the line lies on the relief. */
export function draped(ring: readonly Spot[], every: number, closed = true): Spot[] {
  const out: Spot[] = []
  const n = ring.length
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b] = [ring[i], ring[(i + 1) % n]]
    const parts = Math.max(1, Math.ceil(far(a, b) / every))
    for (let k = 0; k < parts; k++) out.push({ x: a.x + ((b.x - a.x) * k) / parts, y: a.y + ((b.y - a.y) * k) / parts })
  }
  if (!closed && n) out.push(ring[n - 1])
  return out
}

/** How far an outline comes to the edge of the relief it is drawn on (m): under zero, it goes past it. */
export function roomLeft(meta: GridMeta, shape: Shape): number {
  const [width, height] = [(meta.cols - 1) * meta.cellSizeM, (meta.rows - 1) * meta.cellSizeM]
  return Math.min(Infinity, ...shape.flat(2).map(({ x, y }) => Math.min(x, y, width - x, height - y)))
}

export function contains(shape: Shape, p: Spot): boolean {
  return shape.some((rings) => rings.reduce((inside, ring) => {
    let odd = false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = [ring[i], ring[j]]
      if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) odd = !odd
    }
    return odd ? !inside : inside
  }, false))
}

export function middleOf(shape: Shape): Spot | null {
  const all = shape.flatMap((rings) => rings[0] ?? [])
  if (!all.length) return null
  return { x: all.reduce((sum, p) => sum + p.x, 0) / all.length, y: all.reduce((sum, p) => sum + p.y, 0) / all.length }
}
