// What the hand changed on the land, on its way to the map: one gesture after
// the other, in the order made. Each shows at once (`overlay`) and stays, kept
// in the browser, until the server has it: the network may go, the page may be
// loaded again. A gesture has a token of its own, so that sent twice it is done
// once (Arrangement). When someone changed the same thing meanwhile, their work
// stays and the person is asked, on the spot; what has nothing to do with it
// goes on. Pure, tested in test/frontend/relief.

import type { MapFeature } from '@/types'
import { edited, featureOf, laid, patchOf, renamed, same, stateOf, type Change, type ElementState } from '../../map/editor/steps.ts'

export type Done = 'do' | 'undo' | 'redo'

export type Clash = {
  id: number
  /** `changed`: someone gave it another place, another name… `gone`: it is no longer on the map. */
  reason: 'changed' | 'gone'
  /** What both changed: « geometry », « properties.depth_m ». */
  keys: string[]
  by: string | null
  /** The person themselves, elsewhere: the map, a phone, their AI's draft accepted. */
  own: boolean
}

export type Parcel = {
  token: string
  /** The step of the history it does, takes back or does again. */
  of: string
  done: Done
  label: string
  at: number
  changes: Change[]
  /** The whole element as the gesture left it, for those that may have to be brought back. */
  whole: Record<number, ElementState>
  /** The elements as they were when it was sent: the server works some values out by itself, and they go back with it. */
  left?: Record<number, { state: ElementState; lock: number }>
  /** The ends of a line are read again where it now lies, instead of staying tied to what it names. */
  readsEnds: boolean
  state: 'waiting' | 'sending' | 'asked' | 'refused'
  tries: number
  /** Settled by the person: their own change goes over the other one. */
  mine: number[]
  /** Who changed what it clashes with, as the server said. */
  who: Record<number, { by: string | null; own: boolean }>
  clashes: Clash[]
  message: string | null
}

/** One line of the request (Arrangement). */
export type Op =
  | { op: 'save'; id: number; lock_version?: number; feature: Partial<ElementState>; keep_links: boolean }
  | { op: 'create'; key: string; feature: ElementState; keep_links: boolean; copy_of?: number; items?: unknown[] }
  | { op: 'trash'; id: number; lock_version?: number }
  | { op: 'restore'; id: number }

export type Answer =
  | { is: 'done'; features: MapFeature[]; removed: number[]; keys: Record<string, number> }
  | { is: 'conflict'; conflicts: Array<{ id: number; reason: 'changed' | 'gone'; feature: MapFeature | null; by: string | null; own: boolean }> }
  | { is: 'refused'; message: string }
  /** No network, a server that restarts, a session to open again: it will go later. */
  | { is: 'lost' }

export type OutboxHost = {
  /** An element as the server last gave it. */
  known: (id: number) => MapFeature | undefined
  /** News of the server: the page's own list follows, then shows (`overlay`). */
  learnt: (features: MapFeature[], removed: number[]) => void
  send: (token: string, ops: Op[]) => Promise<Answer>
  online: () => boolean
  /** A number for an element the server does not know yet, below zero. */
  fresh: () => number
  keep: (parcel: Parcel) => void
  forget: (token: string) => void
  /** What shows changed: these elements. */
  shown: (ids: number[]) => void
  /** The server has it: what it really changed, and the numbers its new elements were given. */
  settled: (parcel: Parcel, changes: Change[], ids: ReadonlyMap<number, number>) => void
  /** The person kept someone else's work, or gave up a gesture the server refuses. */
  given: (parcel: Parcel, ids: number[] | null) => void
}

const RETRY_MS = [2000, 4000, 8000, 15_000, 30_000]
/** Someone changes the element at the very moment it is sent: tried again this often before asking. */
const REBASES = 6

const idsOf = (parcel: Parcel) => parcel.changes.map((change) => change.id)

export class Outbox {
  parcels: Parcel[] = []
  private readonly host: OutboxHost
  private running = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private stalls = 0
  private idle: Array<() => void> = []
  private closed = false
  /** Each element as this person's last gesture left it on the server. */
  private readonly left = new Map<number, ElementState>()

  constructor(host: OutboxHost, kept: Parcel[] = []) {
    this.host = host
    this.parcels = kept.map((parcel) => ({ ...parcel, state: parcel.state === 'sending' ? 'waiting' : parcel.state })).sort((a, b) => a.at - b.at)
  }

  /** Not on the server yet. */
  get size(): number { return this.parcels.length }
  /** The last try did not get through. */
  get stalled(): boolean { return this.stalls > 0 || !this.host.online() }
  get sending(): boolean { return this.running }

