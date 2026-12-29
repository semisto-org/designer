// What a line of water is meant to do: hold the water across the slope (a
// swale, laid on the contour) or lead it down (a ditch, left where it was
// drawn). Read as the hand goes. Pure, in grid metres, tested in
// test/frontend/relief.

import type { Spot } from './drain.ts'

/** The line goes down this share of what the steepest way would: more, it is a ditch; less again, a swale. 0.7 is a line at 45° to the slope. */
const DITCH_FROM = 0.7
const SWALE_UNDER = 0.5
/** Shorter than this (m), or on ground flatter than this, the hand has not said yet. */
const TELLS_M = 4
const SLOPE_LEAST = 0.015
/** The slope is read this far on each side (m), one point of the way every so far. */
const REACH_M = 3
const EVERY_M = 1

export class Fall {
  private readonly heightAt: (p: Spot) => number | null
  private readonly from: number | null
  private last: Spot
  private walked = 0
  private since = EVERY_M
  /** Metres the steepest way would have gone down over the same length. */
  private most = 0
  /** Lower than the first point (m); above it, negative. */
  drop = 0
  down = false

  constructor(start: Spot, heightAt: (p: Spot) => number | null) {
    this.heightAt = heightAt
    this.from = heightAt(start)
    this.last = start
  }

  add(p: Spot) {
    const side = Math.hypot(p.x - this.last.x, p.y - this.last.y)
    this.last = p
    this.walked += side
    this.since += side
    const here = this.heightAt(p)
    if (here == null || this.from == null) return
    if (this.since >= EVERY_M) {
      this.since = 0
      this.slope = this.steepest(p) ?? this.slope
    }
    this.most += this.slope * side
    this.drop = this.from - here
    if (this.walked < TELLS_M || this.most < SLOPE_LEAST * this.walked) { this.down = false; return }
    const share = Math.abs(this.drop) / this.most
    this.down = share >= (this.down ? SWALE_UNDER : DITCH_FROM)
  }
  private slope = 0

  private steepest(p: Spot): number | null {
    const [e, w, s, n] = [[REACH_M, 0], [-REACH_M, 0], [0, REACH_M], [0, -REACH_M]].map(([x, y]) => this.heightAt({ x: p.x + x, y: p.y + y }))
    return e == null || w == null || s == null || n == null ? null : Math.hypot(e - w, s - n) / (2 * REACH_M)
  }
}
