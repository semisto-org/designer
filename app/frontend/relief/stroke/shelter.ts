// A building out of a loop: squared, its shadow on a winter noon, and the
// ground it takes to stand level. Pure, in grid metres (x east, y south),
// tested in test/frontend/relief.

import { grade } from '../grading.ts'
import type { SunPosition } from '../sun.ts'
import type { Spot } from './drain.ts'
import { areaOf } from './planting.ts'

/** A rectangle on the ground: its middle, the direction of its long side (rad), its two sides (m). */
export type Rectangle = { middle: Spot; angle: number; length: number; width: number }

/** Sides are said, and kept, to the decimetre. */
const tenth = (m: number) => Math.max(0.1, Math.round(m * 10) / 10)

/** The convex outline of some points. */
export function hullOf(points: readonly Spot[]): Spot[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (sorted.length < 3) return sorted
  const half = (list: readonly Spot[]) => {
    const out: Spot[] = []
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]]
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break
        out.pop()
      }
      out.push(p)
    }
    return out.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

function boxAt(hull: readonly Spot[], angle: number): Rectangle {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const p of hull) {
    const a = p.x * cos + p.y * sin
    const b = p.y * cos - p.x * sin
    a0 = Math.min(a0, a); a1 = Math.max(a1, a)
    b0 = Math.min(b0, b); b1 = Math.max(b1, b)
  }
  const [a, b] = [(a0 + a1) / 2, (b0 + b1) / 2]
  return { middle: { x: a * cos - b * sin, y: a * sin + b * cos }, angle, length: a1 - a0, width: b1 - b0 }
}

/** A rectangle that lies along the slope wins over one hardly tighter: a round loop has no side of its own. */
const LEANING = 0.93

/**
 * The rectangle a loop stands for: the tightest around it, turned as it was
 * drawn. `contour`: the direction of the level line there, null on flat ground.
 */
export function squared(way: readonly Spot[], contour: number | null): Rectangle | null {
  const hull = hullOf(way)
  if (hull.length < 3 || areaOf(hull) < 0.05) return null
  let best: Rectangle | null = null
  let least = Infinity
  const see = (angle: number, share: number) => {
    const box = boxAt(hull, angle)
    const cost = box.length * box.width * share
    if (cost < least - 1e-9) { least = cost; best = box }
  }
  hull.forEach((p, i) => {
    const q = hull[(i + 1) % hull.length]
    see(Math.atan2(q.y - p.y, q.x - p.x), 1)
  })
  if (contour != null) see(contour, LEANING)
  const box = best as Rectangle | null
  if (!box) return null
  const long = box.length >= box.width
  return { middle: box.middle, angle: long ? box.angle : box.angle + Math.PI / 2, length: tenth(Math.max(box.length, box.width)), width: tenth(Math.min(box.length, box.width)) }
}

/** Its four corners, one after the other: the first two hold a long side. */
export function cornersOf({ middle, angle, length, width }: Rectangle): Spot[] {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const [u, v] = [(a * length) / 2, (b * width) / 2]
    return { x: middle.x + u * cos - v * sin, y: middle.y + u * sin + v * cos }
  })
}

/**
 * The ground a building shades: under it, and as far as the shadow of its
 * roof goes. `drop`: how much lower than its floor a spot lies (m): down the
 * slope a shadow runs longer, up the slope it is cut short.
 */
export function boxShadow(corners: readonly Spot[], height: number, sun: SunPosition, drop: (p: Spot) => number): Spot[] {
  if (!(sun.altitude > 0.02) || !(height > 0)) return []
  const [dx, dy] = [-Math.sin(sun.azimuth), Math.cos(sun.azimuth)]
  const slope = Math.tan(sun.altitude)
  const thrown = corners.map((p) => {
    let reach = Math.min(200, height / slope)
    // Where the ray meets the slope: a few steps are enough on a garden's.
    for (let k = 0; k < 3; k++) reach = Math.min(200, Math.max(0, (height + drop({ x: p.x + dx * reach, y: p.y + dy * reach })) / slope))
    return { x: p.x + dx * reach, y: p.y + dy * reach }
  })
  return hullOf([...corners, ...thrown])
}

export type Platform = { cutM3: number; fillM3: number; level: number }

/** Cells the ground is read on again around a building, at most: finer than the relief, to follow its sides. */
const CELLS = 5000
/** The talus of a platform runs this far for each metre of height (grading.ts, 40 %). */
const TALUS = 2.5

/**
 * The level platform a building stands on, dug and filled in equal parts,
 * with its talus: the « Terrasse nivelée » of grading.ts, on the relief as it is.
 */
export function platformOf(corners: readonly Spot[], heightAt: (p: Spot) => number | null): Platform | null {
  const own = corners.map(heightAt)
  if (own.some((z) => z == null)) return null
  const heights = own as number[]
  const across = Math.max(...heights) - Math.min(...heights)
  const margin = Math.min(12, across * TALUS + 1)
  const [x0, x1] = [Math.min(...corners.map((p) => p.x)) - margin, Math.max(...corners.map((p) => p.x)) + margin]
  const [y0, y1] = [Math.min(...corners.map((p) => p.y)) - margin, Math.max(...corners.map((p) => p.y)) + margin]
  const cell = Math.max(0.1, Math.sqrt(((x1 - x0) * (y1 - y0)) / CELLS))
  const [cols, rows] = [Math.ceil((x1 - x0) / cell) + 1, Math.ceil((y1 - y0) / cell) + 1]
  const base = new Float64Array(cols * rows)
  const middle = heights.reduce((sum, z) => sum + z, 0) / heights.length
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) base[r * cols + c] = heightAt({ x: x0 + c * cell, y: y0 + r * cell }) ?? middle
  const graded = grade(base, cols, rows, cell, { id: 0, type: 'grade', shape: 'plateau', ring: corners.map((p) => ({ x: p.x - x0, y: p.y - y0 })), hinge: 'middle' })
  return graded.level == null ? null : { cutM3: graded.cut, fillM3: graded.fill, level: graded.level }
}

/** Along the level line at a spot: the slope read a little around it; null where it is flat. */
export function contourAt(p: Spot, heightAt: (p: Spot) => number | null, reach = 3): number | null {
  const [e, w, s, n] = [[reach, 0], [-reach, 0], [0, reach], [0, -reach]].map(([x, y]) => heightAt({ x: p.x + x, y: p.y + y }))
  if (e == null || w == null || s == null || n == null) return null
  const [gx, gy] = [(e - w) / (2 * reach), (s - n) / (2 * reach)]
  return Math.hypot(gx, gy) < 0.01 ? null : Math.atan2(gx, -gy)
}