  add(parcel: Pick<Parcel, 'token' | 'of' | 'done' | 'label' | 'changes'> & Partial<Parcel>) {
    const full: Parcel = { at: Date.now(), readsEnds: false, state: 'waiting', tries: 0, mine: [], who: {}, clashes: [], message: null, ...parcel, whole: parcel.whole ?? this.wholeOf(parcel.changes) }
    // Two gestures in the same millisecond keep their order across a reload.
    const last = this.parcels[this.parcels.length - 1]
    if (last && full.at <= last.at) full.at = last.at + 0.001
    this.parcels.push(full)
    this.host.keep(full)
    this.host.shown(idsOf(full))
    void this.pump()
  }

  /** A step taken back before it was ever sent: nothing to send at all. True when it was so. */
  withdraw(of: string, done: Done[]): boolean {
    const parcel = this.parcels.filter((one) => one.of === of).pop()
    if (!parcel || !done.includes(parcel.done) || parcel.state !== 'waiting' || parcel.tries > 0) return false
    this.out(parcel)
    this.host.shown(idsOf(parcel))
    return true
  }

  // ---- What shows ------------------------------------------------------------------

  /** The elements as the person left them: the server's list, with what is on its way laid over it. */
  overlay(list: readonly MapFeature[]): MapFeature[] {
    if (!this.parcels.length) return list as MapFeature[]
    const byId = new Map(list.map((feature) => [feature.properties.id, feature]))
    for (const parcel of this.parcels) {
      const asked = new Set(parcel.clashes.map((clash) => clash.id))
      for (const change of parcel.changes) {
        // Theirs shows until the person has chosen.
        if (asked.has(change.id)) continue
        const now = byId.get(change.id)
        if (change.is === 'taken') byId.delete(change.id)
        else if (change.is === 'made') byId.set(change.id, now ?? featureOf(change.state, change.id))
        else if (now) byId.set(change.id, featureOf(laid(stateOf(now), change, true).state, change.id, now))
      }
    }
    return [...byId.values()]
  }

  /** Whether an element waits for the network. */
  holds(id: number): boolean { return this.parcels.some((parcel) => idsOf(parcel).includes(id)) }

  private wholeOf(changes: readonly Change[]): Record<number, ElementState> {
    const shown = new Map(this.overlayOf(changes.map((change) => change.id)).map((feature) => [feature.properties.id, feature]))
    const whole: Record<number, ElementState> = {}
    for (const change of changes) {
      const now = shown.get(change.id)
      if (change.is === 'edited' && now) whole[change.id] = laid(stateOf(now), change, true).state
    }
    return whole
  }

  private overlayOf(ids: readonly number[]): MapFeature[] {
    return this.overlay(ids.flatMap((id) => this.host.known(id) ?? []))
  }

  // ---- Sending ---------------------------------------------------------------------

  /** Now, without waiting for the next try: the network is back, or the person asks. */
  again() {
    this.stalls = 0
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    void this.pump()
  }

  /** Once nothing is on its way any more (what waits for the network or for an answer stays). */
  settled(): Promise<void> { return this.running ? new Promise((resolve) => this.idle.push(resolve)) : Promise.resolve() }

  close() {
    this.closed = true
    if (this.timer) clearTimeout(this.timer)
  }

  private async pump() {
    if (this.running || this.closed || this.timer || !this.host.online()) return
    this.running = true
    let rebases = 0
    for (;;) {
      const parcel = this.next()
      if (!parcel || this.closed) break
      const { ops, clashes } = this.plan(parcel)
      const told = clashes.every((clash) => parcel.who[clash.id])
      if (clashes.length && told) { this.ask(parcel, clashes); continue }
      // Done already, and only its answer was lost: the land says what came of it.
      if (!ops.length) { this.arrive(parcel, idsOf(parcel).flatMap((id) => (this.echoed(parcel, id) ? this.host.known(id)! : [])), [], {}); continue }
      for (const id of idsOf(parcel)) {
        const now = this.host.known(id)
        if (now && !this.echoed(parcel, id)) (parcel.left ??= {})[id] = { state: stateOf(now), lock: now.properties.lockVersion }
      }
      parcel.state = 'sending'
      parcel.tries++
      this.host.keep(parcel)
      this.host.shown([])
      const answer = await this.host.send(parcel.token, ops)
      if (!this.parcels.includes(parcel)) continue
      parcel.state = 'waiting'
      if (answer.is === 'done') {
        rebases = 0
        this.stalls = 0
        this.arrive(parcel, answer.features, answer.removed, answer.keys)
      } else if (answer.is === 'conflict') {
        for (const { id, by, own } of answer.conflicts) parcel.who[id] = { by, own }
        this.forGood(parcel, answer.conflicts.flatMap((c) => (c.reason === 'gone' ? [c.id] : [])))
        this.host.learnt(answer.conflicts.flatMap((c) => c.feature ?? []), answer.conflicts.filter((c) => !c.feature).map((c) => c.id))
        // Something else changed on it: the gesture is laid on what is there now, and goes.
        if (++rebases > REBASES) { this.stall(); break }
      } else if (answer.is === 'refused') {
        parcel.state = 'refused'
        parcel.message = answer.message
        this.host.keep(parcel)
        this.host.shown(idsOf(parcel))
      } else {
        this.host.keep(parcel)
        this.stall()
        break
      }
    }
    this.running = false
    this.host.shown([])
    for (const resolve of this.idle.splice(0)) resolve()
  }

