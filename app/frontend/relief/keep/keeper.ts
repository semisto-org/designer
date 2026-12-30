// The keeper of what is done on the land in 3D: every gesture is a step of the
// history and goes to the map through the outbox. It shows at once, « Annuler »
// takes it back whether the server has it or not, and both survive a reload.

import { folded, met, renamed as renamedIn, stateOf, straysOf, undone, type Change, type ElementState, type Strays } from '../../map/editor/steps.ts'
import type { Direction, UndoEntry, UndoHistory } from '../../map/editor/history.ts'
import type { MapFeature } from '@/types'
import { Outbox, ownCopy, stepsOf, type Answer, type Came, type Clash, type Op, type Parcel } from './outbox.ts'
import type { Shelf } from './shelf.ts'

export type KeeperPage = {
  known: (id: number) => MapFeature | undefined
  learnt: (features: MapFeature[], removed: number[]) => void
  /** The page draws these elements again, from `overlay`. */
  show: (ids: number[]) => void
  send: (token: string, ops: Op[]) => Promise<Answer>
  /** How a jump over so many steps is called: « 13 gestes ». */
  several?: (count: number) => string
  /** What a gesture changes, as the page wants it done (two ideas side by side: relief/ideas/apart.ts). */
  meant?: (changes: Change[]) => Change[]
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
  /** A jump through the history is on its way: how many steps. The next one waits for it. */
  going: number
}
/** What the answer to a question leaves behind it: how a step is called that no longer does it all, and the copy kept beside. */
export type Words = { except?: (label: string) => string; copy?: { label: string; name: string } }

