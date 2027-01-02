// The year shown on a walk: it jumps, or passes while one watches. The land
// and the page follow it at every image; React only hears of whole years.

export class Time {
  year: number
  private frame = 0
  private done: (() => void) | null = null
  private readonly followers = new Set<(year: number) => void>()

  constructor(year: number) { this.year = year }

  follow(listener: (year: number) => void): () => void {
    this.followers.add(listener)
    return () => { this.followers.delete(listener) }
  }

  jump(year: number) {
    this.stop()
    this.say(year)
  }

  /** The years pass; answers when they are there, or when something else is asked. */
  pass(to: number, calm: boolean): Promise<void> {
    this.stop()
    const from = this.year
    if (calm || Math.abs(to - from) < 0.05) { this.say(to); return Promise.resolve() }
    const lasts = Math.min(5200, 900 + Math.abs(to - from) * 170)
    return new Promise((resolve) => {
      this.done = resolve
      let start = 0
      const step = (now: number) => {
        start ||= now
        const share = Math.min(1, (now - start) / lasts)
        this.say(share >= 1 ? to : from + (to - from) * share)
        if (share < 1) this.frame = requestAnimationFrame(step)
        else { this.frame = 0; this.stop() }
      }
      this.frame = requestAnimationFrame(step)
    })
  }

  stop() {
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
    const { done } = this
    this.done = null
    done?.()
  }

  get passing() { return this.frame !== 0 }

  private say(year: number) {
    if (year === this.year) return
    this.year = year
    for (const follower of this.followers) follower(year)
  }
}
