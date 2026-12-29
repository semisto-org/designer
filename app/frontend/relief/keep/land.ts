// What the page of the 3D view gives the keeper (keeper.ts) and what it gets
// back. Types only: the keeper itself is fetched with the hand that draws.

import type { MutableRefObject } from 'react'
import type { UndoHistory } from '../../map/editor/history.ts'
import type { MapFeature } from '@/types'
import type { GrowingPlantsData } from '../growth.ts'

/** Lays over the server's list what is on its way to it. */
export type LandKeeper = {
  overlay: (known: MapFeature[]) => MapFeature[]
  grown: (plants: GrowingPlantsData, shown: readonly MapFeature[]) => GrowingPlantsData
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
}
