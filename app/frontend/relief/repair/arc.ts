// Where the buttons of the ring stand: on an arc outside it, never on a handle
// of what they serve, nor on a card that waits for an answer. Above when there
// is room, else on another side, else further out. Pure, tested in
// test/frontend/relief.

import type { Frame } from '../stroke/clear.ts'
import type { Px } from '../stroke/recognise.ts'

/** A button and its name, around the middle of the round (px). */
export const BUTTON = { side: 38, up: 24, down: 48 } as const
/** The buttons of the ring stand this far outside it (px). */
const OUT = 50
/** From one button to the next (px). */
const APART = 74
/** A handle this close to a button (px) would be taken for it. */
const AIR = 20
/** Further out than the ring asks, in steps (px). */
const FURTHER = [0, 36, 72, 110, 150, 200]
const DEG = Math.PI / 180

/** `side`: the arc chosen, to be kept while it serves. */
export type Seats = { spots: Px[]; side: string }

/**
 * The middle of each of `count` buttons around a ring. `keep`: the handles they
 * must leave free. `was`: the side they stand on now, kept as long as it is
 * nearly as good: buttons do not jump about under the hand.
 */
export function seatsOf({ at, radius }: { at: Px; radius: number }, count: number, room: Frame, keep: readonly Px[], was: string | null = null): Seats {
  let best: Seats & { cost: number } | null = null
  let kept: Seats & { cost: number } | null = null
  const weigh = (side: string, places: Px[], extra: number) => {
    const spots = slid(places, room)
    const moved = Math.hypot(spots[0].x - places[0].x, spots[0].y - places[0].y)
    let cost = extra + moved * 0.6
    for (const spot of spots) {
      const near = Math.hypot(spot.x - at.x, spot.y + 12 - at.y)
      if (near < radius + BUTTON.up) cost += 120
      for (const p of keep) {
        const out = Math.max(Math.abs(p.x - spot.x) - BUTTON.side, spot.y - BUTTON.up - p.y, p.y - spot.y - BUTTON.down)
        if (out < 0) cost += 3000
        else if (out < AIR) cost += 900
      }
    }
    const one = { spots, side, cost }
    if (!best || cost < best.cost - 0.5) best = one
    if (side === was) kept = one
  }
  const middle = (count - 1) / 2
  // Above, below, then the sides and the corners.
  for (const [turn, less] of [[0, 0], [180, 24], [90, 40], [-90, 40], [45, 50], [-45, 50], [135, 60], [-135, 60]] as const) {
    for (const further of FURTHER) {
      const out = radius + OUT + further
      const step = Math.min(0.8, APART / out)
      const places = Array.from({ length: count }, (_, i): Px => {
        // Read from left to right, from top to bottom.
        const angle = turn * DEG + (Math.abs(turn) > 90 || turn === -90 || turn === -45 ? -1 : 1) * (i - middle) * step
        return { x: at.x + Math.sin(angle) * out, y: at.y - Math.cos(angle) * out }
      })
      weigh(`${turn} ${further}`, places, less + further)
    }
  }
  // Nothing around it: in a row along an edge of the picture.
  const row = (side: string, at0: (k: number) => Px) => weigh(side, Array.from({ length: count }, (_, i) => at0(i - middle)), 320)
  row('top', (k) => ({ x: at.x + k * (BUTTON.side * 2 + 4), y: room.top }))
  row('bottom', (k) => ({ x: at.x + k * (BUTTON.side * 2 + 4), y: room.bottom }))
  row('left', (k) => ({ x: room.left, y: at.y + k * (BUTTON.up + BUTTON.down + 4) }))
  row('right', (k) => ({ x: room.right, y: at.y + k * (BUTTON.up + BUTTON.down + 4) }))
  const chosen = kept && best && (kept as Seats & { cost: number }).cost <= (best as Seats & { cost: number }).cost + 60 ? kept : best!
  return { spots: chosen.spots, side: chosen.side }
}

/** All together back into the room. */
function slid(spots: Px[], room: Frame): Px[] {
  const [xs, ys] = [spots.map((p) => p.x), spots.map((p) => p.y)]
  const by = (low: number, high: number, from: number, to: number) => (low < from ? from - low : high > to ? to - high : 0)
  const dx = by(Math.min(...xs) - BUTTON.side, Math.max(...xs) + BUTTON.side, room.left, room.right)
  const dy = by(Math.min(...ys) - BUTTON.up, Math.max(...ys) + BUTTON.down, room.top, room.bottom)
  return spots.map((p) => ({ x: p.x + dx, y: p.y + dy }))
}

/** What a card keeps clear of: each button and its name, in points. */
export function dottedSeats(spots: readonly Px[]): Px[] {
  return spots.flatMap(({ x, y }) => [-BUTTON.side, 0, BUTTON.side].flatMap((dx) => [-BUTTON.up, 12, BUTTON.down].map((dy) => ({ x: x + dx, y: y + dy }))))
}
