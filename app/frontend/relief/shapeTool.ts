// Drawing and reshaping an element straight on the 3D terrain: a point, a
// line or an outline placed click by click, then its points dragged, added
// or removed, or the whole shape carried elsewhere. Pure functions in grid
// metres (x east, y south), no three.js: the controller turns pointers into
// ground points and draws what these tools hold (controller.ts), and tells
// how far the pointer is, on screen, from a point of the shape.

import type { Geometry, Position } from 'geojson'

export type XY = { x: number; y: number }
export type ShapeKind = 'point' | 'linestring' | 'polygon'

/** How far the pointer stands from a point of the shape, in screen pixels. */
export type Reach = (point: XY) => number

/** A pointer this close (px) takes the point; a finger is wider. */
export const GRAB_PX = 14
export const TOUCH_GRAB_PX = 26

/** The fewest points a shape is made of. */
export function fewestPoints(shape: ShapeKind): number {
  return shape === 'polygon' ? 3 : shape === 'linestring' ? 2 : 1
}

/** A new element drawn click by click. */
export class DrawTool {
  readonly shape: ShapeKind
  points: XY[] = []
  /** Where the pointer is: the next point, not placed yet. */
  cursor: XY | null = null

  constructor(shape: ShapeKind) {
    this.shape = shape
  }

  hover(p: XY) {
    this.cursor = p
  }

  /**
   * A click at `p`. True when it ends the drawing: a point, a click back on
   * the first point of an outline, or a second click on the last point.
   */
  click(p: XY, reach: Reach, within = GRAB_PX): boolean {
    this.cursor = null
    if (this.shape === 'point') {
      this.points = [p]
      return true
    }
    const count = this.points.length
    if (this.shape === 'polygon' && count >= 3 && reach(this.points[0]) <= within) return true
    // A double click: its second click places nothing more.
    if (count && reach(this.points[count - 1]) <= within / 2) return this.ready
    this.points.push(p)
    return false
  }

  /** Enough points to stop here. */
  get ready(): boolean {
    return this.points.length >= fewestPoints(this.shape)
  }

  /** The last point taken back; false when there was none. */
  back(): boolean {
    return this.points.pop() != null
  }

  /** The line to draw now, the pointer's point included. */
  get trace(): XY[] {
    return this.cursor ? [...this.points, this.cursor] : [...this.points]
  }
}

type Grab =
  | { what: 'vertex'; index: number; from: XY[]; moved: boolean }
  | { what: 'whole'; at: XY; from: XY[]; moved: boolean }

/** An element's shape changed: its points, or the whole of it. */
export class EditTool {
  readonly shape: ShapeKind
  points: XY[]
  /** Carry the whole shape, wherever it is taken. */
  readonly whole: boolean
  /** The point last taken: « Supprimer ce point » is about it. */
  picked: number | null = null
  private grabbed: Grab | null = null
  private past: XY[][] = []

  /** `points`: an outline is given open (its first point not repeated). */
  constructor(shape: ShapeKind, points: readonly XY[], whole = false) {
    this.shape = shape
    this.points = points.map((p) => ({ ...p }))
    this.whole = whole || shape === 'point'
  }

  get grabbing(): boolean { return this.grabbed != null }
  get canUndo(): boolean { return this.past.length > 0 }

  /** Halfway along each side: taken, it becomes a new point. */
  get midpoints(): XY[] {
    if (this.whole) return []
    const sides = this.shape === 'polygon' ? this.points.length : this.points.length - 1
    return Array.from({ length: Math.max(0, sides) }, (_, i) => {
      const [a, b] = [this.points[i], this.points[(i + 1) % this.points.length]]
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    })
  }

  /**
   * The pointer went down at `p`: takes the nearest point within reach, else
   * the middle of a side (which becomes a point). When the whole shape is
   * carried, takes it from anywhere on it. False: nothing here, the pointer
   * turns the view as usual.
   */
  grab(p: XY, reach: Reach, within = GRAB_PX): boolean {
    const from = this.points.map((q) => ({ ...q }))
    if (this.whole) {
      const near = nearest(this.points, reach)
      const onIt = near.distance <= within * 1.5 || this.sidesReach(reach) <= within || (this.shape === 'polygon' && inside(p, this.points))
      if (!onIt) return false
      this.grabbed = { what: 'whole', at: p, from, moved: false }
      return true
    }
    const vertex = nearest(this.points, reach)
    if (vertex.distance <= within) {
      this.picked = vertex.index
      this.grabbed = { what: 'vertex', index: vertex.index, from, moved: false }
      return true
    }
    const middle = nearest(this.midpoints, reach)
    if (middle.distance > within) return false
    this.points.splice(middle.index + 1, 0, { ...p })
    this.picked = middle.index + 1
    this.grabbed = { what: 'vertex', index: middle.index + 1, from, moved: true }
    return true
  }

  drag(p: XY) {
    const grab = this.grabbed
    if (!grab) return
    grab.moved = true
    if (grab.what === 'vertex') this.points[grab.index] = { ...p }
    else this.points = grab.from.map((q) => ({ x: q.x + p.x - grab.at.x, y: q.y + p.y - grab.at.y }))
  }

  /** The pointer went up; true when the shape changed. */
  drop(): boolean {
    const grab = this.grabbed
    this.grabbed = null
    if (!grab?.moved) return false
    this.past.push(grab.from)
    return true
  }