  /** The element is one save further than when the gesture left: the server's echo can come before its answer. */
  private echoed(parcel: Parcel, id: number): boolean {
    const left = parcel.left?.[id]
    return !!left && this.host.known(id)?.properties.lockVersion === left.lock + 1 && parcel.changes.every((change) => {
      if (change.id !== id) return true
      const { moved, clashes } = change.is === 'edited' ? laid(stateOf(this.host.known(id)!), change) : { moved: true, clashes: [] }
      return !moved && !clashes.length
    })
  }

  /** What the bin no longer has either cannot be brought back: it is made anew, as it was. */
  private forGood(parcel: Parcel, gone: readonly number[]) {
    parcel.changes = parcel.changes.map((change) => {
      if (!gone.includes(change.id) || change.is === 'taken' || (change.is === 'edited' && !parcel.mine.includes(change.id))) return change
      return { is: 'made', id: this.host.fresh(), state: ownCopy(change.is === 'made' ? change.state : parcel.whole[change.id]) }
    })
  }

  private stall() {
    const wait = RETRY_MS[Math.min(this.stalls, RETRY_MS.length - 1)]
    this.stalls++
    this.timer = setTimeout(() => { this.timer = null; void this.pump() }, wait)
  }

  /** The first that can go: nothing before it, still waiting for an answer, speaks of the same elements. */
  private next(): Parcel | null {
    const held = new Set<number>()
    for (const parcel of this.parcels) {
      const ids = [...idsOf(parcel), ...parcel.changes.flatMap((change) => (change.is === 'made' && change.making?.copyOf != null ? [change.making.copyOf] : []))]
      if (parcel.state === 'waiting' && !ids.some((id) => held.has(id))) return parcel
      for (const id of ids) held.add(id)
    }
    return null
  }

  private plan(parcel: Parcel): { ops: Op[]; clashes: Clash[] } {
    const ops: Op[] = []
    const clashes: Clash[] = []
    const keep_links = !parcel.readsEnds
    for (const change of parcel.changes) {
      const { id } = change
      const mine = parcel.mine.includes(id)
      const now = this.host.known(id)
      const clash = (reason: Clash['reason'], keys: string[] = []) => clashes.push({ id, reason, keys, ...(parcel.who[id] ?? { by: null, own: false }) })
      if (change.is === 'made') {
        if (id > 0) { if (!now) ops.push({ op: 'restore', id }) } else {
          ops.push({
            op: 'create', key: String(id), feature: change.state, keep_links,
            ...(change.making?.copyOf != null ? { copy_of: change.making.copyOf } : {}), ...(change.making?.items ? { items: change.making.items } : {}),
          })
        }
        continue
      }
      if (!now) {
        // Already taken away: nothing left to do.
        if (change.is === 'taken') continue
        if (mine) {
          ops.push({ op: 'restore', id }, { op: 'save', id, feature: parcel.whole[id], keep_links: true })
          continue
        }
        clash('gone')
        // A version it never had: only to be told who, or that it is there after all.
        ops.push({ op: 'save', id, lock_version: -1, feature: {}, keep_links })
        continue
      }
      const state = stateOf(now)
      const { lockVersion } = now.properties
      if (change.is === 'taken') {
        // Someone worked on it since: it is not thrown away with their work.
        const own = this.left.get(id)
        const since = mine || (own && same(own, state)) ? null : edited(id, change.state, state)
        if (since) clash('changed', Object.keys(since.to))
        // An older version than any: only to be told who.
        ops.push({ op: 'trash', id, lock_version: since ? lockVersion - 1 : lockVersion })
        continue
      }
      const laying = laid(state, change, mine)
      if (laying.clashes.length) {
        clash('changed', laying.clashes)
        ops.push({ op: 'save', id, lock_version: lockVersion - 1, feature: { name: state.name }, keep_links })
      } else if (laying.moved) {
        ops.push({ op: 'save', id, lock_version: lockVersion, feature: patchOf(state, laying.state), keep_links })
      }
    }
    return { ops, clashes }
  }

