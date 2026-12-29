// What a stroke of the hand means: a tap, a line or a closed loop. Read in
// pixels, live while the hand moves and once more when it lifts, by the same
// rule: what one saw is what one gets. Pure, tested in test/frontend/relief.

export type Px = { x: number; y: number }
export type Reading = 'tap' | 'line' | 'loop'
export type PointerKind = 'mouse' | 'pen' | 'touch'

/** Under this travel (px), the hand did not draw. A finger rolls more than a tip. */
export const tapWithin = (pointer: PointerKind) => (pointer === 'touch' ? 12 : 8)
/** The loop closes when the hand comes back this near its start (px). */
export const closeWithin = (pointer: PointerKind) => (pointer === 'touch' ? 34 : 24)
/** Shorter than this (px), coming back is only a hesitation. */
export const LOOP_MIN_PX = 60
/** Still for this long (ms), the line is drawn straight. */
export const PAUSE_MS = 400
/** How far the hand trembles while it rests (px). */
const REST_PX = 4

export const between = (a: Px, b: Px) => Math.hypot(b.x - a.x, b.y - a.y)

export function travelOf(points: readonly Px[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += between(points[i - 1], points[i])
  return total
}

/** Points at least `step` px apart, the last one kept: the hand's tremor says nothing of its way. */
export function thinned(points: readonly Px[], step: number): Px[] {
  const out: Px[] = []
  for (const p of points) if (!out.length || between(out[out.length - 1], p) >= step) out.push(p)
  const last = points[points.length - 1]
  if (last && out[out.length - 1] !== last) out.push(last)
  return out
}

/** How far the stroke turned round, in radians, one way minus the other: a whole circle is 2π. */
export function turned(points: readonly Px[]): number {
  const line = thinned(points, 10)
  let total = 0
  for (let i = 2; i < line.length; i++) {
    const a = Math.atan2(line[i - 1].y - line[i - 2].y, line[i - 1].x - line[i - 2].x)
    const b = Math.atan2(line[i].y - line[i - 1].y, line[i].x - line[i - 1].x)
    let d = b - a
    if (d > Math.PI) d -= 2 * Math.PI
    if (d < -Math.PI) d += 2 * Math.PI
    total += d
  }
  return Math.abs(total)
}

/** Area enclosed once the end is joined to the start (px²). */
export function enclosed(points: readonly Px[]): number {
  let twice = 0
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) twice += points[j].x * points[i].y - points[i].x * points[j].y
  return Math.abs(twice) / 2
}

/** Share of the travel² a loop must enclose: a circle has 0.08, a line drawn there and back nearly nothing. */
const ROUND = 0.016
/** Turned by this much, the hand is drawing round even before it closes. */
const ROUND_TURN = (300 * Math.PI) / 180

export function readStroke(points: readonly Px[], pointer: PointerKind): Reading {
  if (!points.length) return 'tap'
  const start = points[0]
  const end = points[points.length - 1]
  const far = points.reduce((most, p) => Math.max(most, between(start, p)), 0)
  if (far < tapWithin(pointer)) return 'tap'
  const travel = travelOf(points)
  if (travel <= LOOP_MIN_PX || enclosed(points) < ROUND * travel * travel) return 'line'
  const gap = between(start, end)
  if (gap <= closeWithin(pointer)) return 'loop'
  return gap < travel * 0.3 && turned(points) >= ROUND_TURN ? 'loop' : 'line'
}

/** A stroke as it comes: the hand's points and when, and how long the tip has rested. */
export class Stroke {
  readonly pointer: PointerKind
  readonly points: Px[] = []
  readonly times: number[] = []
  private restFrom = 0
  private restAt: Px

  constructor(pointer: PointerKind, start: Px, at: number) {
    this.pointer = pointer
    this.points.push(start)
    this.times.push(at)
    this.restAt = start
    this.restFrom = at
  }

  get tip(): Px { return this.points[this.points.length - 1] }

  /** True when the hand really moved. */
  add(p: Px, at: number): boolean {
    if (between(this.restAt, p) > REST_PX) {
      this.restAt = p
      this.restFrom = at
    }
    if (between(this.tip, p) < 1.5) return false
    this.points.push(p)
    this.times.push(at)
    return true
  }

  /** How long the tip has been still (ms). */
  rested(now: number): number { return now - this.restFrom }

  get reading(): Reading { return readStroke(this.points, this.pointer) }
}
