// The sheet laid over the view: strokes, washes and rings drawn on a 2D
// canvas above the 3D picture. A stroke that grows costs a few paths, never
// another picture of the garden. It holds no memory while nothing is drawn.

import { PAPER } from './colours.ts'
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
}
/** What stands on the land and hides the paint behind it (m). */
export type Standing = { foot: Spot3; height: number; radius: number; /** Bare trunk under the crown, as a share of the height. */ trunk: number }
export type AreaStyle = { color: string; alpha: number; /** Paint gathers along the rim, as watercolour does. */ rim?: number; edge?: LineStyle }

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
    for (const piece of pieces) trace(g, piece)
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
      trace(g, shape)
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
    if (style.edge) for (const ring of rings) this.line(ring, style.edge, true)
  }

  /** The paint lies on the ground: it is wiped off what stands before it, crown by crown. */
  behind(standing: readonly Standing[]) {
    const sight = this.sight
    if (!sight || !standing.length) return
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
    let far: Px | null = null
    let reach = 46
    for (const p of sight.area(shape)) {
      if (p.x < left || p.x > right || p.y < 28 || p.y > sight.height - 12) continue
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
function trace(g: CanvasRenderingContext2D, points: readonly Px[]) {
  const n = points.length
  if (!n) return
  g.moveTo(points[0].x, points[0].y)
  if (n < 3) {
    for (let i = 1; i < n; i++) g.lineTo(points[i].x, points[i].y)
    return
  }
  for (let i = 1; i < n - 1; i++) {
    const [p, q] = [points[i], points[i + 1]]
    g.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2)
  }
  g.lineTo(points[n - 1].x, points[n - 1].y)
}
