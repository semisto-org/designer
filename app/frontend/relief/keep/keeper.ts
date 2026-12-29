// The keeper of what is done on the land in 3D: every gesture is a step of the
// history and goes to the map through the outbox. It shows at once, « Annuler »
// takes it back whether the server has it or not, and both survive a reload.

import { renamed as renamedIn, undone, type Change } from '../../map/editor/steps.ts'
import type { Direction, UndoEntry, UndoHistory } from '../../map/editor/history.ts'
import type { MapFeature } from '@/types'
import { Outbox, type Answer, type Clash, type Op, type Parcel } from './outbox.ts'
import type { Shelf } from './shelf.ts'

export type KeeperPage = {
  known: (id: number) => MapFeature | undefined
  learnt: (features: MapFeature[], removed: number[]) => void
  /** The page draws these elements again, from `overlay`. */
  show: (ids: number[]) => void
  send: (token: string, ops: Op[]) => Promise<Answer>
}

export type Asked = { parcel: Parcel; clash: Clash }
export type KeeperState = {
  done: readonly UndoEntry[]
  undone: readonly UndoEntry[]
  waiting: number
  /** The network is not there: what is done waits. */
  offline: boolean
  asked: Asked[]
  refused: Parcel[]
  /** The elements that wait, by their number. */
  held: ReadonlySet<number>
}

/** Steps are read from the browser once per history: the hand may be put back on the page several times. */
const read = new WeakSet<UndoHistory>()
/** What the browser had no room for passes from one keeper to the next. */
const carried = new WeakMap<UndoHistory, Parcel[]>()

export class Keeper {
  readonly history: UndoHistory
  readonly outbox: Outbox
  private readonly shelf: Shelf
  private readonly listeners = new Set<() => void>()
  private readonly touched = new Set<number>()
  private frame = 0
  private state: KeeperState
  private lowest: number
  /** Numbers given by the server to elements made here. */
  private readonly named = new Map<number, number>()
  /** The same, the other way: what is drawn keeps the look it was first given. */
  private readonly first = new Map<number, number>()
  /** What each copy was made from. */
  private readonly origins = new Map<number, number>()
  private readonly page: KeeperPage

  constructor(page: KeeperPage, history: UndoHistory, shelf: Shelf) {
    this.page = page
    this.history = history
    this.shelf = shelf
    // Below any number given earlier, in this session or another.
    this.lowest = -Math.floor(Date.now() / 10)
    this.outbox = new Outbox({
      known: page.known, learnt: page.learnt, send: page.send,
      online: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      fresh: () => this.fresh(),
      keep: (parcel) => shelf.keep(parcel), forget: (token) => shelf.forget(token),
      shown: (ids) => this.shown(ids),
      settled: (parcel, changes, ids) => this.settled(parcel, changes, ids),
      given: (parcel, ids) => this.given(parcel, ids),
    }, all(shelf.waiting(), carried.get(history)))
    for (const parcel of this.outbox.parcels) this.noteOrigins(parcel.changes)
    if (!read.has(history)) {
      read.add(history)
      history.restore(shelf.history())
    }
    history.replay = (entry, direction) => this.replay(entry, direction)
    history.onChange = () => { shelf.keepSteps(history.kept()); this.emit() }
    this.state = this.read()
    window.addEventListener('online', this.back)
    window.addEventListener('offline', this.away)
    if (this.outbox.size) this.shown(this.outbox.parcels.flatMap((parcel) => parcel.changes.map((change) => change.id)))
    this.outbox.again()
  }

  dispose() {
    window.removeEventListener('online', this.back)
    window.removeEventListener('offline', this.away)
    cancelAnimationFrame(this.frame)
    this.outbox.close()
    carried.set(this.history, this.outbox.parcels.filter((parcel) => this.shelf.homeless.has(parcel.token)))
    this.history.replay = undefined
    this.history.onChange = undefined
  }

  private back = () => { this.outbox.again(); this.emit() }
  private away = () => this.emit()

  // ---- What the hand does --------------------------------------------------------------

  /** A number for an element made here, until the server gives it its own. */
  fresh(): number { return --this.lowest }

  /** The number an element has now. */
  idOf(id: number): number { return this.named.get(id) ?? id }

