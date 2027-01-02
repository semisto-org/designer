// Where a card goes beside a drawing: clear of its line, of the hand and of
// the panels, as near as it can. Pure, tested in test/frontend/relief.

import type { Px } from './recognise.ts'

export type Frame = { left: number; top: number; right: number; bottom: number }

/** A card leaves this much air around it (px). */
const AIR = 14
/** What it covers of the drawing weighs this many pixels of distance, point by point. */
const COVERED = 60
/** It changes place only for one better by this much (px): it would hop otherwise. */
const STAYS = 70
/** Covering more points than this, it looks for a place all over the picture, in so many steps each way. */
const CROWDED = 6
const SEARCH = 12

/**
 * The corner (left, top) of a card of `w` × `h`. `clear`: what it must not
 * cover, in points close to one another. `was`: where it stands now.
 */
export function clearOf({ w, h }: { w: number; h: number }, frame: Frame, near: Px, clear: readonly Px[], was: Px | null = null): Px {
  const seen = clear.filter((p) => p.x > frame.left - 40 && p.x < frame.right + 40 && p.y > frame.top - 40 && p.y < frame.bottom + 40)
  const box = { left: near.x, right: near.x, top: near.y, bottom: near.y }
  for (const p of seen) {
    box.left = Math.min(box.left, p.x); box.right = Math.max(box.right, p.x)
    box.top = Math.min(box.top, p.y); box.bottom = Math.max(box.bottom, p.y)
  }
  const [maxX, maxY] = [Math.max(frame.left, frame.right - w), Math.max(frame.top, frame.bottom - h)]
  const inside = (x: number, y: number): Px => ({ x: Math.min(maxX, Math.max(frame.left, x)), y: Math.min(maxY, Math.max(frame.top, y)) })
  const [cx, cy] = [near.x - w / 2, near.y - h / 2]
  const places = [
    inside(near.x + 26, cy), inside(near.x - 26 - w, cy), inside(cx, near.y - 26 - h), inside(cx, near.y + 26),
    inside(box.right + AIR + 4, cy), inside(box.left - AIR - 4 - w, cy), inside(cx, box.top - AIR - 4 - h), inside(cx, box.bottom + AIR + 4),
    inside(box.right + AIR + 4, box.top), inside(box.left - AIR - 4 - w, box.top), inside(box.right + AIR + 4, box.bottom - h), inside(box.left - AIR - 4 - w, box.bottom - h),
    inside(frame.left, frame.top), inside(frame.right, frame.top), inside(frame.left, frame.bottom), inside(frame.right, frame.bottom),
  ]
  const cost = ({ x, y }: Px) => {
    let covered = 0
    for (const p of seen) if (p.x > x - AIR && p.x < x + w + AIR && p.y > y - AIR && p.y < y + h + AIR) covered++
    const away = Math.hypot(Math.max(x - near.x, 0, near.x - x - w), Math.max(y - near.y, 0, near.y - y - h))
    return covered * COVERED + away
  }
  let best = places[0]
  let least = Infinity
  const weigh = (place: Px) => {
    const c = cost(place)
    if (c < least - 0.5) { least = c; best = place }
  }
  places.forEach(weigh)
  // Beside it nothing is free: then anywhere in the picture.
  if (least > CROWDED * COVERED) {
    for (let i = 0; i <= SEARCH; i++) for (let k = 0; k <= SEARCH; k++) weigh({ x: frame.left + ((maxX - frame.left) * i) / SEARCH, y: frame.top + ((maxY - frame.top) * k) / SEARCH })
  }
  if (!was) return best
  const kept = inside(was.x, was.y)
  return cost(kept) <= least + STAYS ? kept : best
}

/** Points every few pixels along a line on the screen. */
export function dotted(line: readonly Px[], step = 14, closed = false): Px[] {
  const out: Px[] = []
  const n = line.length
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b] = [line[i], line[(i + 1) % n]]
    const pieces = Math.min(200, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step)))
    for (let k = 0; k < pieces; k++) out.push({ x: a.x + ((b.x - a.x) * k) / pieces, y: a.y + ((b.y - a.y) * k) / pieces })
  }
  if (n && !closed) out.push(line[n - 1])
  return out
}
