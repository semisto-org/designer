// From the ground to the screen: where a spot shows in the picture (px), and
// paths cut where they pass behind the eye. Pure, tested in
// test/frontend/relief.

import type { Px } from './recognise.ts'

/** Grid metres and real altitude. */
export type Spot3 = { x: number; y: number; z: number }
type Clip = [number, number, number]

/** Nearer than this to the eye (m), nothing is drawn. */
const NEAR = 0.2

export class Sight {
  readonly width: number
  readonly height: number
  private readonly m: ArrayLike<number>
  private readonly rise: number

  constructor(eye: { matrix: ArrayLike<number>; width: number; height: number; rise: number }) {
    this.m = eye.matrix
    this.rise = eye.rise || 1
    this.width = eye.width
    this.height = eye.height
  }

  /** x, y and w of clip space: w is the distance in front of the eye. */
  private clip(p: Spot3): Clip {
    const m = this.m
    return [
      m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12],
      m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13],
      m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15],
    ]
  }

  private px([x, y, w]: Clip): Px {
    return { x: ((x / w + 1) / 2) * this.width, y: ((1 - y / w) / 2) * this.height }
  }

  /** Where a spot shows, or null behind the eye. */
  at(p: Spot3): Px | null {
    const c = this.clip(p)
    return c[2] > NEAR ? this.px(c) : null
  }

  /** Where the top of something `height` metres tall shows: the relief is stretched, what stands on it is not. */
  above(p: Spot3, height: number): Px | null {
    return this.at({ ...p, z: p.z + height / this.rise })
  }

  /** How many pixels a metre takes at a spot (0 behind the eye). */
  metre(p: Spot3): number {
    const c = this.clip(p)
    if (c[2] <= NEAR) return 0
    const m = this.m
    // The picture's vertical against the distance: a metre held up in front of the eye.
    return (Math.hypot(m[1], m[5], m[9] / this.rise) / c[2]) * (this.height / 2)
  }

  /** A path on the screen, in pieces where it passes behind the eye. */
  path(points: readonly Spot3[], closed = false): Px[][] {
    if (!points.length) return []
    const clips = points.map((p) => this.clip(p))
    if (clips.every((c) => c[2] > NEAR)) {
      const line = clips.map((c) => this.px(c))
      return [closed ? [...line, line[0]] : line]
    }
    const pieces: Px[][] = []
    let piece: Px[] = []
    const all = closed ? [...clips, clips[0]] : clips
    for (let i = 0; i < all.length; i++) {
      const c = all[i]
      const before = all[i - 1]
      if (before && (before[2] > NEAR) !== (c[2] > NEAR)) piece.push(this.px(cut(before, c)))
      if (c[2] > NEAR) piece.push(this.px(c))
      else if (piece.length) { pieces.push(piece); piece = [] }
    }
    if (piece.length) pieces.push(piece)
    return pieces
  }

  /** An outline on the screen, cut in front of the eye: still one closed shape. */
  area(points: readonly Spot3[]): Px[] {
    const clips = points.map((p) => this.clip(p))
    const out: Px[] = []
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i]
      const before = clips[(i || clips.length) - 1]
      if ((before[2] > NEAR) !== (c[2] > NEAR)) out.push(this.px(cut(before, c)))
      if (c[2] > NEAR) out.push(this.px(c))
    }
    return out
  }
}

function cut(a: Clip, b: Clip): Clip {
  const t = (NEAR * 1.001 - a[2]) / (b[2] - a[2])
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR * 1.001]
}