  /** A click away from the shape while carrying it whole: it goes there. */
  put(p: XY) {
    if (!this.whole) return
    this.past.push(this.points.map((q) => ({ ...q })))
    const centre = middleOf(this.points)
    this.points = this.points.map((q) => ({ x: q.x + p.x - centre.x, y: q.y + p.y - centre.y }))
  }

  /** The point last taken goes; false when the shape would have too few. */
  removePicked(): boolean {
    if (this.picked == null || this.whole || this.points.length <= fewestPoints(this.shape)) return false
    this.past.push(this.points.map((q) => ({ ...q })))
    this.points.splice(this.picked, 1)
    this.picked = null
    return true
  }

  back(): boolean {
    const before = this.past.pop()
    if (!before) return false
    this.points = before
    this.picked = null
    return true
  }

  private sidesReach(reach: Reach): number {
    if (this.points.length < 2) return Infinity
    let best = Infinity
    const sides = this.shape === 'polygon' ? this.points.length : this.points.length - 1
    for (let i = 0; i < sides; i++) {
      const [a, b] = [this.points[i], this.points[(i + 1) % this.points.length]]
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2))
      for (let k = 0; k <= steps; k++) best = Math.min(best, reach({ x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps }))
    }
    return best
  }
}

function nearest(points: readonly XY[], reach: Reach): { index: number; distance: number } {
  let best = { index: -1, distance: Infinity }
  points.forEach((p, index) => {
    const distance = reach(p)
    if (distance < best.distance) best = { index, distance }
  })
  return best
}

export function middleOf(points: readonly XY[]): XY {
  const sum = points.reduce((s, p) => ({ x: s.x + p.x, y: s.y + p.y }), { x: 0, y: 0 })
  return { x: sum.x / points.length, y: sum.y / points.length }
}

/** A closed ring of points around a centre (metres). */
export function circle(centre: XY, radius: number, count = 32): XY[] {
  return Array.from({ length: count + 1 }, (_, k) => {
    const angle = ((k % count) / count) * Math.PI * 2
    return { x: centre.x + Math.cos(angle) * radius, y: centre.y + Math.sin(angle) * radius }
  })
}

/** Whether a point is inside an outline (open or closed ring). */
export function inside(p: XY, ring: readonly XY[]): boolean {
  let within = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i], ring[j]]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) within = !within
  }
  return within
}

/** The point of a line nearest to another. */
export function closestOnLine(p: XY, line: readonly XY[]): XY {
  let best = line[0]
  let far = Math.hypot(p.x - best.x, p.y - best.y)
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]]
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const along = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
    const q = { x: a.x + dx * along, y: a.y + dy * along }
    const distance = Math.hypot(p.x - q.x, p.y - q.y)
    if (distance < far) [best, far] = [q, distance]
  }
  return best
}

/** How far a point is from a line (metres). */
export function distanceToLine(p: XY, line: readonly XY[]): number {
  const q = closestOnLine(p, line)
  return Math.hypot(p.x - q.x, p.y - q.y)
}

/** The line with a point at least every `step` metres, so that it follows the ground. */
export function densified(points: readonly XY[], step: number): XY[] {
  const out: XY[] = points.length ? [points[0]] : []
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]]
    const parts = Math.min(400, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step)))
    for (let k = 1; k <= parts; k++) out.push({ x: a.x + ((b.x - a.x) * k) / parts, y: a.y + ((b.y - a.y) * k) / parts })
  }
  return out
}

export type ShapeMeasure = { lengthM: number | null; areaM2: number | null }

/** Length of a line, area of an outline. */
export function measured(shape: ShapeKind, points: readonly XY[]): ShapeMeasure {
  if (shape === 'polygon' && points.length >= 3) {
    const twice = points.reduce((sum, a, i) => {
      const b = points[(i + 1) % points.length]
      return sum + a.x * b.y - b.x * a.y
    }, 0)
    return { lengthM: null, areaM2: Math.abs(twice) / 2 }
  }
  if (shape === 'point' || points.length < 2) return { lengthM: null, areaM2: null }
  return { lengthM: points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0), areaM2: null }
}

/** The shape kind of a geometry these tools can change, else null (several lines, several surfaces). */
export function shapeOf(geometry: Geometry | null | undefined): ShapeKind | null {
  return geometry?.type === 'Point' ? 'point' : geometry?.type === 'LineString' ? 'linestring' : geometry?.type === 'Polygon' ? 'polygon' : null
}

/** The points of a geometry on the grid, an outline open. */
export function pointsOf(geometry: Geometry, toGrid: (p: Position) => XY): XY[] {
  if (geometry.type === 'Point') return [toGrid(geometry.coordinates)]
  if (geometry.type === 'LineString') return geometry.coordinates.map(toGrid)
  return geometry.type === 'Polygon' ? geometry.coordinates[0].slice(0, -1).map(toGrid) : []
}

/**
 * The geometry of a shape. `holes` are those of the surface being changed:
 * they stay, or follow (`shift`, in metres) when the whole of it was carried.
 */
export function geometryOf(shape: ShapeKind, points: readonly XY[], toLngLat: (p: XY) => [number, number], holes: readonly XY[][] = []): Geometry {
  const coordinates = points.map(toLngLat)
  if (shape === 'point') return { type: 'Point', coordinates: coordinates[0] }
  if (shape === 'linestring') return { type: 'LineString', coordinates }
  const close = (ring: [number, number][]) => [...ring, ring[0]]
  return { type: 'Polygon', coordinates: [close(coordinates), ...holes.map((hole) => close(hole.map(toLngLat)))] }
}
