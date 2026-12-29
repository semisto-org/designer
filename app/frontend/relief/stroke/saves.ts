// What the hand drew, on its way to the server: one after the other, in the
// order drawn. A stroke that does not get through stays on the land, wet,
// until it is sent again or wiped out by the person: nothing drawn is lost in
// silence. Pure, tested in test/frontend/relief.

export type Send = () => Promise<void>
export type SaveState = 'waiting' | 'sending' | 'failed'
export type Failure = {
  /** The server said no (a right, a value): sending again as is would be refused again. */
  refused: boolean
  message: string
}

type Entry = { id: number; send: Send; state: SaveState; failure: Failure | null }

export class SaveQueue {
  private entries: Entry[] = []
  private running = false
  private idle: Array<() => void> = []
  private readonly onChange: () => void
  private readonly failureOf: (error: unknown) => Failure

  constructor(onChange: () => void, failureOf: (error: unknown) => Failure) {
    this.onChange = onChange
    this.failureOf = failureOf
  }

  add(id: number, send: Send) {
    this.entries.push({ id, send, state: 'waiting', failure: null })
    void this.run()
  }

  /** Not on the server yet: leaving now would lose them. */
  get unsaved(): number { return this.entries.length }
  /** On their way now. */
  get busy(): boolean { return this.running }
  get failed(): ReadonlyArray<{ id: number; failure: Failure }> {
    return this.entries.flatMap((entry) => (entry.failure ? [{ id: entry.id, failure: entry.failure }] : []))
  }

  /** Those that failed go again, first what was drawn first. `lost`: only those the network lost. */
  again(lost = false) {
    for (const entry of this.entries) {
      if (entry.state !== 'failed' || (lost && entry.failure?.refused)) continue
      entry.state = 'waiting'
      entry.failure = null
    }
    void this.run()
  }

  /** The person gives up a stroke that failed. */
  drop(id: number) {
    this.entries = this.entries.filter((entry) => entry.id !== id || entry.state === 'sending')
    this.onChange()
  }

  /** Once nothing is on its way any more. */
  settled(): Promise<void> {
    return this.running ? new Promise((resolve) => this.idle.push(resolve)) : Promise.resolve()
  }

  private async run() {
    if (this.running) return
    this.running = true
    for (;;) {
      const next = this.entries.find((entry) => entry.state === 'waiting')
      if (!next) break
      next.state = 'sending'
      this.onChange()
      try {
        await next.send()
        this.entries = this.entries.filter((entry) => entry !== next)
      } catch (error) {
        next.state = 'failed'
        next.failure = this.failureOf(error)
      }
    }
    this.running = false
    this.onChange()
    for (const resolve of this.idle.splice(0)) resolve()
  }
}
