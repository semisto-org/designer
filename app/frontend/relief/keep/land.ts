// What the page of the 3D view gives the keeper (keeper.ts) and what it gets
// back. Types only: the keeper itself is fetched with the hand that draws.

import type { MutableRefObject } from 'react'
import type { UndoHistory } from '../../map/editor/history.ts'
import type { IdeaStep } from '../../map/editor/ideaSteps.ts'
import type { Change } from '../../map/editor/steps.ts'
import type { MapFeature } from '@/types'
import type { IdeaDone } from './keeper.ts'
import type { Came } from './outbox.ts'
import type { GrowingPlantsData } from '../growth.ts'
import type { KnownIdeas } from '../ideas/known.ts'

/** Lays over the server's list what is on its way to it. */
export type LandKeeper = {
  overlay: (known: MapFeature[]) => MapFeature[]
  grown: (plants: GrowingPlantsData, shown: readonly MapFeature[]) => GrowingPlantsData
  /** One gesture done from elsewhere than the hand (carried from an idea to the other): its token. */
  do: (label: string, changes: Change[]) => string | null
  /** The number of an element the server does not know yet. */
  fresh: () => number
  /** What became of a gesture, once the server has it or it waits for the network. */
  came: (token: string) => Promise<Came>
  /** Nothing of what was done is still on its way, or nothing more can go now. */
  settled: () => Promise<void>
  /** Another idea begun from one; one kept, named, thrown away or taken back: a step of the history (its token) once the map has it. */
  begin: (from: number | null) => Promise<string>
  act: (step: Exclude<IdeaStep, { is: 'begun' }>) => Promise<string>
  /** « Annuler » on what was said of such a step. */
  takeBack: (token: string) => Promise<void>
  /** The element this one is in another idea, when it was copied from it here. */
  twinOf: (id: number) => number | undefined
  /** Something of this page is on its way: what the live channel says of it is not news. */
  busy: () => boolean
}

export type LandPage = {
  userId: number | null
  history: UndoHistory
  keeper: MutableRefObject<LandKeeper | null>
  known: (id: number) => MapFeature | undefined
  /** The server's news: elements it gave, elements it no longer has. */
  learnt: (features: MapFeature[], removed: number[]) => void
  /** What was laid over changed: the land is drawn again. */
  show: () => void
  /** The ideas of this place, kept up with what one does and what others do. */
  ideas: KnownIdeas
  /** A step to an idea was done, taken back or done again: what shows follows (relief/ideas). */
  acted: { current: ((done: IdeaDone) => void) | null }
  /** While two ideas are seen side by side (relief/ideas): what a gesture changes of what they share, it changes in this idea only. */
  apart: { current: ((changes: Change[], fresh: () => number) => Change[]) | null }
  /** While two ideas are seen side by side: what one holds goes into the other idea too, called `name`. */
  across: { current: { name: string; trace: (ids: readonly number[]) => void } | null }
}
