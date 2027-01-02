// « Annuler » / « Rétablir » of the map editor (⌘Z, ⌘⇧Z / Ctrl+Z, Ctrl+Y).
// Each change made through the editor records how to undo and redo itself;
// the editor wires the entries to the server (pages/maps/show.tsx), this
// file only keeps the order. Only types are imported, so node:test can load it.

import type { Geometry } from 'geojson'
import type { Change } from './steps.ts'
import type { IdeaStep } from './ideaSteps.ts'
import type { WalkStep } from './walkSteps.ts'

/** The outline of the land as it stands, and the numbers of the parcels it is made of. */
export type LandOutline = { boundary: Geometry | null; parcels: readonly string[] }
export type OutlineChange = { from: LandOutline; to: LandOutline }

export type UndoEntry = {
  /** What was done, as the toast says it: « la suppression de « Noyer » ». */
  label: string
  undo: () => Promise<void>
  redo: () => Promise<void>
  /** What it changed, element by element (steps.ts): a history that `replay`s works from it, and can be kept. */
  changes?: Change[]
  /** What it changed of the outline of the land, which is no element (relief/start). */
  outline?: OutlineChange
  /** What it did to an idea itself, begun, kept, named, thrown away (relief/ideas). */
  idea?: IdeaStep
  /** What it did to the walk given to a client (relief/walk). */
  walk?: WalkStep
  /** When it was done (ms). */
  at?: number
  /** Its own name among the steps, given when it is recorded. */
  token?: string
}

export type Direction = 'undo' | 'redo'
/** A step as it is kept in the browser. */
export type KeptStep = { label: string; at: number; token: string; changes?: Change[]; outline?: OutlineChange; idea?: IdeaStep; walk?: WalkStep }

/** A step that cannot be done any more, whatever the network: it leaves the list, and `message` says why. */
export class StepRefused extends Error {}
export type KeptHistory = { done: KeptStep[]; undone: KeptStep[] }

export type HistoryOptions = {
  /** How many steps back; the 3D view's has no end. */
  limit?: number
  /** Does the steps that say what they changed, instead of their own `undo` and `redo` (relief/keep). */
  replay?: (entry: UndoEntry, direction: Direction) => Promise<void>
  /** Does several of them at once, in the order given: a jump through the history is one gesture. */
  replayAll?: (entries: UndoEntry[], direction: Direction) => Promise<void>
  /** The list changed. */
  onChange?: () => void
}

export type HistoryShortcut = 'undo' | 'redo' | null

