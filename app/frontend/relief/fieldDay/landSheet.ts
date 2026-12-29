// The sheet of the field notebook laid over the 3D view: ink drawn on the
// land, and what hangs from it (a stake's number, a fixed point's flag).
// Everything is drawn again after an image of the view, never at rest.

import { onImage } from '../renderLoop.ts'
import type { StrokeLand } from '../stroke/land.ts'
import { Paper } from '../stroke/paper.ts'
import type { Px } from '../stroke/recognise.ts'
import { Sight, type Spot3 } from '../stroke/sight.ts'
import { spread } from './crowd.ts'

export type Draw = (paper: Paper, sight: Sight) => void
type Pin = { at: { x: number; y: number }; up: number; /** Set aside from its neighbours, tied to its spot by a thin line. */ apart?: boolean }

/** As wide as a finger needs (px). */
const FINGER = 46

export class LandSheet {
  readonly land: StrokeLand
  private readonly paper: Paper
  private readonly pins = new Map<HTMLElement, Pin>()
  private readonly stop: () => void
  private draw: Draw | null = null
  /** Told after each image, before anything is drawn. */
  onLook: (() => void) | null = null

  constructor(land: StrokeLand, canvas: HTMLCanvasElement) {
    this.land = land
    this.paper = new Paper(canvas)
    this.stop = onImage(() => this.redraw())
  }

  /** A spot of the ground as it is shown now. */
  spot({ x, y }: { x: number; y: number }): Spot3 {
    return { x, y, z: this.land.altitude({ x, y }) }
  }

  show(draw: Draw | null) {
    this.draw = draw
    this.redraw()
  }

  /** An element of the page kept on a spot of the land, `up` metres above it. */
  pin(node: HTMLElement, at: Pin['at'], up: number, apart = false): () => void {
    this.pins.set(node, { at, up, apart })
    this.redraw()
    return () => { this.pins.delete(node) }
  }

  /** Where a spot shows on the screen now (px, in the view), or null behind the eye. */
  screen(at: { x: number; y: number }, up = 0): { x: number; y: number } | null {
    const eye = this.land.eye()
    return eye && new Sight(eye).above(this.spot(at), up)
  }

  redraw() {
    this.onLook?.()
    const eye = this.draw || this.pins.size ? this.land.eye() : null
    if (!eye) return this.paper.put()
    const sight = new Sight(eye)
    if (this.draw) {
      this.paper.begin(sight)
      this.draw(this.paper, sight)
    } else this.paper.put()
    const crowd: Array<{ node: HTMLElement; spot: Px; at: Px }> = []
    for (const [node, { at, up, apart }] of this.pins) {
      const px = sight.above(this.spot(at), up)
      const seen = px && px.x > -40 && px.y > -40 && px.x < sight.width + 40 && px.y < sight.height + 40
      node.style.visibility = seen ? 'visible' : 'hidden'
      if (!seen) continue
      if (apart) crowd.push({ node, spot: { x: px.x, y: px.y }, at: { x: px.x, y: px.y } })
      else set(node, px)
    }
    if (!crowd.length) return
    spread(crowd.map((one) => one.at), FINGER)
    for (const { node, spot, at } of crowd) {
      set(node, at)
      const [dx, dy] = [spot.x - at.x, spot.y - at.y]
      node.style.setProperty('--lead', `${Math.round(Math.hypot(dx, dy))}px`)
      node.style.setProperty('--lead-turn', `${Math.atan2(dy, dx).toFixed(3)}rad`)
    }
  }

  dispose() {
    this.stop()
    this.pins.clear()
    this.paper.put()
  }
}

function set(node: HTMLElement, { x, y }: Px) {
  node.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
  // The nearer one shows in front.
  node.style.zIndex = String(Math.round(y))
}
