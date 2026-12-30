// The keeper of the outline: what the hand does to it shows at once and is a
// step of the page's history, then goes to the map one write after the other.
// Each write says what outline it starts from, so nobody's is written over;
// without network the last one waits, in this browser too. Framework-free,
// tested in test/frontend/relief.

import type { MultiPolygon, Polygon } from 'geojson'
import type { LandOutline, UndoHistory } from '../../map/editor/history.ts'
import { areaOnGlobe } from './area.ts'

/** A parcel of the cadastre, as the server names it. */
export type Parcel = { capakey: string; label?: string | null; areaM2?: number | null }
export type Kept<M> = { map: M; seal: string }

/** The server did not take it. `now`: someone changed the outline meanwhile, here it is. */
export class Refused<M> extends Error {
  readonly now: Kept<M> | null
  constructor(message: string, now: Kept<M> | null = null) {
    super(message)
    this.now = now
  }
}

/** Rejects with `Refused`, or with anything else when the server could not be reached. */
export type Road<M> = {
  draw: (outline: LandOutline, was: string) => Promise<Kept<M>>
  touch: (lngLat: [number, number], was: string) => Promise<Kept<M> & { parcel: Parcel; added: boolean }>
}

export type OutlineState = {
  shown: LandOutline
  /** On its way to the map. */
  saving: boolean
  /** The network is not there: the outline waits in this browser. */
  waiting: boolean
  /** Why the last gesture did not count. */
  refused: string | null
}

type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type Options<M> = {
  outline: LandOutline
  seal: string
  road: Road<M>
  history: UndoHistory
  outlineOf: (map: M) => LandOutline
  /** The map as the server has it now. */
  given: (map: M) => void
  /** Where an outline that could not leave waits. */
  box?: { store: Box | null; key: string }
  retryMs?: number
}

const never = () => Promise.reject(new Error('The outline is put back by its keeper'))

export class OutlineKeeper<M> {
  private readonly options: Options<M>
  private readonly listeners = new Set<() => void>()
  private state: OutlineState
  private seal: string
  /** What the map has. */
  private saved: LandOutline
  /** What it should have: the last gesture counts, those before it need not travel. */
  private wanted: { outline: LandOutline; token: string | null } | null = null
  private road: Promise<void> = Promise.resolve()
  private pumping = false
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(options: Options<M>) {
    this.options = options
    this.seal = options.seal
    this.saved = options.outline
    this.state = { shown: options.outline, saving: false, waiting: false, refused: null }
    options.history.redraw = async (to) => { this.put(to, null) }
    const left = this.left()
    if (left) this.put(left, null)
  }

  dispose() {
    clearTimeout(this.timer)
    this.options.history.redraw = undefined
    this.listeners.clear()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  get = () => this.state

  get areaM2(): number { return areaOnGlobe(this.state.shown.boundary) }

  /** The whole outline as the hand just left it. */
  draw(boundary: Polygon | MultiPolygon | null, label: string, parcels: LandOutline['parcels'] = []) {
    const to = { boundary, parcels }
    const token = this.record(this.state.shown, to, label)
    this.put(to, token)
  }

  /** The parcel under a point, added or taken out: the cadastre answers, so it waits for the server. Null when it could not. */
  async touch(lngLat: [number, number], label: (parcel: Parcel, added: boolean) => string): Promise<{ parcel: Parcel; added: boolean } | null> {
    this.emit({ refused: null })
    let done: { parcel: Parcel; added: boolean } | null = null
    await this.then(async () => {
      const from = this.state.shown
      const { parcel, added, ...kept } = await this.options.road.touch(lngLat, this.seal)
      this.adopt(kept)
      this.record(from, this.state.shown, label(parcel, added))
      done = { parcel, added }
    }, (message) => this.emit({ refused: message }))
    return done
  }

  /** Once all that was drawn is on the map: true; false when some of it still waits. */
  async settled(): Promise<boolean> {
    await this.road
    return !this.wanted
  }

  forgive() { if (this.state.refused) this.emit({ refused: null }) }

  /** Try again what waits, now. */
  again = () => {
    if (!this.wanted) return
    clearTimeout(this.timer)
    void this.pump()
  }

  private record(from: LandOutline, to: LandOutline, label: string): string {
    const token = crypto.randomUUID()
    this.options.history.record({ label, token, outline: { from, to }, undo: never, redo: never })
    return token
  }

  private put(outline: LandOutline, token: string | null) {
    this.wanted = { outline, token }
    this.keep()
    this.emit({ shown: outline, refused: null })
    void this.pump()
  }

  private async pump() {
    if (this.pumping) return
    this.pumping = true
    await this.then(async () => {
      while (this.wanted) {
        const sent = this.wanted
        const kept = await this.options.road.draw(sent.outline, this.seal)
        // Another gesture came meanwhile: it stays on screen, and leaves in turn.
        const last = this.wanted === sent
        if (last) this.wanted = null
        this.adopt(kept, last)
      }
    }, () => {})
    this.pumping = false
  }

  /** One write at a time, and what becomes of it when it does not go through. */
  private then(write: () => Promise<void>, lost: (message: string | null) => void): Promise<void> {
    const run = this.road.then(async () => {
      this.emit({ saving: true })
      try {
        await write()
        this.emit({ waiting: false })
      } catch (error) {
        if (error instanceof Refused) this.turnedDown(error as Refused<M>)
        else {
          lost(error instanceof Error ? error.message : null)
          if (this.wanted) this.wait()
        }
      } finally {
        this.keep()
        this.emit({ saving: false })
      }
    })
    this.road = run
    return run
  }

  private turnedDown({ message, now }: Refused<M>) {
    if (this.wanted?.token) this.options.history.drop(this.wanted.token)
    this.wanted = null
    if (now) this.adopt(now)
    this.emit({ shown: this.saved, refused: message, waiting: false })
  }

  private wait() {
    this.emit({ waiting: true })
    clearTimeout(this.timer)
    this.timer = setTimeout(this.again, this.options.retryMs ?? 5000)
  }

  private adopt(kept: Kept<M>, show = true) {
    this.seal = kept.seal
    this.saved = this.options.outlineOf(kept.map)
    this.options.given(kept.map)
    if (show) this.emit({ shown: this.saved })
  }

  private emit(patch: Partial<OutlineState>) {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  // ---- What could not leave, kept in the browser ------------------------------------

  private keep() {
    const { box } = this.options
    try {
      if (this.wanted) box?.store?.setItem(box.key, JSON.stringify({ was: this.seal, outline: this.wanted.outline }))
      else box?.store?.removeItem(box.key)
    } catch { /* no storage: it waits as long as the page is open */ }
  }

  /** An outline drawn without network, the last time: only if nobody drew another since. */
  private left(): LandOutline | null {
    const { box } = this.options
    try {
      const left = JSON.parse(box?.store?.getItem(box.key) ?? 'null') as { was: string; outline: LandOutline } | null
      if (left?.outline && left.was === this.seal) return left.outline
      if (left) box?.store?.removeItem(box.key)
    } catch { /* unreadable: nothing waits */ }
    return null
  }
}
