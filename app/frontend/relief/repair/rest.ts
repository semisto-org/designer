// When a finger has rested on something long enough to take it. A busy page
// hears late of what the glass did, all at once: a timer alone would call a
// quick pinch, or a drag, a rest. So what waits is heard before the finger is
// said to rest, and an event dated from before that says it did not.

/** A finger rested this long (ms) on something takes it and carries it. */
export const REST_MS = 380

export class Rest {
  private timer = 0
  private image = 0
  private since = 0
  /** A finger is down, and has not rested yet as far as the page knows. */
  waiting = false

  /** A finger came down at `at`, by the clock of the glass (`event.timeStamp`). */
  start(at: number, then: () => void) {
    this.stop()
    this.waiting = true
    this.since = at
    this.timer = window.setTimeout(() => {
      // The moves of the glass come with the next image, the other fingers before the next task.
      this.image = requestAnimationFrame(() => { this.timer = window.setTimeout(() => { this.waiting = false; then() }) })
    }, REST_MS)
  }

  stop() {
    this.waiting = false
    window.clearTimeout(this.timer)
    cancelAnimationFrame(this.image)
  }

  /** Dated from before it had rested: it did not, the page only hears of it now. */
  early(at: number): boolean { return at - this.since < REST_MS }

  /**
   * It leaves with this event: had it rested by then? On a slow page the
   * timer is late too. A browser that does not tell all the moves it sums up
   * may hide an earlier one: then no.
   */
  late(event: Pick<PointerEvent, 'timeStamp' | 'getCoalescedEvents'>): boolean {
    return this.waiting && !!event.getCoalescedEvents && !this.early(firstOf(event))
  }
}

/** When the first of the moves one event sums up was made. */
export const firstOf = (event: Pick<PointerEvent, 'timeStamp' | 'getCoalescedEvents'>): number => (event.getCoalescedEvents?.()[0] ?? event).timeStamp
