// Where the steps of the land and what waits for the network are kept: this
// browser, one shelf per person and per map. Each waiting gesture has its own
// place, so that two windows on the same map never write over one another's.
// Pure, tested in test/frontend/relief.

import type { KeptHistory } from '../../map/editor/history.ts'
import type { Parcel } from './outbox.ts'

export type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

/** The history gives way first when the browser has no room left: what is not saved yet never does. */
const FEWEST = 10

export class Shelf {
  private readonly box: Box | null
  private readonly out: string
  private readonly steps: string
  /** Gestures the browser had no room for: leaving the page now would lose them. */
  readonly homeless = new Set<string>()

  constructor(box: Box | null, userId: number | null, mapId: number) {
    this.box = box
    const own = `terranova.3d.${userId ?? 0}.${mapId}`
    this.out = `${own}.waiting.`
    this.steps = `${own}.steps`
  }

  keep(parcel: Parcel) {
    const text = JSON.stringify(parcel)
    const written = this.write(this.out + parcel.token, text) || (this.forgetSteps(), this.write(this.out + parcel.token, text))
    if (written) this.homeless.delete(parcel.token)
    else this.homeless.add(parcel.token)
  }

  forget(token: string) {
    this.homeless.delete(token)
    try { this.box?.removeItem(this.out + token) } catch { /* no storage: nothing was kept */ }
  }

  waiting(): Parcel[] {
    const parcels: Parcel[] = []
    try {
      for (let i = 0; i < (this.box?.length ?? 0); i++) {
        const key = this.box!.key(i)
        if (key?.startsWith(this.out)) parcels.push(JSON.parse(this.box!.getItem(key)!) as Parcel)
      }
    } catch { /* unreadable: what was read is enough */ }
    return parcels.filter((parcel) => Array.isArray(parcel?.changes))
  }

  keepSteps(history: KeptHistory) {
    let { done, undone } = history
    for (;;) {
      if (this.write(this.steps, JSON.stringify({ done, undone }))) return
      if (done.length <= FEWEST) return this.forgetSteps()
      // The oldest steps go first.
      done = done.slice(Math.ceil(done.length / 2))
      undone = undone.slice(-FEWEST)
    }
  }

  history(): KeptHistory {
    try {
      const kept = JSON.parse(this.box?.getItem(this.steps) ?? 'null') as KeptHistory | null
      if (Array.isArray(kept?.done) && Array.isArray(kept.undone)) return kept
    } catch { /* unreadable: a new history */ }
    return { done: [], undone: [] }
  }

  private forgetSteps() { try { this.box?.removeItem(this.steps) } catch { /* nothing kept */ } }

  private write(key: string, text: string): boolean {
    try {
      this.box?.setItem(key, text)
      return this.box != null
    } catch {
      return false
    }
  }
}
