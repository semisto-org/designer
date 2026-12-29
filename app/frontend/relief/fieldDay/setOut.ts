// What two tapes say of a stake, and what a stake that moved does to the
// line it stands on. Pure, tested in test/frontend/relief.

import { distance, offset, travel, type LngLat } from './geodesy.ts'
import type { FixedPoint, Staking, Tape } from './types.ts'

export type Tapes = { at: LngLat } | { /** Metres missing for the two tapes to meet. */ short: number } | { /** One tape ends inside the reach of the other by so much. */ over: number }

/**
 * Where a stake stands, from the length of tape to two fixed points. Two
 * places answer, one on each side of the line that joins them: the one
 * nearer to where the stake was meant to be is taken.
 */
export function setOut(a: LngLat, b: LngLat, fromA: number, fromB: number, near: LngLat): Tapes {
  const [bx, by] = offset(a, b)
  const between = Math.hypot(bx, by)
  if (fromA + fromB < between) return { short: between - fromA - fromB }
  if (Math.abs(fromA - fromB) > between) return { over: Math.abs(fromA - fromB) - between }
  const along = (fromA * fromA - fromB * fromB + between * between) / (2 * between)
  const aside = Math.sqrt(Math.max(0, fromA * fromA - along * along))
  const [ux, uy] = [bx / between, by / between]
  const both = [1, -1].map((side) => travel(a, ux * along - uy * aside * side, uy * along + ux * aside * side))
  return { at: distance(both[0], near) <= distance(both[1], near) ? both[0] : both[1] }
}

/** Where a tape is hooked; `radius`: on the bark of a trunk so thick, not at its middle. */
export type Hook = { at: LngLat; radius?: number }
export type Height = (at: LngLat) => number | null

/** Under this, a tape pulled down the slope reads the same as one held level (FieldDay::Staking::TAUT_M). */
export const TAUT_M = 0.03
/** The longest tape people own (FieldDay::FixedPoints::LONGEST_TAPE_M). */
export const LONGEST_TAPE_M = 50

/** Where the two tapes of a stake are hooked: at A and B, or at stakes already driven in, where they stand now (`to`). */
export function hooksOf({ stakes, fixed }: Pick<Staking, 'stakes' | 'fixed'>, i: number, to: ReadonlyArray<LngLat | null> = []): { a?: Hook; b?: Hook } {
  const hook = (tape: Tape | undefined, point: FixedPoint | undefined): Hook | undefined => {
    if (tape?.from == null) return tape && point && { at: [point.lng, point.lat], radius: point.radius }
    const k = stakes.findIndex(({ n }) => n === tape.from)
    return k < 0 ? undefined : { at: to[k] ?? [stakes[k].lng, stakes[k].lat] }
  }
  return { a: hook(stakes[i].a, fixed.a), b: hook(stakes[i].b, fixed.b) }
}

/** What a tape reads from there to a spot: held level, and pulled tight down the slope. */
export function tapeTo(hook: Hook, spot: LngLat, height: Height): { m: number; taut: number } {
  const m = Math.max(0, distance(hook.at, spot) - (hook.radius ?? 0))
  const [from, to] = [height(hook.at), height(spot)]
  return { m, taut: from == null || to == null ? m : Math.hypot(m, to - from) }
}

/**
 * The same as setOut, from two figures read on a tape. Pulled tight down the
 * slope (`taut`), how much lower the stake stands is only known once one
 * knows where it stands: found step by step, to the millimetre.
 */
export function readTapes(a: Hook, b: Hook, fromA: number, fromB: number, near: LngLat, { taut, height }: { taut: boolean; height: Height }): Tapes {
  let spot = near
  let found: Tapes = { at: near }
  for (let i = 0; i < 20; i++) {
    const flat = (hook: Hook, read: number) => {
      const [from, to] = taut ? [height(hook.at), height(spot)] : [null, null]
      const climb = from == null || to == null ? 0 : to - from
      return Math.sqrt(Math.max(0, read * read - climb * climb)) + (hook.radius ?? 0)
    }
    found = setOut(a.at, b.at, flat(a, fromA), flat(b, fromB), near)
    if (!('at' in found) || !taut || distance(found.at, spot) < 0.001) return found
    spot = found.at
  }
  return found
}

/** A stake sighted along two others: so much tape from the nearer one, straight on. */
export function readSight(far: LngLat, near: LngLat, read: number, { taut, height }: { taut: boolean; height: Height }): LngLat {
  const [dx, dy] = offset(far, near)
  const long = Math.hypot(dx, dy) || 1
  const from = height(near)
  let flat = read
  for (let i = 0; taut && from != null && i < 20; i++) {
    const to = height(travel(near, (dx / long) * flat, (dy / long) * flat))
    if (to == null) break
    const next = Math.sqrt(Math.max(0, read * read - (to - from) ** 2))
    if (Math.abs(next - flat) < 0.001) break
    flat = next
  }
  return travel(near, (dx / long) * flat, (dy / long) * flat)
}

/**
 * How far to move a stake down the slope so that it stands on the level
 * wanted: `high` metres above it now, the ground falling by `slope` (metres
 * per metre) toward [dx, dy]. Null where the ground is too flat to say, or
 * the way longer than `most`.
 */
export function downTo(high: number, fall: [number, number], most = 6): [number, number] | null {
  const slope = Math.hypot(...fall)
  if (slope < 0.01) return null
  const way = high / slope
  if (Math.abs(way) > most) return null
  return [(fall[0] / slope) * way, (fall[1] / slope) * way]
}

const round = ([lng, lat]: LngLat): LngLat => [Number(lng.toFixed(8)), Number(lat.toFixed(8))]

