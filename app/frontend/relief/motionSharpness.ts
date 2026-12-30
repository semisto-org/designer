// How sharp the image is while the view moves: a little less than at rest on a
// Retina screen, where the eye does not follow the finest pixels of what turns
// and the graphics card heats for them; less again on a machine that cannot
// keep up. Pure functions: tested in test/frontend/relief.

/** Shares of the full resolution, from all of it to the least. */
export const SHARPNESS = [1, 0.75, 0.55] as const
/** Pixels per point of the screen while the view moves, at most (Michael, 2026-12-30: a third less work, hardly seen). */
export const MOVING_RATIO = 1.5
/** Under about 30 images a second, a moving view starts to drag. */
const SLOW_MS = 32
/** Images measured before judging: their median, so that one long pause weighs nothing. */
const SAMPLE = 6
/**
 * Past this, the page itself was held up. High on purpose: without a graphics
 * card an image can take a whole second, and that machine needs this most.
 */
const PAUSE_MS = 3000
/** The view rests this long before it is drawn sharp again: a hand that pauses does not make it flicker. */
export const REST_MS = 160

/**
 * Draws fewer pixels while the view moves when the machine is slow, before
 * giving up any plant or shade (DetailGovernor); at rest the image always
 * comes back at full resolution.
 */
export class MotionSharpness {
  private step = 0
  /** The most of the full resolution a moving view is drawn at. */
  private most: number
  private samples: number[] = []
  private movedAt = -Infinity

  /** `pixelRatio`: pixels per point of the screen at rest. */
  constructor(pixelRatio = 1) {
    this.most = Math.min(1, MOVING_RATIO / pixelRatio)
  }

  private get share(): number {
    return Math.min(this.most, SHARPNESS[this.step])
  }

  /** `moving`: the view moves in the image about to be drawn; `ms`: since the image before, when it moved too. Returns the share of the resolution to draw. */
  frame(moving: boolean, now: number, ms: number | null): number {
    if (moving) {
      this.movedAt = now
      if (ms != null) this.measure(ms)
    }
    return moving || this.resting(now) ? this.share : 1
  }

  /** Whether the image shown is not the final one yet: another must follow. */
  owes(now: number): boolean {
    return this.share < 1 && this.resting(now)
  }

  /** Nothing left to give here: the plants' detail comes next. */
  get spent(): boolean {
    return this.step === SHARPNESS.length - 1
  }

  private resting(now: number) {
    return now - this.movedAt < REST_MS
  }

  private measure(ms: number) {
    if (ms > PAUSE_MS || this.spent) return
    this.samples.push(ms)
    if (this.samples.length < SAMPLE) return
    const middle = this.samples.sort((a, b) => a - b)[SAMPLE >> 1]
    this.samples = []
    if (middle > SLOW_MS) this.step = Math.min(SHARPNESS.length - 1, this.step + (middle > SLOW_MS * 2 ? 2 : 1))
  }
}
