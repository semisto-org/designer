// What a step of the history did to the client's walk (relief/walk): a stop
// kept, taken away, moved among the others or written on. As for the ideas
// (ideaSteps.ts), it is kept with the steps of the land and can be done again
// either way. Pure, tested in test/frontend/map.

import type { WalkStop } from '../../relief/walk/types.ts'
import type { Direction } from './history.ts'

export type WalkStep =
  | { is: 'kept'; stop: WalkStop; at: number }
  | { is: 'removed'; stop: WalkStop; at: number }
  | { is: 'moved'; id: string; from: number; to: number }
  /** Only what changed of it, before and after. */
  | { is: 'edited'; id: string; from: Partial<WalkStop>; to: Partial<WalkStop> }

/** One request (Maps::ClientWalks::StopsController). */
export type WalkAct =
  | { do: 'keep'; stop: WalkStop; at: number }
  | { do: 'remove'; id: string }
  | { do: 'move'; id: string; at: number }
  | { do: 'edit'; id: string; stop: Partial<WalkStop> }

/** What to ask for a step to be done, or taken back. */
export function walkActOf(step: WalkStep, direction: Direction): WalkAct {
  const undoing = direction === 'undo'
  switch (step.is) {
    case 'kept': return undoing ? { do: 'remove', id: step.stop.id } : { do: 'keep', stop: step.stop, at: step.at }
    case 'removed': return undoing ? { do: 'keep', stop: step.stop, at: step.at } : { do: 'remove', id: step.stop.id }
    case 'moved': return { do: 'move', id: step.id, at: undoing ? step.from : step.to }
    case 'edited': return { do: 'edit', id: step.id, stop: undoing ? step.from : step.to }
  }
}

/** The stops once it is done, as the server will say them: they show at once. */
export function walked(stops: readonly WalkStop[], act: WalkAct): WalkStop[] {
  const list = [...stops]
  if (act.do === 'keep') {
    if (!list.some((stop) => stop.id === act.stop.id)) list.splice(Math.min(act.at, list.length), 0, act.stop)
    return list
  }
  const at = list.findIndex((stop) => stop.id === act.id)
  if (at < 0) return list
  if (act.do === 'edit') list[at] = { ...list[at], ...act.stop }
  else {
    const [stop] = list.splice(at, 1)
    if (act.do === 'move') list.splice(Math.min(act.at, list.length), 0, stop)
  }
  return list
}

/** What of a stop would change, before and after; null: nothing. */
export function editOf(stop: WalkStop, to: Partial<WalkStop>): Extract<WalkStep, { is: 'edited' }> | null {
  const keys = (Object.keys(to) as (keyof WalkStop)[]).filter((key) => JSON.stringify(stop[key]) !== JSON.stringify(to[key]))
  const only = (from: Partial<WalkStop>) => Object.fromEntries(keys.map((key) => [key, from[key]])) as Partial<WalkStop>
  return keys.length ? { is: 'edited', id: stop.id, from: only(stop), to: only(to) } : null
}
