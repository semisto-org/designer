// Finger gestures of the map editor on a tablet (Chris on his iPad, 2026-12-07):
// - a tap with two fingers undoes, a tap with three redoes, as in Procreate or
//   Concepts (a double tap stays MapLibre's zoom);
// - two fingers on a shape being moved turn it (and carry it) instead of the map.
// No imports, so node:test can load it.

export type Pixel = { x: number; y: number }
export type Position = number[]

/** A finger on the glass: where it went down, where it is now. */
export type Finger = { id: number; from: Pixel; at: Pixel }

/** How far a finger may slide during a tap, in CSS pixels, and how long the tap may last. */
export const TAP_SLOP = 12
export const TAP_MS = 350

/**
 * A finger tap, read when the last finger lifts: how many fingers were down
 * together at most, how long since the first touched, and how far each slid.
 * 2 = undo, 3 = redo; null for anything else (a pinch, a long press, a pan).
 */
export function fingerTap(gesture: { maxFingers: number; startedAt: number; endedAt: number; fingers: Finger[] }): 'undo' | 'redo' | null {
  if (gesture.endedAt - gesture.startedAt > TAP_MS) return null
  if (gesture.fingers.some((f) => Math.hypot(f.at.x - f.from.x, f.at.y - f.from.y) > TAP_SLOP)) return null
  if (gesture.maxFingers === 2) return 'undo'
  if (gesture.maxFingers === 3) return 'redo'
  return null
}

/** The angle of the line from a to b, in radians. */
export const angleOf = (a: Pixel, b: Pixel) => Math.atan2(b.y - a.y, b.x - a.x)
export const midpoint = (a: Pixel, b: Pixel): Pixel => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/**
 * Where two fingers took a shape: the line between them at the start and now.
 * The shape turns by the change of that line's angle around its first middle,
 * then follows the middle, like a sheet of paper under two fingers.
 */
export type TwoFingers = { from: [Pixel, Pixel]; to: [Pixel, Pixel] }

export function turn(fingers: TwoFingers) {
  const [a0, b0] = fingers.from
  const [a1, b1] = fingers.to
  let angle = angleOf(a1, b1) - angleOf(a0, b0)
  // The short way round: -170° and +190° are the same turn.
  if (angle > Math.PI) angle -= 2 * Math.PI
  if (angle < -Math.PI) angle += 2 * Math.PI
  return { angle, pivot: midpoint(a0, b0), to: midpoint(a1, b1) }
}

/** A point of the screen turned by `angle` around `pivot`, then carried from `pivot` to `to`. */
export function turnPixel(p: Pixel, move: { angle: number; pivot: Pixel; to: Pixel }): Pixel {
  const dx = p.x - move.pivot.x
  const dy = p.y - move.pivot.y
  const cos = Math.cos(move.angle)
  const sin = Math.sin(move.angle)
  return { x: move.to.x + dx * cos - dy * sin, y: move.to.y + dx * sin + dy * cos }
}

type Coordinates = Position | Coordinates[]
type AnyGeometry = { type: string; coordinates?: Coordinates; geometries?: AnyGeometry[] }

/** Every position of a geometry (point, line, surface, multi-, collection) moved by `fn`. */
export function mapPositions<G extends AnyGeometry>(geometry: G, fn: (p: Position) => Position): G {
  if (geometry.type === 'GeometryCollection') return { ...geometry, geometries: (geometry.geometries ?? []).map((g) => mapPositions(g, fn)) }
  const walk = (c: Coordinates): Coordinates => (typeof c[0] === 'number' ? fn(c as Position) : (c as Coordinates[]).map(walk))
  return { ...geometry, coordinates: walk(geometry.coordinates as Coordinates) }
}

/**
 * Shapes as two fingers leave them, turned on the screen (so a shape keeps
 * its proportions, whatever the latitude) and read back on the ground.
 * Several shapes turn together around the same middle, keeping their layout.
 */
export function turnShape<G extends AnyGeometry>(
  shape: G, fingers: TwoFingers,
  project: (p: Position) => Pixel, unproject: (p: Pixel) => Position,
): G {
  const move = turn(fingers)
  return mapPositions(shape, (p) => unproject(turnPixel(project(p), move)))
}

type Shape = { type: 'LineString'; coordinates: Position[] } | { type: 'Polygon'; coordinates: Position[][] }

/** Is a finger on the shape: inside a polygon, or within `slop` pixels of its outline or of a line? */
export function onShape(shape: Shape, at: Pixel, project: (p: Position) => Pixel, slop = 24): boolean {
  const rings = shape.type === 'Polygon' ? (shape.coordinates as Position[][]) : [shape.coordinates as Position[]]
  const screen = rings.map((ring) => ring.map(project))
  if (shape.type === 'Polygon' && inside(screen[0], at) && !screen.slice(1).some((hole) => inside(hole, at))) return true
  return screen.some((ring) => ring.some((p, i) => i > 0 && distanceToSegment(at, ring[i - 1], p) <= slop))
}

function inside(ring: Pixel[], p: Pixel): boolean {
  let within = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]
    const b = ring[j]
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) within = !within
  }
  return within
}

function distanceToSegment(p: Pixel, a: Pixel, b: Pixel): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}
