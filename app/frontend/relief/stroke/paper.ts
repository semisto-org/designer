// The sheet laid over the view: strokes, washes and rings drawn on a 2D
// canvas above the 3D picture. A stroke that grows costs a few paths, never
// another picture of the garden. It holds no memory while nothing is drawn.

import { PAPER, PENCIL } from './colours.ts'
import type { Px } from './recognise.ts'
import { lengthOf } from './room.ts'
import type { Sight, Spot3 } from './sight.ts'

const HAND = '600 20px "Caveat Variable", "Bradley Hand", cursive'

export type LineStyle = {
  color: string
  /** Pixels, or metres on the ground (never thinner than `width`). */
  width: number
  metres?: number
  alpha?: number
  dash?: number[]
  /** An edge that keeps the line readable on any ground (px): pale, unless `edgeColor` says else. */
  edge?: number
  edgeColor?: string
  /** Its corners stay corners: what is built, not what grows. */
  square?: boolean
}
/** A wash runs over its outline by this much (px), its edge included. */
const RIM_PX = 12

/** What stands on the land and hides the paint behind it (m). */
export type Standing = { foot: Spot3; height: number; radius: number; /** Bare trunk under the crown, as a share of the height. */ trunk: number }
export type AreaStyle = { color: string; alpha: number; /** Paint gathers along the rim, as watercolour does. */ rim?: number; edge?: LineStyle; square?: boolean }

