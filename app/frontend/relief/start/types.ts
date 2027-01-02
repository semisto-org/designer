// What the server says of the first relief of a place (Relief::FirstRelief)
// and what it gives the page of those who may start in 3D. Types only.

import type { TerrainGridData } from '@/types/relief'

export type FirstRelief = {
  status: 'pending' | 'running' | 'ready' | 'failed'
  startedAt: string | null
  /** The aerial photo comes before the heights, or never. */
  photo: 'coming' | 'there' | 'none' | null
  photoUrl: string | null
  error: string | null
  wide: boolean
  cellM: number | null
  /** How far apart the heights really are, where the source is coarser than the cells. */
  sourceM: number | null
  spanM: number | null
  grid: TerrainGridData | null
}

export type FirstReliefState = { available: boolean; providerLabel: string | null; hasPlace: boolean; relief: FirstRelief | null }

export type StartProps = {
  /** The region has a cadastre: a parcel can be touched. */
  parcels: boolean
  /** The outline as the server has it, in one word (Boundaries::Outline#seal). */
  seal: string
  /** Null once the map has its fine relief. */
  first: FirstReliefState | null
  buildingsUrl: string | null
  /** How far apart the heights are where the region only has a coarse relief (Europe): no precise figure of water there. */
  sourceM: number | null
}