/** Elements changed at once in a jump: past that it goes in several times (Arrangement::LIMIT, an element may take two lines). */
const AT_ONCE = 180
/** The worst first: what is said of a gesture sent in several times. */
const WORST: Came[] = ['refused', 'asked', 'waits', 'dropped', 'done']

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
  /** What becomes of the last undo, redo or jump. */
  private sent: Promise<Came>[] = []
  private words: Words = {}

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
      settled: (parcel, changes, ids, now) => this.settled(parcel, changes, ids, now),
      given: (parcel, dropped) => this.given(parcel, dropped),
    }, all(shelf.waiting(), carried.get(history)))
    for (const parcel of this.outbox.parcels) this.noteOrigins(parcel.changes)
    if (!read.has(history)) {
      read.add(history)
      history.restore(shelf.history())
    }
    history.replay = (entry, direction) => this.replay([entry], direction)
    history.replayAll = (entries, direction) => this.replay(entries, direction)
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
    this.history.replayAll = undefined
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
  do(label: string, asked: Change[], { readsEnds = false }: { readsEnds?: boolean } = {}): string | null {
    const changes = this.page.meant?.(asked) ?? asked
    if (!changes.length) return null
    const token = crypto.randomUUID()
    this.noteOrigins(changes)
    this.history.record({ label, changes, token, undo: nothing, redo: nothing })
    this.outbox.add({ token, of: token, done: 'do', label, changes, readsEnds })
    return token
  }

  /**
   * What the land says by itself of elements already on the map (their height,
   * read on the relief that has just come). It goes to the map like a gesture
   * and is no step: nobody did anything, so « Rétablir » keeps what it has,
   * and every step that speaks of them starts and ends at what they now are.
   * For elements that nothing else is on its way for (`held`).
   */
  remark(label: string, changes: Change[]) {
    if (!changes.length) return
    for (const change of changes) {
      if (change.is !== 'edited') continue
      const strays: Strays = new Map(Object.entries(change.to).map(([key, came]) => [key, { asked: change.from[key] ?? [], came }]))
      this.history.rewrite((was) => was.map((one) => (one.id === change.id ? met(met(one, 'from', strays), 'to', strays) : one)))
    }
    const token = crypto.randomUUID()
    this.outbox.add({ token, of: token, done: 'do', label, changes })
  }

  /** An element the server made by itself for a gesture of this page: a step like any other, on the map already. */
  made(label: string, feature: MapFeature) {
    this.page.learnt([feature], [])
    this.history.record({ label, changes: [{ is: 'made', id: feature.properties.id, state: stateOf(feature) }], token: crypto.randomUUID(), undo: nothing, redo: nothing })
  }

  step(direction: Direction): Promise<UndoEntry | null> {
    this.sent = []
    return this.history[direction]()
  }

  go(count: number): Promise<number> {
    this.sent = []
    return this.history.go(count)
  }

  /** What became of the last undo, redo or jump: known once the map answered, or could not. */
  async outcome(): Promise<Came> {
    const came = await Promise.all(this.sent)
    return WORST.find((one) => came.includes(one)) ?? 'done'
  }

  /** One step taken back or done again, or several at once: a jump is one gesture, however far it goes. */
  private async replay(entries: UndoEntry[], direction: Direction) {
    const against: Parcel['done'][] = direction === 'undo' ? ['do', 'redo'] : ['undo']
    const called = (tokens: string[]) => {
      const was = this.outbox.withdraw(tokens, against)
      // Never done, so nothing to undo: true to its word. Never undone, though the person asked: nothing changed.
      if (was) this.sent.push(Promise.resolve(was === 'waiting' || direction === 'undo' ? 'done' : 'dropped'))
      return !!was
    }
    if (called(entries.map((entry) => entry.token!))) return
    let going: UndoEntry[] = []
    let changes: Change[] = []
    const leave = () => {
      if (changes.length) this.send(going, direction, changes)
      going = []
      changes = []
    }
    for (const entry of entries) {
      if (entries.length > 1 && called([entry.token!])) continue
      const own = direction === 'undo' ? [...entry.changes!].reverse().map(undone) : entry.changes!
      const next = going.length ? inOrder(folded([...changes, ...own])) : own
      if (going.length && next.length > AT_ONCE) leave()
      changes = going.length ? next : own
      going.push(entry)
    }
    leave()
  }

  private send(entries: UndoEntry[], direction: Direction, changes: Change[]) {
    const token = crypto.randomUUID()
    const [first] = entries
    const several = entries.length > 1
    this.outbox.add({
      token, of: first.token!, done: direction, changes, label: several ? this.page.several?.(entries.length) ?? first.label : first.label,
      ...(several ? { through: entries.map((entry) => entry.token!) } : {}),
    })
    this.sent.push(this.outbox.came(token))
  }

  // ---- What came of it -------------------------------------------------------------------

  private settled(parcel: Parcel, changes: Change[], ids: ReadonlyMap<number, number>, now: ReadonlyMap<number, ElementState>) {
    ids.forEach((id, key) => {
      this.named.set(key, id)
      this.first.set(id, key)
    })
    const own = parcel.through ? null : parcel.done === 'undo' ? [...changes].reverse().map(undone) : changes
    this.history.rewrite((was, entry) => (own && entry.token === parcel.of ? own : ids.size ? was.map((change) => renamedIn(change, ids)) : was))
    if (!parcel.through) return
    // A jump keeps its steps as they were: only where it stopped does what the server worked out by itself count.
    for (const [id, state] of now) {
      const strays = straysOf(changes.filter((change) => change.id === id), state)
      if (strays.size) this.meet(parcel, id, strays, ['to', 'from'])
    }
  }

  /**
   * The person kept someone else's work: the step no longer does what it leaves
   * alone, and goes from the list when nothing else is left of it. The steps on
   * either side start and end where the element now stands.
   */
  private given(parcel: Parcel, dropped: Change[] | null) {
    const steps = stepsOf(parcel)
    if (!dropped) {
      // Never undone, never done again: the list says where the map stands.
      if (parcel.done !== 'do' && this.history.returned(steps, parcel.done)) return
      return this.history.rewrite((was, entry) => (steps.includes(entry.token!) ? null : was))
    }
    const undoing = parcel.done === 'undo'
    for (const change of dropped) {
      if (change.is !== 'edited') continue
      const strays: Strays = new Map(Object.entries(change.to).map(([key, asked]) => [key, { asked, came: change.from[key] ?? [] }]))
      this.meet(parcel, change.id, strays, undoing ? ['to'] : ['from'])
    }
    const gone = new Set(dropped.map((change) => change.id))
    this.history.rewrite((was, entry) => {
      if (!steps.includes(entry.token!)) return was
      const left = was.filter((change) => !gone.has(change.id))
      if (left.length && left.length < was.length && this.words.except) entry.label = this.words.except(entry.label)
      return left
    })
    if (this.words.except && !parcel.through) parcel.label = this.words.except(parcel.label)
  }

  /** The step before where a gesture stopped in the history ends (`to`), and the one after starts (`from`), at what came of the element. */
  private meet(parcel: Parcel, id: number, strays: Strays, sides: Array<'to' | 'from'>) {
    const steps = stepsOf(parcel)
    const { done, undone: later } = this.history.list
    const all = [...done, ...later]
    const own = all.flatMap((entry, i) => (steps.includes(entry.token!) ? [i] : []))
    if (!own.length) return
    const at = parcel.done === 'undo' ? own[0] : own[own.length - 1] + 1
    const speaks = (entry: UndoEntry) => !!entry.changes?.some((change) => change.id === id)
    const before = sides.includes('to') ? all.slice(0, at).filter(speaks).pop() : undefined
    const after = sides.includes('from') ? all.slice(at).find(speaks) : undefined
    this.history.rewrite((was, entry) => {
      const side = entry === before ? 'to' : entry === after ? 'from' : null
      return side ? was.map((change) => (change.id === id ? met(change, side, strays) : change)) : was
    })
  }

  /** `both`: theirs stays, and one's own version stands beside it: another element, with a name of its own and its own step. */
  settle(token: string, id: number, choice: 'mine' | 'theirs' | 'both', words: Words = {}) {
    const parcel = this.outbox.parcels.find((one) => one.token === token)
    if (!parcel) return
    const own = parcel.whole[id]
    const { label } = parcel
    this.words = words
    this.outbox.settle(token, id, choice === 'both' ? 'theirs' : choice)
    this.words = {}
    if (choice === 'both' && own) {
      const { copy } = words
      this.do(copy?.label ?? label, [{ is: 'made', id: this.fresh(), state: { ...ownCopy(own), ...(copy ? { name: copy.name } : {}) }, making: { copyOf: id } }])
    }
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
      going: this.outbox.stalled ? 0 : parcels.reduce((sum, { through, state }) => sum + (through && (state === 'waiting' || state === 'sending') ? through.length : 0), 0),
    }
  }
}

/** What waits in the browser, and what it had no room for, in the order made. */
const all = (kept: Parcel[], homeless: Parcel[] = []) => [...kept, ...homeless.filter((parcel) => !kept.some((other) => other.token === parcel.token))]
const nothing = async () => {}
/** What a jump brings back comes first: another change of it may need it there. What it takes away goes last. */
const ORDER = { made: 0, edited: 1, taken: 2 }
const inOrder = (changes: Change[]) => [...changes].sort((a, b) => ORDER[a.is] - ORDER[b.is])