/** A line in metres along itself; a closed one ends on its first point. */
export function chainage(path: readonly LngLat[]): number[] {
  const out = [0]
  for (let i = 1; i < path.length; i++) out.push(out[i - 1] + distance(path[i - 1], path[i]))
  return out
}

/** [metres from the line, metres along it] of a position beside it. */
export function foot(path: readonly LngLat[], chain: readonly number[], at: LngLat): [number, number] {
  let best: [number, number] = [Infinity, 0]
  for (let i = 1; i < path.length; i++) {
    const [dx, dy] = offset(path[i - 1], path[i])
    const [px, py] = offset(path[i - 1], at)
    const square = dx * dx + dy * dy
    const t = square ? Math.min(1, Math.max(0, (px * dx + py * dy) / square)) : 0
    const gap = Math.hypot(px - dx * t, py - dy * t)
    if (gap < best[0]) best = [gap, chain[i - 1] + Math.sqrt(square) * t]
  }
  return best
}

function pointAt(path: readonly LngLat[], chain: readonly number[], metres: number): LngLat {
  let i = 1
  while (i < chain.length - 1 && chain[i] < metres) i++
  const share = chain[i] > chain[i - 1] ? Math.min(1, Math.max(0, (metres - chain[i - 1]) / (chain[i] - chain[i - 1]))) : 0
  return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * share, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * share]
}

/** Every so many metres, a bend is drawn by a point of its own; those that change nothing (m) are left out. */
const STEP_M = 0.5
const SLACK_M = 0.03

/**
 * The line, drawn again through its stakes where they really stand. `to[i]`
 * is the new place of `stakes[i]`, or null when it did not move. Between two
 * stakes the line goes over softly from one's displacement to the other's,
 * as a rope would; `square` keeps the sides straight (a shelter, a bed).
 * Beyond the stakes that moved and their neighbours, not a point changes.
 */
export function through(path: readonly LngLat[], stakes: readonly LngLat[], to: ReadonlyArray<LngLat | null>, { closed = false, square = false } = {}): LngLat[] {
  const chain = chainage(path)
  const whole = chain[chain.length - 1]
  const marks = stakes
    .map((at, i) => ({ at: foot(path, chain, at)[1], by: to[i] ? offset(at, to[i]!) : ([0, 0] as [number, number]), end: to[i] ?? at, moved: !!to[i] }))
    .sort((p, q) => p.at - q.at)
  if (!marks.some((m) => m.moved)) return path.map((p) => [...p])

  const out: LngLat[] = []
  const add = (p: LngLat) => {
    const last = out[out.length - 1]
    if (!last || distance(last, p) > 0.005) out.push(round(p))
  }
  // From each stake to the next one: on a closed line, the last goes on to the first.
  const spans = marks.slice(0, closed ? undefined : -1).map((from, i) => ({ from, to: marks[(i + 1) % marks.length] }))
  if (!closed) for (let k = 0; k < path.length && chain[k] < marks[0].at - 0.005; k++) add(shift(path[k], marks[0].by))
  for (const span of spans) {
    const long = (span.to.at - span.from.at + whole) % whole || whole
    const inside = chain.map((at, k) => ({ along: closed ? (at - span.from.at + whole) % whole : at - span.from.at, k })).filter(({ along, k }) => along > 0.005 && along < long - 0.005 && !(closed && k === chain.length - 1))
      .sort((p, q) => p.along - q.along)
    add(span.from.end)
    if (!span.from.moved && !span.to.moved) inside.forEach(({ k }) => add(path[k]))
    else {
      const bend = (along: number, at: LngLat) => {
        const t = along / long
        const share = square ? t : t * t * (3 - 2 * t)
        return shift(at, [span.from.by[0] + (span.to.by[0] - span.from.by[0]) * share, span.from.by[1] + (span.to.by[1] - span.from.by[1]) * share])
      }
      const steps = square ? 0 : Math.floor(long / STEP_M)
      const more = Array.from({ length: Math.max(0, steps - 1) }, (_, i) => ((i + 1) * long) / steps)
      const spots = [...inside.map(({ along, k }) => ({ along, at: path[k] })), ...more.map((along) => ({ along, at: pointAt(path, chain, (span.from.at + along) % (closed ? whole : Infinity)) }))]
        .sort((p, q) => p.along - q.along).map(({ along, at }) => bend(along, at))
      simplified([span.from.end, ...spots, span.to.end]).slice(1, -1).forEach(add)
    }
  }
  if (closed) out.push([...out[0]])
  else {
    const last = marks[marks.length - 1]
    add(last.end)
    for (let k = 0; k < path.length; k++) if (chain[k] > last.at + 0.005) add(shift(path[k], last.by))
  }
  return out
}

const shift = (at: LngLat, [dx, dy]: [number, number]): LngLat => (dx || dy ? travel(at, dx, dy) : at)

/** Douglas-Peucker, in metres: the bends stay, the points along a straight go. */
function simplified(points: LngLat[]): LngLat[] {
  if (points.length < 3) return points
  const [first, last] = [points[0], points[points.length - 1]]
  const [dx, dy] = offset(first, last)
  const square = dx * dx + dy * dy
  let [far, most] = [0, 0]
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = offset(first, points[i])
    const t = square ? Math.min(1, Math.max(0, (px * dx + py * dy) / square)) : 0
    const gap = Math.hypot(px - dx * t, py - dy * t)
    if (gap > most) [far, most] = [i, gap]
  }
  if (most <= SLACK_M) return [first, last]
  return [...simplified(points.slice(0, far + 1)).slice(0, -1), ...simplified(points.slice(far))]
}
