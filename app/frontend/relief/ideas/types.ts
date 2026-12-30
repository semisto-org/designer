import type { RefObject } from 'react'
import type { MapFeature } from '@/types'
import type { ReliefController, SunDate, SunMode } from '@/relief/controller'
import type { GrowingPlantsData } from '@/relief/growth'
import type { LandPage } from '@/relief/keep/land'
import type { OverlayFeature } from '@/relief/overlay'
import type { StrokeHandHandle } from '@/relief/stroke/StrokeHand'

/** The two halves of the picture: left and right, or one above the other on a page held upright. */
export type Half = 'first' | 'second'
export const across = (half: Half): Half => (half === 'first' ? 'second' : 'first')

/** What stands on the land in one idea: what is there already, what both share, and its own. */
export type IdeaLand = { features: OverlayFeature[]; growing: GrowingPlantsData }

export type IdeaActs = {
  /** The elements, their plants and the ideas, as the server has them now. */
  reload: () => Promise<void>
  /** The sun at its highest on the longest or the shortest day; null: put out. */
  noon: (date: Extract<SunDate, 'summer' | 'winter'> | null) => void
  /** Cards closed, tools down, the project on the land. */
  clear: () => void
  /** The year, the season and the light as they are now; the function returned puts them back. */
  keepSky: () => () => void
}

export type IdeasProps = {
  map: { id: number; name: string }
  controller: RefObject<ReliefController | null>
  hand: RefObject<StrokeHandHandle | null>
  land: LandPage
  landOf: RefObject<(id: number | null) => IdeaLand>
  /** Every element of the map, whatever its idea. */
  elements: MapFeature[]
  growing: GrowingPlantsData
  growth: { target: number; set: (year: number) => void }
  /** The year of the plan one is in, and the day its first year begins. */
  today: number
  origin: string
  sun: { mode: SunMode; date: SunDate; minutes: number }
  walking: boolean
  touch: boolean
  /** Whether the tab can be pulled now: no other tool holds the page. */
  free: boolean
  /** The half the idea one works on has; null: one idea has the whole picture. */
  half: Half | null
  onHalf: (half: Half | null) => void
  acts: IdeaActs
  /** Elements the server just made. */
  onFeatures: (features: MapFeature[]) => void
}
