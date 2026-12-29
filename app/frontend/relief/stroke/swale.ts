// The swale under the hand: the stroke takes the level line of its first
// point and runs along it as far as the hand goes. The hand is followed step
// by step along that line, never jumping to another of its bends.
// Pure geometry in grid cells, tested in test/frontend/relief.

import { type CellPoint, type ContourField, type ContourLine } from '../contourTrace.ts'
import { SWALE_MAX_M } from '../waterTool.ts'

/** How far along the line one looks for the hand, besides what it just travelled (m). */
const REACH_M = 12
/** The line kept in the map may leave the traced one by this much, across (cells) and in height (m). */
const ACROSS = 0.3
const OFF_LEVEL_M = 0.015

export class SwaleStroke {
  readonly level: number
  private readonly points: readonly CellPoint[]
  /** Distance (cells) of each point from the first. */
  private readonly at: Float64Array
  private readonly closed: boolean
  private readonly total: number
  private readonly cell: number
  private readonly start: number
  private last: CellPoint
  /** Where the hand is along the line (cells from its first point; on a ring, past its end or before its start). */
  along: number
  /** How far the hand is from the line (m). */
  off = 0

  private constructor(line: ContourLine, start: CellPoint, cellM: number) {
    this.level = line.level
    this.points = line.closed ? [...line.points, line.points[0]] : line.points
    this.closed = line.closed
    this.cell = cellM
    this.at = new Float64Array(this.points.length)
    for (let i = 1; i < this.points.length; i++) this.at[i] = this.at[i - 1] + Math.hypot(this.points[i].c - this.points[i - 1].c, this.points[i].r - this.points[i - 1].r)
    this.total = this.at[this.at.length - 1]
    this.last = start
    this.along = this.nearest(start, 0, this.total).along
    this.start = this.along
  }

  /** The level line through the first point, or null on flat ground. */
  static from(field: ContourField, start: CellPoint, cellM: number): SwaleStroke | null {
    const line = field.trace(start.c, start.r)
    return line && line.points.length > 1 ? new SwaleStroke(line, start, cellM) : null
  }

  get lengthM(): number { return Math.abs(this.along - this.start) * this.cell }

  /** The hand is at `p`: the swale's end goes to the nearest place of its line. */
  follow(p: CellPoint) {
    const reach = REACH_M / this.cell + 2 * Math.hypot(p.c - this.last.c, p.r - this.last.r)
    const most = Math.min(SWALE_MAX_M / this.cell, this.closed ? this.total * 0.96 : Infinity)
    const near = this.nearest(p, Math.max(this.along - reach, this.start - most), Math.min(this.along + reach, this.start + most))
    this.last = p
    this.along = near.along
    this.off = near.distance * this.cell
  }

  /** The point of the line at `along`. */
  point(along: number): CellPoint {
    const s = this.wrapped(along)
    const i = this.before(s)
    const a = this.points[i]
    const b = this.points[i + 1]
    const length = this.at[i + 1] - this.at[i]
    const t = length ? (s - this.at[i]) / length : 0
    return { c: a.c + (b.c - a.c) * t, r: a.r + (b.r - a.r) * t }
  }

  /** The line from the first point to `along` (where the hand is). */
  trace(along = this.along): CellPoint[] { return this.piece(this.start, along) }

  /** The level line on each side of the first point, `reachM` metres each way: where a swale would run. */
  guide(reachM: number): CellPoint[] {
    const reach = this.closed ? Math.min(reachM / this.cell, this.total / 2) : reachM / this.cell
    return this.piece(this.start - reach, this.start + reach)
  }

  private piece(from: number, to: number): CellPoint[] {
    const a = this.closed ? from : Math.max(0, Math.min(this.total, from))
    const b = this.closed ? to : Math.max(0, Math.min(this.total, to))
    const low = Math.min(a, b)
    const high = Math.max(a, b)
    const inner: CellPoint[] = []
    const last = this.points.length - (this.closed ? 1 : 0)
    // The points of the line met on the way, ring after ring.
    const rounds = this.closed ? [Math.floor(low / this.total), Math.floor(high / this.total)] : [0, 0]
    for (let round = rounds[0]; round <= rounds[1]; round++) {
      for (let i = 0; i < last; i++) {
        const s = round * this.total + this.at[i]
        if (s > low + 1e-6 && s < high - 1e-6) inner.push(this.points[i])
      }
    }
    if (b < a) inner.reverse()
    return [this.point(a), ...inner, this.point(b)]
  }

  private wrapped(s: number): number {
    if (!this.closed) return Math.max(0, Math.min(this.total, s))
    return ((s % this.total) + this.total) % this.total
  }

  /** The point just before `s` along the line. */
  private before(s: number): number {
    let low = 0
    let high = this.at.length - 2
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (this.at[mid] <= s) low = mid
      else high = mid - 1
    }
    return low
  }

  private nearest(p: CellPoint, from: number, to: number): { along: number; distance: number } {
    let best = { along: Math.max(from, Math.min(to, this.along ?? from)), distance: Infinity }
    const rounds = this.closed ? [Math.floor(from / this.total), Math.floor(to / this.total)] : [0, 0]
    for (let round = rounds[0]; round <= rounds[1]; round++) {
      const base = round * (this.closed ? this.total : 0)
      const first = this.before(Math.max(0, from - base))
      const last = this.before(Math.min(this.total, to - base))
      for (let i = first; i <= last; i++) {
        const a = this.points[i]
        const b = this.points[i + 1]
        const length = this.at[i + 1] - this.at[i]
        const t = length ? ((p.c - a.c) * (b.c - a.c) + (p.r - a.r) * (b.r - a.r)) / (length * length) : 0
        const s = Math.max(from, Math.min(to, base + this.at[i] + Math.max(0, Math.min(1, t)) * length))
        const k = length ? (s - base - this.at[i]) / length : 0
        const d = Math.hypot(p.c - a.c - (b.c - a.c) * k, p.r - a.r - (b.r - a.r) * k)
        if (d < best.distance) best = { along: s, distance: d }
      }
    }
    return best
  }
}

/**
 * The line as the map keeps it, with as few points as hold it to its level:
 * a chord never strays from the traced line, nor from the height of the water.
 */
export function heldLevel(line: readonly CellPoint[], heightAt: (c: number, r: number) => number | null, level: number): CellPoint[] {
  if (line.length < 3) return [...line]
  const keep = new Uint8Array(line.length)
  keep[0] = keep[line.length - 1] = 1
  const stack: Array<[number, number]> = [[0, line.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()!
    if (last - first < 2) continue
    const a = line[first]
    const b = line[last]
    const dc = b.c - a.c
    const dr = b.r - a.r
    const length2 = dc * dc + dr * dr
    let worst = 0
    let index = -1
    for (let k = first + 1; k < last; k++) {
      const p = line[k]
      const t = length2 ? Math.min(1, Math.max(0, ((p.c - a.c) * dc + (p.r - a.r) * dr) / length2)) : 0
      const c = a.c + dc * t
      const r = a.r + dr * t
      const across = Math.hypot(p.c - c, p.r - r) / ACROSS
      const z = heightAt(c, r)
      const own = heightAt(p.c, p.r)
      // Only what the chord adds: the traced line has its own few centimetres.
      const off = z == null || own == null ? 0 : (Math.abs(z - level) - Math.abs(own - level)) / OFF_LEVEL_M
      const bad = Math.max(across, off)
      if (bad > worst) { worst = bad; index = k }
    }
    if (worst > 1 && index > 0) {
      keep[index] = 1
      stack.push([first, index], [index, last])
    }
  }
  return line.filter((_, k) => keep[k])
}
