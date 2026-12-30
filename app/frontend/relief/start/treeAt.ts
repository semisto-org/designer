// How tall a tree of the land stands, read where the hand points: the surface
// model (the top of the crowns) minus the bare ground. The hand rarely
// touches the middle of a crown: from the point touched we climb to its top,
// then go round it. The height is counted as Relief::TreeHeights counts it on
// the server, so that the sheet and the 3D say the same. Pure, tested in
// test/frontend/relief.

import type { GridMeta } from '../grid.ts'
import type { Spot } from '../stroke/drain.ts'

/** Wider cells blur a tree into its neighbours (TreeHeights::MAX_CELL_M). */
export const MAX_CELL_M = 2
const LEAST_M = 1.5
const CROWN_SHARE = 0.6
/** What the server writes when nobody said (config/map_elements.yml). */
export const DEFAULT_CROWN_M = 6
/** The hand that points at a crown may be this far from its top (m). */
const CLIMB_M = 6
const CROWN_MOST_M = 12

export type Standing = { at: Spot; heightM: number; crownM: number }

export type Canopy = { meta: GridMeta; ground: ArrayLike<number>; surface: ArrayLike<number> }

const half = (value: number) => Math.round(value * 2) / 2

export function readsTrees(land: { meta: GridMeta; surface: ArrayLike<number> | null }): land is Canopy {
  return land.surface != null && land.meta.cellSizeM <= MAX_CELL_M
}

/** The tree one points at, or null when nothing taller than a bush stands there. */
export function treeAt({ meta, ground, surface }: Canopy, spot: Spot): Standing | null {
  const { cols, rows, cellSizeM: cell } = meta
  const rise = (c: number, r: number) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : surface[r * cols + c] - ground[r * cols + c])
  let [c, r] = [Math.round(spot.x / cell), Math.round(spot.y / cell)]
  const [c0, r0] = [c, r]
  // Up the crown, from neighbour to neighbour.
  for (;;) {
    let best = { c, r, h: rise(c, r) }
    const step = Math.max(1, Math.round(1 / cell))
    for (let dr = -step; dr <= step; dr++) {
      for (let dc = -step; dc <= step; dc++) {
        const h = rise(c + dc, r + dr)
        if (h > best.h + 0.05 && Math.hypot(c + dc - c0, r + dr - r0) * cell <= CLIMB_M) best = { c: c + dc, r: r + dr, h }
      }
    }
    if (best.c === c && best.r === r) break
    ;[c, r] = [best.c, best.r]
  }
  const top = rise(c, r)
  if (top < LEAST_M) return null

  // The crown: what goes down from the top without going up again.
  const reach = Math.ceil(CROWN_MOST_M / cell)
  const seen = new Set([r * cols + c])
  const queue: Array<[number, number]> = [[c, r]]
  const floor = Math.max(LEAST_M, top * 0.35)
  let [sumC, sumR] = [0, 0]
  for (let k = 0; k < queue.length; k++) {
    const [qc, qr] = queue[k]
    sumC += qc
    sumR += qr
    const here = rise(qc, qr)
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [nc, nr] = [qc + dc, qr + dr]
      const key = nr * cols + nc
      if (seen.has(key) || Math.hypot(nc - c, nr - r) > reach) continue
      const h = rise(nc, nr)
      if (h < floor || h > here + 0.6) continue
      seen.add(key)
      queue.push([nc, nr])
    }
  }
  const crownM = half(Math.max(1, 2 * Math.sqrt((queue.length * cell * cell) / Math.PI)))
  const at = { x: (sumC / queue.length) * cell, y: (sumR / queue.length) * cell }
  return { at, crownM, heightM: heightAt({ meta, ground, surface }, at, crownM) ?? half(top) }
}

/** As Relief::TreeHeights#at: the second highest top near the middle of the crown, to half a metre. */
export function heightAt({ meta, ground, surface }: Canopy, at: Spot, crownM?: number): number | null {
  const { cols, rows, cellSizeM: cell } = meta
  const [c, r] = [Math.round(at.x / cell), Math.round(at.y / cell)]
  if (c < 0 || r < 0 || c >= cols || r >= rows) return null
  const radius = Math.ceil(Math.min(8, Math.max(1.5, ((crownM || DEFAULT_CROWN_M) / 2) * CROWN_SHARE)) / cell)
  let [first, second] = [-Infinity, -Infinity]
  for (let rr = Math.max(0, r - radius); rr <= Math.min(rows - 1, r + radius); rr++) {
    for (let cc = Math.max(0, c - radius); cc <= Math.min(cols - 1, c + radius); cc++) {
      if ((rr - r) ** 2 + (cc - c) ** 2 > radius ** 2) continue
      const h = surface[rr * cols + cc] - ground[rr * cols + cc]
      if (h > first) [first, second] = [h, first]
      else if (h > second) second = h
    }
  }
  return second >= LEAST_M ? half(second) : null
}

/** How tall a hedge is along its line: the middle of the tops seen every couple of metres; null when most of it shows none. */
export function hedgeHeight(land: Canopy, line: readonly Spot[]): number | null {
  const tops: number[] = []
  let count = 0
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const parts = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 2))
    for (let k = 0; k < parts; k++) {
      count++
      const top = heightAt(land, { x: a.x + ((b.x - a.x) * k) / parts, y: a.y + ((b.y - a.y) * k) / parts }, 2)
      if (top != null) tops.push(top)
    }
  }
  if (!count || tops.length < count / 2) return null
  return tops.sort((a, b) => a - b)[tops.length >> 1]
}