  /** The number an element was first drawn with here. */
  drawnAs(id: number): number | undefined { return this.first.get(id) }

  /** What a copy was made from, by the number that one has now. */
  originOf(id: number): number | undefined {
    const from = this.origins.get(id) ?? this.origins.get(this.first.get(id) ?? id)
    return from == null ? undefined : this.idOf(from)
  }

  /** A new element of this page and not of the server yet, with how it was made. */
  makingOf(id: number) {
    const key = this.first.get(id) ?? id
    for (const { changes } of this.history.list.done) {
      const made = changes?.find((change) => change.is === 'made' && (change.id === id || change.id === key))
      if (made?.is === 'made') return made.making
    }
    return undefined
  }

  private noteOrigins(changes: readonly Change[]) {
    for (const change of changes) if (change.is === 'made' && change.making?.copyOf != null) this.origins.set(change.id, change.making.copyOf)
  }

  /** One gesture: one step, one request, all or none. */
  do(label: string, changes: Change[], { readsEnds = false }: { readsEnds?: boolean } = {}): string | null {
    if (!changes.length) return null
    const token = crypto.randomUUID()
    this.noteOrigins(changes)
    this.history.record({ label, changes, token, undo: nothing, redo: nothing })
    this.outbox.add({ token, of: token, done: 'do', label, changes, readsEnds })
    return token
  }

  step(direction: Direction): Promise<UndoEntry | null> { return this.history[direction]() }
  go(count: number): Promise<number> { return this.history.go(count) }

  private async replay(entry: UndoEntry, direction: Direction) {
    const of = entry.token!
    if (this.outbox.withdraw(of, direction === 'undo' ? ['do', 'redo'] : ['undo'])) return
    const changes = direction === 'undo' ? [...entry.changes!].reverse().map(undone) : entry.changes!
    if (changes.length) this.outbox.add({ token: crypto.randomUUID(), of, done: direction, label: entry.label, changes })
  }

  // ---- What came of it -------------------------------------------------------------------

  private settled(parcel: Parcel, changes: Change[], ids: ReadonlyMap<number, number>) {
    ids.forEach((id, key) => {
      this.named.set(key, id)
      this.first.set(id, key)
    })
    const own = parcel.done === 'undo' ? [...changes].reverse().map(undone) : changes
    this.history.rewrite((was, entry) => (entry.token === parcel.of ? own : ids.size ? was.map((change) => renamedIn(change, ids)) : was))
  }

  private given(parcel: Parcel, ids: number[] | null) {
    this.history.rewrite((was, entry) => (entry.token !== parcel.of ? was : ids ? was.filter((change) => !ids.includes(change.id)) : null))
  }

  /** « Garder les deux »: theirs stays, one's own stands beside it as another element. */
  settle(token: string, id: number, choice: 'mine' | 'theirs' | 'both') {
    this.outbox.settle(token, id, choice, choice === 'both' ? this.fresh() : undefined)
    this.emit()
  }

  // ---- What is told ------------------------------------------------------------------------

  /** Drawn once per image, however many steps were taken. */
  private shown(ids: number[]) {
    ids.forEach((id) => this.touched.add(id))
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      const touched = [...this.touched]
      this.touched.clear()
      if (touched.length) this.page.show(touched)
      this.emit()
    })
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  get = () => this.state

  /** Leaving the page now would lose something: the browser had no room to keep it. */
  get fragile(): boolean { return this.shelf.homeless.size > 0 }

  private emit() {
    this.state = this.read()
    for (const listener of this.listeners) listener()
  }

  private read(): KeeperState {
    const { parcels } = this.outbox
    return {
      done: [...this.history.list.done], undone: this.history.list.undone, waiting: parcels.length, offline: this.outbox.stalled,
      asked: parcels.flatMap((parcel) => parcel.clashes.map((clash) => ({ parcel, clash }))),
      refused: parcels.filter((parcel) => parcel.state === 'refused'),
      held: new Set(parcels.flatMap((parcel) => parcel.changes.map((change) => change.id))),
    }
  }
}

/** What waits in the browser, and what it had no room for, in the order made. */
const all = (kept: Parcel[], homeless: Parcel[] = []) => [...kept, ...homeless.filter((parcel) => !kept.some((other) => other.token === parcel.token))]
const nothing = async () => {}
