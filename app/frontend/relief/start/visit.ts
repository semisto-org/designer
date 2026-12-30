// The one thing to go and see this week: where the relief of this very land
// says something that only boots can check. A hollow that may hold water,
// where the rain of the neighbours comes through, a steep bank, the bottom
// where the cold lies. Pure, tested in test/frontend/relief.

import type { GridMeta } from '../grid.ts'
import { compassPoint, type Compass } from '../station.ts'
import type { DrainField, Spot } from '../stroke/drain.ts'
import { contains, type Shape } from './outline.ts'

export type Sight = {
  /** hollow: water may stay; runoff: it passes; bank: it is steep; frost: cold air lies; low: the lowest corner, when the land hides the rest. */
  is: 'hollow' | 'runoff' | 'bank' | 'frost' | 'low'
  at: Spot
  /** Depth of the hollow (m). */
  depthM?: number
  /** Ground the hollow or the bank covers (m²). */
  areaM2?: number
  /** Ground whose rain comes through (m²), read as the sheet of a pond reads it; left out where the relief is too coarse to say. */
  drainedM2?: number
  /** That ground goes on past the relief: it is at least this much. */
  beyond?: boolean
  slopePct?: number
}

export type Reading = {
  meta: GridMeta
  ground: ArrayLike<number>
  /** Where the water goes, one definition with the server's Relief::Catchment. */
  drain: DrainField
  depression: ArrayLike<number>
  slope: ArrayLike<number>
  frost: ArrayLike<number>
  /** Heights known every few dozen metres only (Europe's relief): where water gathers shows, not how much, nor a hollow or a bank. */
  coarse?: boolean
}

/** Under these, the relief says nothing one could see with boots on. */
const HOLLOW_M = 0.12
const HOLLOW_M2 = 12
const RUNOFF_M2 = 1500
const BANK = Math.atan(0.3)
const BANK_M2 = 25
const FROST = 0.66

/** Cells of the same patch as `start`, going from neighbour to neighbour. */
function patch(start: number, cols: number, take: (i: number) => boolean): number[] {
  const seen = new Set([start])
  const queue = [start]
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k]
    for (const next of [i - 1, i + 1, i - cols, i + cols]) {
      if (seen.has(next) || Math.abs((next % cols) - (i % cols)) > 1 || !take(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return queue
}

/** The strongest patch where `value` passes `least`, at least `areaM2` wide. */
function strongest(inside: Uint8Array, value: ArrayLike<number>, least: number, areaM2: number, cols: number, cell: number): { i: number; areaM2: number } | null {
  const done = new Uint8Array(inside.length)
  let best: { i: number; areaM2: number; weight: number } | null = null
  for (let i = 0; i < inside.length; i++) {
    if (!inside[i] || done[i] || value[i] < least) continue
    const cells = patch(i, cols, (j) => inside[j] === 1 && value[j] >= least)
    let [top, sum] = [i, 0]
    for (const j of cells) {
      done[j] = 1
      sum += value[j]
      if (value[j] > value[top]) top = j
    }
    const area = cells.length * cell * cell
    if (area >= areaM2 && sum > (best?.weight ?? 0)) best = { i: top, areaM2: area, weight: sum }
  }
  return best
}

/** What to go and see inside `outline`, away from what is built (`avoid`); null when the outline is off the relief. */
export function sightOf({ meta, ground, drain, depression, slope, frost, coarse = false }: Reading, outline: Shape, avoid: Shape = []): Sight | null {
  const { cols, rows, cellSizeM: cell } = meta
  const inside = new Uint8Array(cols * rows)
  let count = 0
  // One row at a time where the outline is, not the whole relief.
  const corners = outline.flat(2)
  const [left, right] = [Math.min(...corners.map((p) => p.x)), Math.max(...corners.map((p) => p.x))]
  const [top, bottom] = [Math.min(...corners.map((p) => p.y)), Math.max(...corners.map((p) => p.y))]
  for (let r = Math.max(1, Math.ceil(top / cell)); r <= Math.min(rows - 2, Math.floor(bottom / cell)); r++) {
    for (let c = Math.max(1, Math.ceil(left / cell)); c <= Math.min(cols - 2, Math.floor(right / cell)); c++) {
      const spot = { x: c * cell, y: r * cell }
      if (!contains(outline, spot) || contains(avoid, spot)) continue
      inside[r * cols + c] = 1
      count++
    }
  }
  if (!count) return null
  const at = (i: number): Spot => ({ x: (i % cols) * cell, y: Math.floor(i / cols) * cell })

  const hollow = coarse ? null : strongest(inside, depression, HOLLOW_M, HOLLOW_M2, cols, cell)
  if (hollow) return { is: 'hollow', at: at(hollow.i), depthM: depression[hollow.i], areaM2: hollow.areaM2 }

  let [low, cold] = [-1, -1]
  for (let i = 0; i < inside.length; i++) {
    if (!inside[i]) continue
    if (low < 0 || ground[i] < ground[low]) low = i
    if (frost[i] >= FROST && (cold < 0 || frost[i] > frost[cold] || (frost[i] === frost[cold] && ground[i] < ground[cold]))) cold = i
  }
  const pass = drain.busiest((spot) => contains(outline, spot) && !contains(avoid, spot))
  const caught = pass && drain.upstream(drain.under([pass], false))
  if (pass && caught && caught.areaM2 >= RUNOFF_M2) return { is: 'runoff', at: pass, ...(coarse ? {} : { drainedM2: caught.areaM2, beyond: caught.beyond }) }

  const bank = coarse ? null : strongest(inside, slope, BANK, BANK_M2, cols, cell)
  if (bank) return { is: 'bank', at: at(bank.i), areaM2: bank.areaM2, slopePct: Math.round(Math.tan(slope[bank.i]) * 100) }
  if (cold >= 0) return { is: 'frost', at: at(cold) }
  return { is: 'low', at: at(low) }
}

/** A drained area as one may say it: the relief does not know it to the square metre. `least`: « at least », never more than was counted. */
export function roughly(m2: number, least = false): number {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, m2))) - 1)
  return (least ? Math.floor : Math.round)(m2 / step) * step
}

/** A step of someone walking across a meadow (m). */
const PACE_M = 0.75

/** How one gets there on foot, from a place one knows. */
export function walkTo(from: Spot, to: Spot): { paces: number; towards: Compass; metres: number } {
  const metres = Math.hypot(to.x - from.x, to.y - from.y)
  const azimuth = Math.atan2(to.x - from.x, from.y - to.y)
  return { metres, paces: Math.max(1, Math.round(metres / PACE_M)), towards: compassPoint(azimuth < 0 ? azimuth + 2 * Math.PI : azimuth) }
}

/** The Saturday to come, as FieldDay.saturday counts it: the visit is then on the page of « Ce samedi ». */
export function saturdayOf(today: Date): string {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ((6 - today.getDay() + 7) % 7))
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}

/** What to look at depends on the season: wet ground in winter, green grass in summer. */
export function seasonOf(month: number): 'wet' | 'dry' {
  return month >= 5 && month <= 9 ? 'dry' : 'wet'
}
