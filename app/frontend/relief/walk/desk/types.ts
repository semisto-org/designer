import type { RefObject } from 'react'
import type { ReliefController } from '@/relief/controller'
import type { LandPage } from '@/relief/keep/land'
import type { MapFeature } from '@/types'
import type { PublicStop } from '../types.ts'

/** What of a stop is where one looks from, and when. */
export type Sight = Pick<PublicStop, 'view' | 'year' | 'season' | 'today' | 'sun'>

/** What the page of the 3D view does for the walk. */
export type WalkActs = {
  /** Where one is now; null on foot or at the wheel. */
  sight: () => Sight | null
  /** The year, the season and the light of a stop: the eye goes there by itself. */
  dress: (stop: Sight) => void
  /** The land as it is, or the garden. */
  show: (today: boolean) => void
  /** How many times the heights are raised. */
  heights: () => number
}

export type WalkProps = {
  map: { id: number; name: string }
  controller: RefObject<ReliefController | null>
  land: LandPage
  elements: MapFeature[]
  /** What an element is: its species, else its kind. Never the name the team gave it, which a client was not meant to read. */
  whatIs: (id: number) => string | null
  /** The map has a project beside the land as it is: a stop can show both. */
  project: boolean
  /** One looks at another idea than the one that is kept: the client will not see it. */
  aside: boolean
  acts: WalkActs
  open: boolean
  onOpen: (open: boolean) => void
  /** Nothing else of the page holds the hand. */
  free: boolean
}
