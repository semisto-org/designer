// The walk one composes, as this page knows it: a change shows at once, goes
// to the map one after the other, and the map's answer then says what is.
// Pure but for `ask` (test/frontend/relief).

import { walked, type WalkAct } from '../../map/editor/walkSteps.ts'
import type { WalkDesk } from './types.ts'

export type Asked = { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; path: string; body?: unknown }
export type Ask = (asked: Asked) => Promise<WalkDesk>

/** What is asked of the map for an act, under `/maps/:id/client_walk`. */
export function requestOf(act: WalkAct): Asked {
  switch (act.do) {
    case 'keep': return { method: 'POST', path: '/stops', body: { stop: act.stop, at: act.at } }
    case 'edit': return { method: 'PATCH', path: `/stops/${act.id}`, body: { stop: act.stop } }
    case 'move': return { method: 'PATCH', path: `/stops/${act.id}`, body: { at: act.at } }
    case 'remove': return { method: 'DELETE', path: `/stops/${act.id}` }
  }
}

export class WalkBook {
  private readonly ask: Ask
  private shown: WalkDesk | null = null
  /** What the map last said. */
  private known: WalkDesk | null = null
  private queue: Promise<unknown> = Promise.resolve()
  /** Acts on their way, the first asked first. */
  private going: WalkAct[] = []
  private readonly listeners = new Set<() => void>()

  constructor(ask: Ask) { this.ask = ask }

  get = () => this.shown
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** What the map says of the walk: its answer to anything that touches it. */
  learn(desk: WalkDesk) {
    this.known = desk
    this.lay()
  }

  load(): Promise<void> { return this.ask({ method: 'GET', path: '' }).then((desk) => this.learn(desk)) }

  /** Rejects with what the map answered; the walk is then as the map has it. */
  async act(act: WalkAct): Promise<void> {
    this.going.push(act)
    this.lay()
    const run = this.queue.then(() => this.ask(requestOf(act)))
    this.queue = run.catch(() => {})
    try {
      this.known = await run
    } finally {
      this.going = this.going.filter((one) => one !== act)
      this.lay()
    }
  }

  private lay() {
    this.shown = this.known && { ...this.known, stops: this.going.reduce(walked, this.known.stops) }
    for (const listener of this.listeners) listener()
  }
}
