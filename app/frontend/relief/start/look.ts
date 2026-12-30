// Where the eye goes during the first hour: over the land to go round, close
// to what the notebook speaks of, always in the part of the screen it leaves free.

import type { ReliefController } from '../controller.ts'
import { Flight, poseFor, type Room } from '../fieldDay/flight.ts'
import type { Spot } from '../stroke/drain.ts'
import { lengthOf } from '../stroke/room.ts'

export class Look {
  private readonly controller: () => ReliefController | null
  private readonly root: HTMLElement
  private readonly flight: Flight
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  /** `free`: the part of the picture left free, where it is not the notebook's page that takes some. */
  constructor(controller: () => ReliefController | null, root: HTMLElement, free?: (eye: { width: number; height: number }) => Room) {
    this.controller = controller
    this.root = root
    if (free) this.room = free
    this.flight = new Flight(controller, this.calm)
    // The hand on the land always wins.
    root.addEventListener('pointerdown', this.stop, true)
    root.addEventListener('wheel', this.stop, { capture: true, passive: true })
  }

  /** Flies so that every spot shows; `from`: straight above first, as a map one unfolds. */
  at(spots: readonly Spot[], { pitch = 38, bearing, least = 60, unfold = false }: { pitch?: number; bearing?: number; least?: number; unfold?: boolean } = {}) {
    const view = this.controller()
    const ground = view?.strokeLand
    const eye = ground?.eye()
    if (!view || !ground || !eye || !spots.length) return
    const room = this.room(eye)
    const side = bearing ?? ((view.heading() ?? 0) * 180) / Math.PI
    // The framing reckons with flat ground: what lies lower shows nearer, by as much as one looks aslant.
    const heights = spots.map((spot) => ground.altitude(spot) * (view.view.exaggeration ?? 1))
    const middle = (Math.min(...heights) + Math.max(...heights)) / 2
    const [b, aslant] = [(side * Math.PI) / 180, Math.tan((pitch * Math.PI) / 180)]
    const leant = spots.map(({ x, y }, i) => ({ x: x + Math.sin(b) * (heights[i] - middle) * aslant, y: y - Math.cos(b) * (heights[i] - middle) * aslant }))
    const pose = () => poseFor(leant, room, { bearing: side, pitch, least })
    if (unfold && !this.calm) {
      const flat = new Flight(() => view, true)
      flat.to(ground.meta, poseFor(spots, room, { bearing: side, pitch: 4, least }))
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => this.flight.to(ground.meta, pose())))
      return
    }
    this.flight.to(ground.meta, pose())
  }

  private room = ({ width, height }: { width: number; height: number }): Room => {
    const styles = getComputedStyle(this.root)
    const phone = width < 640
    const book = phone ? this.root.querySelector('[data-start-book]')?.getBoundingClientRect().height ?? 0 : 0
    return phone
      ? { width, height, left: 16, right: 16, top: 24, bottom: book + 16 }
      : { width, height, left: lengthOf(styles.getPropertyValue('--scene-left')) + 32, right: 112, top: 60, bottom: 60 }
  }

  stop = () => this.flight.stop()

  dispose() {
    this.stop()
    this.root.removeEventListener('pointerdown', this.stop, true)
    this.root.removeEventListener('wheel', this.stop, true)
  }
}