  private arrive(parcel: Parcel, features: MapFeature[], removed: number[], keys: Record<string, number>) {
    const ids = new Map(Object.entries(keys).map(([key, id]) => [Number(key), id]))
    const given = new Map(features.map((feature) => [feature.properties.id, feature]))
    for (const [id, feature] of given) this.left.set(id, stateOf(feature))
    // What it really changed: the server works some values out by itself (a pond's depth of soil, a plant's number).
    const changes = parcel.changes.map((asked) => {
      const change = renamed(asked, ids)
      const after = given.get(change.id)
      if (!after) return change
      if (change.is === 'made') return { ...change, state: stateOf(after) }
      const before = parcel.left?.[change.id]
      return (change.is === 'edited' && before && edited(change.id, before.state, stateOf(after))) || change
    })
    this.parcels = this.parcels.filter((other) => other !== parcel)
    this.host.forget(parcel.token)
    if (ids.size) this.rename(ids)
    this.host.settled(parcel, changes, ids)
    this.host.learnt(features, removed)
  }

  private rename(ids: ReadonlyMap<number, number>) {
    for (const parcel of this.parcels) {
      if (!parcel.changes.some((change) => JSON.stringify(change) !== JSON.stringify(renamed(change, ids)))) continue
      parcel.changes = parcel.changes.map((change) => renamed(change, ids))
      parcel.whole = Object.fromEntries(Object.entries(parcel.whole).map(([id, state]) => [ids.get(Number(id)) ?? id, state]))
      this.host.keep(parcel)
    }
  }

  // ---- Settled by the person ---------------------------------------------------------

  private ask(parcel: Parcel, clashes: Clash[]) {
    parcel.state = 'asked'
    parcel.clashes = clashes
    this.host.keep(parcel)
    this.host.shown(idsOf(parcel))
  }

  /**
   * `mine`: the gesture goes over what someone else did. `theirs`: their work
   * stays, the gesture leaves this element alone. `both`: theirs stays, and
   * the person's own version stands beside it as an element of its own (`as`).
   */
  settle(token: string, id: number, choice: 'mine' | 'theirs' | 'both', as?: number) {
    const parcel = this.parcels.find((p) => p.token === token)
    if (!parcel) return
    if (choice === 'mine') parcel.mine.push(id)
    else {
      const state = parcel.whole[id]
      parcel.changes = parcel.changes.flatMap((change): Change[] => (change.id !== id ? [change] : choice === 'both' && state && as != null ? [{ is: 'made', id: as, state: ownCopy(state) }] : []))
      if (choice === 'theirs') this.host.given(parcel, [id])
    }
    parcel.clashes = parcel.clashes.filter((clash) => clash.id !== id)
    parcel.state = parcel.clashes.length ? 'asked' : 'waiting'
    if (!parcel.changes.length) this.out(parcel)
    else this.host.keep(parcel)
    this.host.shown([id, ...(as != null ? [as] : [])])
    void this.pump()
  }

  /** What the server refused: tried again as it is, or given up with all that was made on top of it. */
  retry(token: string) {
    const parcel = this.parcels.find((p) => p.token === token)
    if (!parcel) return
    parcel.state = 'waiting'
    parcel.message = null
    this.again()
  }

  giveUp(token: string) {
    const parcel = this.parcels.find((p) => p.token === token)
    if (!parcel) return
    const lost = new Set(parcel.changes.flatMap((change) => (change.is === 'made' && change.id < 0 ? [change.id] : [])))
    const touched = new Set(idsOf(parcel))
    this.out(parcel)
    this.host.given(parcel, null)
    // An element that was never made cannot be moved nor taken away.
    for (const other of [...this.parcels]) {
      const kept = other.changes.filter((change) => !lost.has(change.id))
      if (kept.length === other.changes.length) continue
      idsOf(other).forEach((id) => touched.add(id))
      other.changes = kept
      this.host.given(other, [...lost])
      if (kept.length) this.host.keep(other)
      else this.out(other)
    }
    this.host.shown([...touched])
    void this.pump()
  }

  private out(parcel: Parcel) {
    this.parcels = this.parcels.filter((other) => other !== parcel)
    this.host.forget(parcel.token)
  }
}

/** The person's version beside someone else's: another element, its number is given by the server. */
function ownCopy(state: ElementState): ElementState {
  const { number: _number, ...properties } = state.properties
  return { ...state, properties }
}

