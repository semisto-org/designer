// What the notebook draws on the land: a work in ink, a tape pulled from a
// fixed point to a stake, the two arcs where the tapes cross. Drawn on the
// sheet laid over the view (stroke/paper.ts), with its colours.

import { PENCIL, WATER, LEAF, EARTH, SHADE, PAPER } from '../stroke/colours.ts'
import type { Paper } from '../stroke/paper.ts'
import type { Sight, Spot3 } from '../stroke/sight.ts'

/** The yellow of a builder's tape, readable on grass as on bare earth. */
const TAPE = '#ffd43b'
export const TAPE_INK = { a: PENCIL, b: '#7a4800' } as const

export const workInk = (layer: string): string => (layer === 'water' ? WATER : layer === 'plants' ? LEAF : layer === 'access' ? EARTH : SHADE)

export type Shown = { points: Spot3[]; closed: boolean; layer: string }

/** A work: in full ink, or in pencil while it waits. From point to point (`square`): a softened corner would not be where the stakes stand. */
export function drawWork(paper: Paper, { points, closed, layer }: Shown, how: 'ink' | 'pencil') {
  const colour = workInk(layer)
  if (points.length === 1) return paper.ring(circle(points[0], 1.1), how === 'ink' ? { color: colour, width: 3, edge: 3 } : { color: PENCIL, width: 1.6, alpha: 0.8, dash: [5, 5], edge: 2 })
  if (closed && how === 'ink') paper.area([points], { color: colour, alpha: 0.22, square: true })
  paper.line(points, { ...(how === 'ink' ? { color: colour, width: 4.5, edge: 4 } : { color: PENCIL, width: 1.8, alpha: 0.85, dash: [7, 6], edge: 2.5 }), square: true }, closed)
}

export function circle({ x, y, z }: Spot3, radius: number): Spot3[] {
  return Array.from({ length: 20 }, (_, i) => ({ x: x + Math.cos((i / 20) * 2 * Math.PI) * radius, y: y + Math.sin((i / 20) * 2 * Math.PI) * radius, z }))
}

/** A tape pulled straight from a fixed point to a stake, a tick at each metre, a longer one every five. */
export function drawTape(paper: Paper, sight: Sight, from: Spot3, to: Spot3, metres: number, text: string, which: 'a' | 'b', /** Where the page beside the land ends (px). */ left = 0) {
  const ends = [{ ...from, z: from.z + 0.25 }, { ...to, z: to.z + 0.25 }]
  paper.line(ends, { color: TAPE, width: 4, edge: 2.5, edgeColor: TAPE_INK[which], square: true })
  const [p, q] = [sight.at(ends[0]), sight.at(ends[1])]
  if (p && q) {
    const long = Math.hypot(q.x - p.x, q.y - p.y) || 1
    const [ux, uy] = [-(q.y - p.y) / long, (q.x - p.x) / long]
    const every = long / metres > 7 ? 1 : 5
    for (let m = every; m < metres; m += every) {
      const px = sight.at(between(ends[0], ends[1], m / metres))
      if (!px) continue
      const half = m % 5 === 0 ? 5 : 2.4
      paper.trail([{ x: px.x - ux * half, y: px.y - uy * half }, { x: px.x + ux * half, y: px.y + uy * half }], { color: TAPE_INK[which], width: m % 5 === 0 ? 1.8 : 1 })
    }
  }
  // Its length where the tape shows, however near one looks at the stake.
  const shows = [0.5, 0.6, 0.4, 0.7, 0.3, 0.8, 0.88, 0.94].map((t) => between(ends[0], ends[1], t)).find((spot) => { const px = sight.at(spot); return px && px.x > left + 60 && px.x < sight.width - 60 && px.y > 40 && px.y < sight.height - 40 })
  if (shows) paper.aside(text, shows, ends[1], TAPE_INK[which])
}

/** The end of a tape swung a little to each side of a stake: the other one crosses it there. */
export function drawArc(paper: Paper, from: Spot3, stake: Spot3, which: 'a' | 'b') {
  const radius = Math.hypot(stake.x - from.x, stake.y - from.y)
  if (radius < 0.5) return
  const middle = Math.atan2(stake.y - from.y, stake.x - from.x)
  const reach = Math.min(0.5, 2.2 / radius)
  const arc = Array.from({ length: 13 }, (_, i) => {
    const angle = middle + ((i - 6) / 6) * reach
    return { x: from.x + Math.cos(angle) * radius, y: from.y + Math.sin(angle) * radius, z: stake.z }
  })
  paper.line(arc, { color: TAPE_INK[which], width: 1.8, dash: [4, 4], edge: 2 })
}

/** The line one stakes, once and for all in ink; as it was drawn, in pencil, once something moved. */
export function drawLine(paper: Paper, points: readonly Spot3[], closed: boolean, how: 'ink' | 'was' | 'new', layer: string) {
  if (points.length < 2) return
  if (how === 'was') return paper.line(points, { color: PENCIL, width: 2, dash: [7, 6], edge: 2.5, alpha: 0.9, square: true }, closed)
  paper.line(points, { color: workInk(layer), width: how === 'new' ? 5 : 3.5, edge: 4, square: true }, closed)
}

/** From where a stake was to where it really stands. */
export function drawMove(paper: Paper, sight: Sight, from: Spot3, to: Spot3) {
  const [p, q] = [sight.at(from), sight.at(to)]
  if (!p || !q) return
  const long = Math.hypot(q.x - p.x, q.y - p.y)
  if (long < 8) return
  const [ux, uy] = [(q.x - p.x) / long, (q.y - p.y) / long]
  paper.trail([p, q], { color: '#b93a0a', width: 2.6, edge: 3, edgeColor: PAPER })
  paper.trail([{ x: q.x - ux * 9 - uy * 6, y: q.y - uy * 9 + ux * 6 }, q, { x: q.x - ux * 9 + uy * 6, y: q.y - uy * 9 - ux * 6 }], { color: '#b93a0a', width: 2.6 })
}

const between = (a: Spot3, b: Spot3, t: number): Spot3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t })