/** ⌘Z / Ctrl+Z undoes; ⌘⇧Z, Ctrl+Shift+Z and Ctrl+Y redo. */
export function historyShortcut(event: { key: string; code?: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): HistoryShortcut {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return null
  const key = event.key.toLowerCase()
  if (key === 'z' || event.code === 'KeyZ') return event.shiftKey ? 'redo' : 'undo'
  if ((key === 'y' || event.code === 'KeyY') && event.ctrlKey && !event.shiftKey) return 'redo'
  return null
}

/** Typing in a field keeps the browser's own undo of the text. */
export function isTextTarget(target: EventTarget | null): boolean {
  const element = target as { tagName?: string; isContentEditable?: boolean; type?: string } | null
  if (!element?.tagName) return false
  if (element.isContentEditable) return true
  const tag = element.tagName.toLowerCase()
  if (tag === 'textarea' || tag === 'select') return true
  return tag === 'input' && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(element.type ?? 'text')
}

let named = 0

export class UndoHistory {
  private done: UndoEntry[] = []
  private undone: UndoEntry[] = []
  private batch: UndoEntry[] | null = null
  private running_ = false

  private readonly limit: number
  replay: HistoryOptions['replay']
  replayAll: HistoryOptions['replayAll']
  onChange: HistoryOptions['onChange']
  /** Puts the outline of the land as a step says: given by the hand that draws it (relief/start). */
  redraw?: (to: LandOutline, from: LandOutline) => Promise<void>
  /** Does a step to an idea itself, either way: given by the keeper of the land (relief/keep). */
  remake?: (idea: IdeaStep, direction: Direction) => Promise<void>
  /** Does a step to the client's walk, either way: given by its strip (relief/walk). */
  rewalk?: (walk: WalkStep, direction: Direction) => Promise<void>

  constructor(options: number | HistoryOptions = {}) {
    const { limit = 100, replay, replayAll, onChange } = typeof options === 'number' ? { limit: options } : options
    this.limit = limit
    this.replay = replay
    this.replayAll = replayAll
    this.onChange = onChange
  }

  /** An undo or redo is on its way to the server. */
  get running() {
    return this.running_
  }

  get canUndo() {
    return this.done.length > 0
  }

  get canRedo() {
    return this.undone.length > 0
  }

  /** A new change: it can be undone, and what was undone can no longer be redone. */
  record(entry: UndoEntry) {
    if (this.batch) return void this.batch.push(entry)
    const at = Date.now()
    this.done.push({ at, token: `${at.toString(36)}-${++named}`, ...entry })
    if (this.done.length > this.limit) this.done.shift()
    this.undone = []
    this.onChange?.()
  }

  /** What was done, the first first, then what was undone and can be done again, the next first. */
  get list(): { done: readonly UndoEntry[]; undone: readonly UndoEntry[] } {
    return { done: this.done, undone: [...this.undone].reverse() }
  }

  /**
   * Every change recorded while `run` works is one step (« Tout accepter »,
   * moving several elements at once), undone last to first.
   */
  async group<T>(label: string, run: () => Promise<T>): Promise<T> {
    if (this.batch) return run()
    const entries: UndoEntry[] = []
    this.batch = entries
    try {
      return await run()
    } finally {
      this.batch = null
      if (entries.length === 1) this.record(entries[0])
      else if (entries.length > 1) {
        this.record({
          label,
          ...(entries.every((entry) => entry.changes) ? { changes: entries.flatMap((entry) => entry.changes!) } : {}),
          undo: async () => {
            for (const entry of [...entries].reverse()) await entry.undo()
          },
          redo: async () => {
            for (const entry of entries) await entry.redo()
          },
        })
      }
    }
  }

  /** Undo the last change; null when there is none (or one is still running). A failed step is dropped. */
  undo(): Promise<UndoEntry | null> {
    return this.step(this.done, this.undone, 'undo')
  }

  redo(): Promise<UndoEntry | null> {
    return this.step(this.undone, this.done, 'redo')
  }

  /** Several steps at once, back (a negative count) or forward: as far as they go. Says how many were done. */
  async go(count: number): Promise<number> {
    let steps = 0
    while (steps < Math.abs(count)) {
      const [from, to, direction] = count < 0 ? [this.done, this.undone, 'undo' as const] : [this.undone, this.done, 'redo' as const]
      const together = this.replayAll ? this.telling(from, Math.abs(count) - steps) : 0
      const done = together > 1 ? await this.several(from, to, direction, together) : Number(!!(await this.step(from, to, direction)))
      if (!done) break
      steps += done
    }
    return steps
  }

  /** How many of the next steps, up to `most`, say what they changed. */
  private telling(from: UndoEntry[], most: number): number {
    let n = 0
    while (n < most && from[from.length - 1 - n]?.changes) n++
    return n
  }

  private async several(from: UndoEntry[], to: UndoEntry[], direction: Direction, count: number): Promise<number> {
    if (this.running_) return 0
    const entries = from.splice(-count).reverse()
    this.running_ = true
    try {
      to.push(...entries)
      await this.replayAll!(entries, direction)
      return entries.length
    } finally {
      this.running_ = false
      this.onChange?.()
    }
  }

  clear() {
    this.done = []
    this.undone = []
    this.onChange?.()
  }

  /** What can be kept in the browser: the steps up to the first one that cannot be done again from what it changed. */
  kept(): KeptHistory {
    const keep = (steps: UndoEntry[]) => {
      let first = steps.length
      while (first > 0 && (steps[first - 1].changes || steps[first - 1].outline || steps[first - 1].idea || steps[first - 1].walk)) first--
      return steps.slice(first).map(({ label, at = 0, token = '', changes, outline, idea, walk }) => ({ label, at, token, ...(outline ? { outline } : idea ? { idea } : walk ? { walk } : { changes }) }))
    }
    return { done: keep(this.done), undone: keep(this.undone) }
  }

  /** Steps kept earlier, before those of this session. Only a history that replays can do them. */
  restore({ done, undone }: KeptHistory) {
    const entry = (step: KeptStep): UndoEntry => ({ ...step, undo: unknown, redo: unknown })
    this.done = [...done.map(entry), ...this.done]
    if (this.done.length === done.length) this.undone = undone.map(entry)
    this.onChange?.()
  }

  /**
   * Undoing or doing these again did not happen after all: they go back where
   * they were, unless something was done since. Says whether they did.
   */
  returned(tokens: readonly string[], direction: Direction): boolean {
    const [from, to] = direction === 'undo' ? [this.undone, this.done] : [this.done, this.undone]
    const last = from.slice(-tokens.length)
    if (last.length !== tokens.length || !last.every(({ token }) => tokens.includes(token!))) return false
    to.push(...from.splice(-tokens.length).reverse())
    this.onChange?.()
    return true
  }

  /** A step that did not happen after all leaves the list. */
  drop(token: string) {
    for (const steps of [this.done, this.undone]) {
      const i = steps.findIndex((step) => step.token === token)
      if (i >= 0) steps.splice(i, 1)
    }
    this.onChange?.()
  }

  /** Each step's changes rewritten (an element got its number, or its last values): null leaves the step out. */
  rewrite(change: (changes: Change[], entry: UndoEntry) => Change[] | null) {
    for (const steps of [this.done, this.undone]) {
      for (let i = steps.length - 1; i >= 0; i--) {
        const { changes } = steps[i]
        if (!changes) continue
        const next = change(changes, steps[i])
        if (next?.length) steps[i].changes = next
        else steps.splice(i, 1)
      }
    }
    this.onChange?.()
  }

  /** The outline of the land goes back as it was. */
  private async trace({ from, to }: OutlineChange, direction: Direction) {
    if (!this.redraw) return unknown()
    return direction === 'undo' ? this.redraw(from, to) : this.redraw(to, from)
  }

  private async step(from: UndoEntry[], to: UndoEntry[], direction: Direction) {
    if (this.running_) return null
    const entry = from.pop()
    if (!entry) return null
    this.running_ = true
    try {
      // Not reached (no network), the step waits where it is.
      const stays = (error: unknown) => { if (!(error instanceof StepRefused)) from.push(entry); throw error }
      if (entry.outline) await this.trace(entry.outline, direction).catch(stays)
      else if (entry.idea) await (this.remake?.(entry.idea, direction) ?? unknown()).catch(stays)
      else if (entry.walk) await (this.rewalk?.(entry.walk, direction) ?? unknown()).catch(stays)
      else if (entry.changes && this.replay) await this.replay(entry, direction)
      else await entry[direction]()
      to.push(entry)
      return entry
    } finally {
      this.running_ = false
      this.onChange?.()
    }
  }
}

const unknown = () => Promise.reject(new Error('This step is only known by what it changed'))