export class Paper {
  private readonly canvas: HTMLCanvasElement
  private readonly g: CanvasRenderingContext2D
  private sight: Sight | null = null
  private blank = true

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.g = canvas.getContext('2d')!
  }

  /** A clean sheet, seen by the eye of the view. */
  begin(sight: Sight) {
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const width = Math.round(sight.width * ratio)
    const height = Math.round(sight.height * ratio)
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
    } else if (!this.blank) {
      this.g.setTransform(1, 0, 0, 1, 0, 0)
      this.g.clearRect(0, 0, width, height)
    }
    this.g.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.g.lineCap = 'round'
    this.g.lineJoin = 'round'
    this.sight = sight
    this.blank = false
  }

  /** Nothing more to show: the sheet gives its memory back. */
  put() {
    if (this.canvas.width === 1) return
    this.canvas.width = this.canvas.height = 1
    this.blank = true
  }

  line(points: readonly Spot3[], style: LineStyle, closed = false) {
    const sight = this.sight
    if (!sight || points.length < 2) return
    const pieces = sight.path(points, closed)
    this.stroke(pieces, style, style.metres ? sight.metre(points[points.length >> 1]) * style.metres : 0)
  }

  /** A crown on the ground: seen from afar it is drawn finer, a row of them stays readable. */
  ring(points: readonly Spot3[], style: LineStyle) {
    const shape = this.sight?.area(points) ?? []
    if (shape.length < 3) return
    const wide = Math.max(...shape.map((p) => p.x)) - Math.min(...shape.map((p) => p.x))
    const share = Math.min(1, Math.max(0.4, wide / 34))
    this.line(points, { ...style, width: style.width * share, edge: (style.edge ?? 0) * share }, true)
  }

  /** A line already on the screen: the pencil under the hand. */
  trail(points: readonly Px[], style: LineStyle) {
    if (points.length > 1) this.stroke([points as Px[]], style, 0)
  }

  private stroke(pieces: readonly Px[][], style: LineStyle, wide: number) {
    const g = this.g
    const width = Math.max(style.width, wide)
    g.beginPath()
    for (const piece of pieces) trace(g, piece, style.square)
    if (style.edge) {
      g.globalAlpha = 0.5 * (style.alpha ?? 1)
      g.strokeStyle = style.edgeColor ?? PAPER
      g.lineWidth = width + style.edge
      g.setLineDash([])
      g.stroke()
    }
    g.globalAlpha = style.alpha ?? 1
    g.strokeStyle = style.color
    g.lineWidth = width
    g.setLineDash(style.dash ?? [])
    g.stroke()
    g.setLineDash([])
    g.globalAlpha = 1
  }

  /** Several outlines filled as one: where two meet, the paint is not darker. */
  area(rings: readonly (readonly Spot3[])[], style: AreaStyle, evenOdd = false) {
    const sight = this.sight
    if (!sight) return
    const g = this.g
    g.beginPath()
    let any = false
    for (const ring of rings) {
      const shape = sight.area(ring)
      if (shape.length < 3) continue
      any = true
      trace(g, shape, style.square)
      g.closePath()
    }
    if (!any) return
    g.globalAlpha = style.alpha
    g.fillStyle = style.color
    g.fill(evenOdd ? 'evenodd' : 'nonzero')
    if (style.rim) {
      g.save()
      g.clip(evenOdd ? 'evenodd' : 'nonzero')
      g.strokeStyle = style.color
      g.globalAlpha = style.alpha * 0.55
      g.lineWidth = style.rim
      g.stroke()
      g.restore()
    }
    g.globalAlpha = 1
    if (style.edge) for (const ring of rings) this.line(ring, { ...style.edge, square: style.square }, true)
  }

  /** The paint lies on the ground: it is wiped off what stands before it, crown by crown, where `painted` lies. */
  behind(standing: readonly Standing[], painted: ReadonlyArray<readonly Spot3[]>) {
    const sight = this.sight
    if (!sight || !standing.length) return
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const ring of painted) {
      for (const { x, y } of sight.area(ring)) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
    if (x0 > x1) return
    const g = this.g
    g.globalCompositeOperation = 'destination-out'
    for (const { foot, height, radius, trunk } of standing) {
      const [low, top, metre] = [sight.at(foot), sight.above(foot, height), sight.metre(foot)]
      if (!low || !top || metre * height < 9) continue
      if (low.x < -80 || low.x > sight.width + 80 || low.y < 0 || top.y > sight.height) continue
      const tall = Math.hypot(low.x - top.x, low.y - top.y)
      // The steeper one looks down, the rounder a crown and the shorter a trunk.
      const steep = Math.sqrt(Math.max(0, 1 - (tall / (metre * height)) ** 2))
      const wide = radius * metre
      const half = (tall * (1 - trunk)) / 2 + wide * steep * 0.6
      const middle = { x: top.x + (low.x - top.x) * (1 - trunk) / 2, y: top.y + (low.y - top.y) * (1 - trunk) / 2 }
      if (middle.x + wide < x0 - RIM_PX || middle.x - wide > x1 + RIM_PX || middle.y + half < y0 - RIM_PX || middle.y - half > y1 + RIM_PX) continue
      g.drawImage(blot(), middle.x - wide, middle.y - half, wide * 2, half * 2)
    }
    g.globalCompositeOperation = 'source-over'
  }

  /** Many crowns seen from above, each laid on its ground: circles of `radius` metres. */
  dots(spots: readonly Spot3[], radius: number, style: { color: string; alpha: number; rim: string }) {
    const sight = this.sight
    if (!sight || !spots.length) return
    const g = this.g
    // How flat a circle on the ground looks from here, measured once in the middle.
    const middle = spots[spots.length >> 1]
    const ring = sight.area(Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * 2 * Math.PI
      return { x: middle.x + Math.cos(angle) * radius, y: middle.y + Math.sin(angle) * radius, z: middle.z }
    }))
    if (ring.length < 3) return
    const flat = (Math.max(...ring.map((p) => p.y)) - Math.min(...ring.map((p) => p.y))) / Math.max(1e-6, Math.max(...ring.map((p) => p.x)) - Math.min(...ring.map((p) => p.x)))
    g.beginPath()
    for (const spot of spots) {
      const p = sight.at(spot)
      if (!p) continue
      const r = Math.max(1.5, sight.metre(spot) * radius)
      g.moveTo(p.x + r, p.y)
      g.ellipse(p.x, p.y, r, r * Math.min(1, flat), 0, 0, 2 * Math.PI)
    }
    g.globalAlpha = style.alpha
    g.fillStyle = style.color
    g.fill()
    g.lineWidth = 1
    g.strokeStyle = style.rim
    g.stroke()
    g.globalAlpha = 1
  }

  /** Words at the far end of a shape that starts from `foot`, where the panels leave room; none when there is too little to read them. */
  tag(text: string, foot: Spot3, shape: readonly Spot3[], color: string) {
    const sight = this.sight
    const from = sight?.at(foot)
    if (!sight || !from) return
    const { left, right } = this.free()
    // The ink pot and the years stand along the foot of the picture: no word goes under them.
    const lowest = sight.height - (sight.width > 700 ? 150 : 12)
    let far: Px | null = null
    let reach = 46
    for (const p of sight.area(shape)) {
      if (p.x < left || p.x > right || p.y < 28 || p.y > lowest) continue
      const away = Math.hypot(p.x - from.x, (p.y - from.y) * 1.6)
      if (away > reach) { reach = away; far = p }
    }
    if (!far) return
    const side = far.x - from.x
    const flat = Math.abs(side) > Math.abs(far.y - from.y)
    this.g.font = HAND
    const wide = this.g.measureText(text).width
    const x = !flat ? far.x - wide / 2 : side > 0 ? far.x + 8 : far.x - 8 - wide
    this.words(text, { x: Math.max(left, Math.min(right - wide, x)), y: far.y + (flat ? 6 : far.y > from.y ? 22 : -10) }, color)
  }

  /** How low a side shows in the picture (px): the lower, the nearer the eye. */
  lower(a: Spot3, b: Spot3): number {
    const [p, q] = [this.sight?.at(a), this.sight?.at(b)]
    return p && q ? (p.y + q.y) / 2 : -Infinity
  }

  /** A few words beside a spot, away from `from`. */
  beside(text: string, at: Spot3, from: Spot3, color: string) {
    const [p, middle] = [this.sight?.at(at), this.sight?.at(from)]
    if (!p || !middle) return
    this.g.font = HAND
    const wide = this.g.measureText(text).width
    const away = Math.hypot(p.x - middle.x, p.y - middle.y) || 1
    const [ux, uy] = [(p.x - middle.x) / away, (p.y - middle.y) / away]
    this.words(text, { x: p.x + ux * (wide / 2 + 10) - wide / 2, y: p.y + uy * 20 + 7 }, color)
  }

  /** A few words on the side of a line, up or to the left of it; `next` says which way the line goes there. */
  aside(text: string, at: Spot3, next: Spot3, color: string, alpha = 1) {
    const [p, q] = [this.sight?.at(at), this.sight?.at(next)]
    if (!p || !q) return
    const long = Math.hypot(q.x - p.x, q.y - p.y) || 1
    let [ux, uy] = [(q.y - p.y) / long, (p.x - q.x) / long]
    if (Math.abs(ux) > 0.7 ? ux > 0 : uy > 0) [ux, uy] = [-ux, -uy]
    const g = this.g
    g.font = HAND
    const wide = g.measureText(text).width
    g.globalAlpha = alpha
    this.words(text, { x: p.x + ux * (wide / 2 + 14) - wide / 2, y: p.y + uy * 22 + 7 }, color)
    g.globalAlpha = 1
  }

  /** Small arrows along a line, the way the water goes. */
  flow(points: readonly Spot3[], style: LineStyle) {
    const line = this.sight?.path(points)[0]
    if (!line || line.length < 2) return
    const heads: Px[][] = []
    let next = 26
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]]
      const side = Math.hypot(b.x - a.x, b.y - a.y)
      const [ux, uy] = [(b.x - a.x) / (side || 1), (b.y - a.y) / (side || 1)]
      for (; next <= side; next += 46) {
        const [x, y] = [a.x + ux * next, a.y + uy * next]
        heads.push([{ x: x - ux * 7 - uy * 5, y: y - uy * 7 + ux * 5 }, { x, y }, { x: x - ux * 7 + uy * 5, y: y - uy * 7 - ux * 5 }])
      }
      next -= side
    }
    for (const [a, b, c] of heads) this.stroke([[a, b], [b, c]], { ...style, edge: 0 }, 0)
  }

  /** Between the panels of the page (px). */
  private free(): { left: number; right: number } {
    const styles = getComputedStyle(this.canvas)
    return { left: lengthOf(styles.getPropertyValue('--scene-left')) + 10, right: (this.sight?.width ?? 0) - lengthOf(styles.getPropertyValue('--scene-right')) - 10 }
  }

  dot(at: Spot3, radius: number, color: string, alpha = 1) {
    const p = this.sight?.at(at)
    if (!p) return
    const g = this.g
    g.beginPath()
    g.arc(p.x, p.y, radius + 1.6, 0, 2 * Math.PI)
    g.globalAlpha = alpha * 0.8
    g.fillStyle = PAPER
    g.fill()
    g.beginPath()
    g.arc(p.x, p.y, radius, 0, 2 * Math.PI)
    g.globalAlpha = alpha
    g.fillStyle = color
    g.fill()
    g.globalAlpha = 1
  }

  // ---- Handles, drawn flat on the screen ------------------------------------------

  /** The pencil ring around what one holds. */
  circle(at: Px, radius: number, style: LineStyle) {
    const g = this.g
    g.beginPath()
    g.arc(at.x, at.y, radius, 0, 2 * Math.PI)
    if (style.edge) {
      g.globalAlpha = 0.5
      g.strokeStyle = PAPER
      g.lineWidth = style.width + style.edge
      g.stroke()
    }
    g.globalAlpha = style.alpha ?? 1
    g.setLineDash(style.dash ?? [])
    g.strokeStyle = style.color
    g.lineWidth = style.width
    g.stroke()
    g.setLineDash([])
    g.globalAlpha = 1
  }

  /** A handle one takes: a paper disc rimmed in pencil, with what it does. */
  knob(at: Px, radius: number, fill: string, does: 'turn' | 'spread' | 'carry' | null) {
    const g = this.g
    g.beginPath()
    g.arc(at.x, at.y, radius, 0, 2 * Math.PI)
    g.shadowColor = 'rgb(26 26 26 / 0.3)'
    g.shadowBlur = 5
    g.shadowOffsetY = 1.5
    g.fillStyle = fill
    g.fill()
    g.shadowColor = 'transparent'
    g.shadowBlur = g.shadowOffsetY = 0
    g.lineWidth = does ? 1.6 : 2
    g.strokeStyle = fill === PAPER ? PENCIL : PAPER
    g.stroke()
    if (!does) return
    const { x, y } = at
    const r = radius * 0.5
    const head = (px: number, py: number, dx: number, dy: number) => {
      g.moveTo(px - dx * 3.6 - dy * 3.6, py - dy * 3.6 + dx * 3.6)
      g.lineTo(px, py)
      g.lineTo(px - dx * 3.6 + dy * 3.6, py - dy * 3.6 - dx * 3.6)
    }
    g.beginPath()
    if (does === 'turn') {
      g.arc(x, y, r, -2.6, 1.4)
      const [ex, ey] = [x + Math.cos(1.4) * r, y + Math.sin(1.4) * r]
      head(ex - 1.5, ey, -1, 0.17)
    } else {
      const ways = does === 'carry' ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[0.7, 0.7], [-0.7, -0.7]]
      const long = radius * 0.62
      for (const [dx, dy] of ways) {
        g.moveTo(x + dx * 1.5, y + dy * 1.5)
        g.lineTo(x + dx * long, y + dy * long)
        head(x + dx * long, y + dy * long, dx, dy)
      }
    }
    g.lineWidth = 1.9
    g.strokeStyle = PENCIL
    g.stroke()
  }

  /** The side something faces. */
  arrow(from: Spot3, to: Spot3, style: LineStyle) {
    const [a, b] = [this.sight?.at(from), this.sight?.at(to)]
    if (!a || !b) return
    const long = Math.hypot(b.x - a.x, b.y - a.y)
    if (long < 6) return
    const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long]
    const h = Math.min(9, long * 0.45)
    this.stroke([[a, b], [{ x: b.x - ux * h - uy * h * 0.7, y: b.y - uy * h + ux * h * 0.7 }, b, { x: b.x - ux * h + uy * h * 0.7, y: b.y - uy * h - ux * h * 0.7 }]], { ...style, square: true }, 0)
  }

  /** What a loop on the screen takes in. */
  fillTrail(points: readonly Px[], color: string, alpha: number) {
    if (points.length < 3) return
    const g = this.g
    g.beginPath()
    trace(g, points)
    g.closePath()
    g.globalAlpha = alpha
    g.fillStyle = color
    g.fill()
    g.globalAlpha = 1
  }

  /** Caught: a tick in pencil at its foot. */
  mark(at: Px) {
    const g = this.g
    g.beginPath()
    g.arc(at.x, at.y, 9, 0, 2 * Math.PI)
    g.fillStyle = PAPER
    g.fill()
    g.lineWidth = 1.6
    g.strokeStyle = PENCIL
    g.stroke()
    g.beginPath()
    g.moveTo(at.x - 4, at.y)
    g.lineTo(at.x - 1, at.y + 3.5)
    g.lineTo(at.x + 4.5, at.y - 3.5)
    g.lineWidth = 2.2
    g.stroke()
  }

  /** A few words by hand on the land. */
  private words(text: string, at: Px, color: string) {
    const g = this.g
    g.font = HAND
    g.textAlign = 'left'
    g.textBaseline = 'alphabetic'
    g.lineWidth = 5
    g.strokeStyle = PAPER
    g.strokeText(text, at.x, at.y)
    g.fillStyle = color
    g.fillText(text, at.x, at.y)
  }
}

/** A round blot, soft at its rim. */
let blotted: HTMLCanvasElement | null = null
function blot(): HTMLCanvasElement {
  if (blotted) return blotted
  blotted = document.createElement('canvas')
  blotted.width = blotted.height = 64
  const g = blotted.getContext('2d')!
  const soft = g.createRadialGradient(32, 32, 20, 32, 32, 32)
  soft.addColorStop(0, 'rgb(0 0 0 / 0.92)')
  soft.addColorStop(1, 'rgb(0 0 0 / 0)')
  g.fillStyle = soft
  g.fillRect(0, 0, 64, 64)
  return blotted
}

/** A path through the middles of its sides: no corner where the hand made none. */
function trace(g: CanvasRenderingContext2D, points: readonly Px[], square = false) {
  const n = points.length
  if (!n) return
  g.moveTo(points[0].x, points[0].y)
  if (n < 3 || square) {
    for (let i = 1; i < n; i++) g.lineTo(points[i].x, points[i].y)
    return
  }
  for (let i = 1; i < n - 1; i++) {
    const [p, q] = [points[i], points[i + 1]]
    g.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2)
  }
  g.lineTo(points[n - 1].x, points[n - 1].y)
}
