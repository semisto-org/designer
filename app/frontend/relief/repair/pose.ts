// Where what the hand holds goes: carried, turned, spread. Everything is in
// grid metres (x east, y south); an element that did not move keeps its very
// coordinates. Pure, tested in test/frontend/relief.

import type { Geometry, Position } from 'geojson'
import type { Spot } from '../stroke/drain.ts'

/** From where it stood: metres east and south, radians clockwise (seen from above), how far apart. */
export type Pose = { dx: number; dy: number; turn: number; spread: number }
export const STILL: Pose = { dx: 0, dy: 0, turn: 0, spread: 1 }

/** Less than this (m) is no move: the coordinates stay as the map has them. */
const STIRRED_M = 0.004

export const isStill = ({ dx, dy, turn, spread }: Pose) => Math.hypot(dx, dy) < STIRRED_M && Math.abs(turn) < 1e-4 && Math.abs(spread - 1) < 1e-4

export function turnedAround(p: Spot, centre: Spot, angle: number): Spot {
  if (!angle) return p
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const [x, y] = [p.x - centre.x, p.y - centre.y]
  return { x: centre.x + x * cos - y * sin, y: centre.y + x * sin + y * cos }
}

/**
 * Where a spot of one element goes. All turn around `pivot`; spread apart,
 * each keeps its own size and only its middle goes away from the others'.
 */
export function posed(p: Spot, pose: Pose, pivot: Spot, middle: Spot): Spot {
  const away = { x: (middle.x - pivot.x) * (pose.spread - 1), y: (middle.y - pivot.y) * (pose.spread - 1) }
  const at = turnedAround({ x: p.x + away.x, y: p.y + away.y }, pivot, pose.turn)
  return { x: at.x + pose.dx, y: at.y + pose.dy }
}

/** The middle of what holds some spots. */
export function middleOfAll(spots: readonly Spot[]): Spot {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { x, y } of spots) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x)
    y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }
}

type Grid = { toGrid: (p: Position) => Spot; toLngLat: (p: Spot) => [number, number] }

/** A geometry whose every point goes where `place` says; one that stays keeps its coordinates, to the last figure. */
export function placed<G extends Geometry>(geometry: G, place: (p: Spot) => Spot, { toGrid, toLngLat }: Grid): G {
  if (geometry.type === 'GeometryCollection') return geometry
  let stirred = false
  const move = (value: unknown): unknown => {
    if (!Array.isArray(value) || typeof value[0] !== 'number') return (value as unknown[]).map(move)
    const from = toGrid(value as Position)
    const to = place(from)
    if (Math.hypot(to.x - from.x, to.y - from.y) < STIRRED_M) return value
    stirred = true
    return toLngLat(to)
  }
  const coordinates = move((geometry as Exclude<Geometry, { type: 'GeometryCollection' }>).coordinates)
  return stirred ? { ...geometry, coordinates } as G : geometry
}

/** The side an element faces once turned (whole degrees from north, as its sheet asks). */
export const facing = (heading: number, turn: number) => ((Math.round(heading + (turn * 180) / Math.PI) % 360) + 360) % 360

/** How long a line is, and how far along it (0–1) each of its points stands. */
export function sharesAlong(line: readonly Spot[]): number[] {
  const at = [0]
  for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y))
  const total = at[at.length - 1] || 1
  return at.map((s) => s / total)
}

/**
 * A line tied at one end or both (a ditch that leaves a pond): each end goes
 * with what it is tied to, what lies between follows in proportion.
 */
export function tied(line: readonly Spot[], first: ((p: Spot) => Spot) | null, last: ((p: Spot) => Spot) | null): Spot[] {
  const shares = sharesAlong(line)
  return line.map((p, i) => {
    const [a, b] = [first?.(p) ?? p, last?.(p) ?? p]
    const s = shares[i]
    return { x: a.x * (1 - s) + b.x * s, y: a.y * (1 - s) + b.y * s }
  })
}

/** What lies along a line follows it when its points move: the plants of a hedge, the slabs of a path. */
export function alongWith(before: readonly Spot[], after: readonly Spot[]): (p: Spot) => Spot {
  return (p) => {
    let best = { d: Infinity, i: 0, t: 0 }
    for (let i = 1; i < before.length; i++) {
      const [a, b] = [before[i - 1], before[i]]
      const [ux, uy] = [b.x - a.x, b.y - a.y]
      const t = Math.min(1, Math.max(0, ((p.x - a.x) * ux + (p.y - a.y) * uy) / (ux * ux + uy * uy || 1)))
      const d = Math.hypot(p.x - a.x - ux * t, p.y - a.y - uy * t)
      if (d < best.d) best = { d, i: i - 1, t }
    }
    if (before.length < 2 || after.length !== before.length) return p
    const { i, t } = best
    const by = (key: 'x' | 'y') => (after[i][key] - before[i][key]) * (1 - t) + (after[i + 1][key] - before[i + 1][key]) * t
    return { x: p.x + by('x'), y: p.y + by('y') }
  }
}
