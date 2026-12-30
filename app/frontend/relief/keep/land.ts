// What the page of the 3D view gives the keeper (keeper.ts) and what it gets
// back. Types only: the keeper itself is fetched with the hand that draws.

import type { MutableRefObject } from 'react'
import type { UndoHistory } from '../../map/editor/history.ts'
import type { Change } from '../../map/editor/steps.ts'
import type { MapFeature } from '@/types'
import type { Came } from './outbox.ts'
import type { GrowingPlantsData } from '../growth.ts'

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
  /** While two ideas are seen side by side (relief/ideas): what a gesture changes of what they share, it changes in this idea only. */
  apart: { current: ((changes: Change[], fresh: () => number) => Change[]) | null }
  /** While two ideas are seen side by side: what one holds goes into the other idea too, called `name`. */
  across: { current: { name: string; trace: (ids: readonly number[]) => void } | null }
}
