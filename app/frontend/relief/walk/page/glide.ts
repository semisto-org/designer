// The eye goes from one stop to the next. Only the camera moves: no shadow is
// drawn again on the way, and a touch of the hand stops it at once.

import type { ReliefController } from '../../controller.ts'
import type { SharedView } from '../../sharedView.ts'
import { between, glideMs } from '../journey.ts'

export class Glide {
  private frame = 0
  private done: ((there: boolean) => void) | null = null
  private readonly controller: () => ReliefController | null
  private readonly calm: boolean

  constructor(controller: () => ReliefController | null, calm: boolean) {
    this.controller = controller
    this.calm = calm
  }

  /** Answers true once there, false when something stopped it. */
  to(view: SharedView, lasts?: number): Promise<boolean> {
    this.stop()
    const c = this.controller()
    const from = c?.sharedView()
    if (!c || !from) return Promise.resolve(false)
    if (this.calm) { c.followView(view, 1); return Promise.resolve(true) }
    const ms = lasts ?? glideMs(from, view)
    return new Promise((resolve) => {
      this.done = resolve
      let start = 0
      const step = (now: number) => {
        start ||= now
        const share = Math.min(1, (now - start) / ms)
        this.controller()?.followView(share >= 1 ? view : between(from, view, share), 1)
        if (share < 1) this.frame = requestAnimationFrame(step)
        else { this.frame = 0; this.end(true) }
      }
      this.frame = requestAnimationFrame(step)
    })
  }

  stop() {
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
    this.end(false)
  }

  private end(there: boolean) {
    const { done } = this
    this.done = null
    done?.(there)
  }
}
