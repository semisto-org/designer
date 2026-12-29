// The hand's way as the map keeps a path or a ditch: a few points, set where
// the line turns, and the bends between them rounded by the map itself
// (`rounded`, as a path drawn in a few clicks). Few points are few handles:
// each one can be dragged afterwards. Pure, in grid metres, tested in
// test/frontend/relief.

import type { Spot } from './drain.ts'
import { lengthOf, SteadyLine } from './planting.ts'

/** Drawn as the map draws a path that bends (PATH_ROUNDING_DEFAULT in map/zones/zones.ts). */
export const SUPPLE = { rounded: true, rounding: 7 } as const
/** A turn sharper than this (rad) keeps a point close on each side, or the rounding would cut the corner short. */
const SHARP = (40 * Math.PI) / 180
const GUARD_M = 1.2

const between = (a: Spot, b: Spot) => Math.hypot(b.x - a.x, b.y - a.y)
const toward = (from: Spot, to: Spot, metres: number): Spot => {
  const share = metres / (between(from, to) || 1)
  return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }
}

function turnAt(a: Spot, at: Spot, b: Spot): number {
  const d = Math.atan2(b.y - at.y, b.x - at.x) - Math.atan2(at.y - a.y, at.x - a.x)
  return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))
}

/** How far the points between two ends leave the straight line that joins them (m). */
function strays(a: Spot, b: Spot, points: readonly Spot[]): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const length2 = dx * dx + dy * dy
  let most = 0
  for (const p of points) {
    const t = length2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2)) : 0
    most = Math.max(most, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t))
  }
  return most
}

/**
 * The line as it grows. A point is set as soon as the hand has bent away
 * from the last one, and never moves again: what is behind the hand is done.
 */
export class CurvedLine {
  /** How far the line may leave the hand's way (m). */
  private readonly within: number
  private readonly step: number
  private readonly way = new SteadyLine()
  private read = 0
  private readonly kept: Spot[] = []
  private open: Spot[] = []
  private guard = false

  constructor(within: number) {
    this.within = within
    this.step = Math.max(0.1, within)
  }

  add(p: Spot) {
    this.way.add(p, this.step)
    for (; this.read < this.way.points.length; this.read++) this.take(this.way.points[this.read])
  }

  private take(p: Spot) {
    const from = this.kept[this.kept.length - 1]
    if (!from) return void this.kept.push(p)
    if (this.guard && between(from, p) >= GUARD_M) {
      this.set(p)
      return
    }
    const last = this.open[this.open.length - 1]
    if (last && strays(from, p, this.open) > this.within) {
      this.guard = turnAt(from, last, p) > SHARP
      if (this.guard && between(from, last) > GUARD_M * 2) this.kept.push(toward(last, from, GUARD_M))
      this.kept.push(last)
      this.open = []
    }
    this.open.push(p)
  }

  private set(p: Spot) {
    this.kept.push(p)
    this.open = []
    this.guard = false
  }

  /** The few points of the line, up to the hand itself. */
  to(tip: Spot): Spot[] {
    const line = [...this.kept]
    const from = line[line.length - 1]
    if (!from) return [tip]
    const last = this.open[this.open.length - 1]
    if (last && strays(from, tip, this.open) > this.within) line.push(last)
    // A last step too small to be meant makes no point of its own.
    if (line.length > 1 && between(line[line.length - 1], tip) < this.within * 1.5) line.pop()
    return [...line, tip]
  }
}

/** Points along a line every `step` metres at most, with how far each is from its start. */
export function paced(line: readonly Spot[], step: number, most = 600): { points: Spot[]; at: number[] } {
  const pace = Math.max(step, lengthOf(line) / most)
  const points: Spot[] = []
  const at: number[] = []
  let gone = 0
  for (let i = 0; i < line.length; i++) {
    if (i) {
      const [a, b] = [line[i - 1], line[i]]
      const side = between(a, b)
      if (side < 1e-6) continue
      const pieces = Math.max(1, Math.ceil(side / pace))
      for (let k = 1; k < pieces; k++) {
        points.push(toward(a, b, (side * k) / pieces))
        at.push(gone + (side * k) / pieces)
      }
      gone += side
    }
    points.push(line[i])
    at.push(gone)
  }
  return { points, at }
}
