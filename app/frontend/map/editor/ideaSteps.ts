// What a step of the history did to an idea itself (relief/ideas): another
// one begun, one thrown away or taken back, the one kept as the plan, a name.
// Written so that it can be kept and done again either way, as steps.ts does
// for the elements; what is asked of the server for it is `Ideas::Step`.
// Pure, tested in test/frontend/map.

import type { Direction } from './history.ts'

export type IdeaStep =
  /** `plan`: the idea made with it, to hold what there was before the first one. */
  | { is: 'begun'; id: number; from: number | null; plan: number | null }
  /** `retained`: it was the plan. */
  | { is: 'thrown'; id: number; retained?: boolean }
  /** Taken back from those that wait 30 days. */
  | { is: 'back'; id: number }
  | { is: 'kept'; id: number; was: number | null }
  | { is: 'named'; id: number; name: string; was: string }

/** One request (Ideas::Step). */
export type IdeaAct =
  | { do: 'begin'; from: number | null }
  | { do: 'throw'; id: number; plan?: number; own?: true }
  | { do: 'back'; id: number; plan?: number; retained?: true }
  | { do: 'keep'; id: number; was?: number }
  | { do: 'name'; id: number; name: string; was?: string }

/** What to ask for a step to be taken back or done again; null: there is nothing to go back to. */
export function actOf(step: IdeaStep, direction: Direction): IdeaAct | null {
  const undoing = direction === 'undo'
  const plan = step.is === 'begun' && step.plan != null ? { plan: step.plan } : {}
  switch (step.is) {
    // The very same idea comes back, with the elements it had: never another copy.
    case 'begun': return undoing ? { do: 'throw', id: step.id, ...plan, own: true } : { do: 'back', id: step.id, ...plan }
    case 'thrown': return undoing ? { do: 'back', id: step.id, ...(step.retained ? { retained: true } : {}) } : { do: 'throw', id: step.id }
    case 'back': return undoing ? { do: 'throw', id: step.id } : { do: 'back', id: step.id }
    // `was`: someone else may have kept another one, or renamed it, since. Theirs stays.
    case 'kept': return undoing ? (step.was == null ? null : { do: 'keep', id: step.was, was: step.id }) : { do: 'keep', id: step.id, ...(step.was == null ? {} : { was: step.was }) }
    case 'named': return undoing ? { do: 'name', id: step.id, name: step.was, was: step.name } : { do: 'name', id: step.id, name: step.name, was: step.was }
  }
}

/** The step that undoes one, as a step of its own: something else was done since. */
export function against(step: IdeaStep): IdeaStep | null {
  switch (step.is) {
    case 'begun': return { is: 'thrown', id: step.id }
    case 'thrown': return { is: 'back', id: step.id }
    case 'back': return { is: 'thrown', id: step.id }
    case 'kept': return step.was == null ? null : { is: 'kept', id: step.was, was: step.id }
    case 'named': return { is: 'named', id: step.id, name: step.was, was: step.name }
  }
}

/** What a step asks the first time it is done. */
export function firstAct(step: Exclude<IdeaStep, { is: 'begun' }>): IdeaAct {
  const act = actOf(step, 'redo')!
  // The person sees what they change: only « Annuler » has to look for what happened since.
  if (act.do === 'keep' || act.do === 'name') delete act.was
  return act
}
