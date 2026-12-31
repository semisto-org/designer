// « La balade »: stops kept on the 3D view, given to a client. Two shapes: the
// stop as the team keeps it (ClientWalk#stops) and the frozen edition their
// client opens (ClientWalkEdition, Walks::Snapshot).

import type { MultiPolygon } from 'geojson'
import type { Season } from '../growth.ts'
import type { SharedView } from '../sharedView.ts'
import type { LandcoverClassData, TerrainGridData } from '@/types/relief'

export type WalkSun = { date: 'winter' | 'equinox' | 'summer'; minutes: number }

export type PublicStop = {
  id: string
  name: string
  sentence: string
  view: SharedView
  /** In years of the plan, as the years bar counts them. */
  year: number
  season: Season
  /** The land as it is, before anything of the project. */
  today: boolean
  /** The land as it is first, then the garden. */
  compare: boolean
  sun: WalkSun | null
}

/** The small picture is the composer's alone: a client never receives it. */
export type WalkStop = PublicStop & { picture: string | null }

/** What Walks::Snapshot froze, as it travels: what is null, false or empty was left out. */
export type WalkEdition = {
  format: number
  made_on: string
  terrain: Omit<TerrainGridData, 'version' | 'files' | 'stats' | 'sources' | 'fetchedAt'>
  exaggeration: number | null
  land: {
    boundary: MultiPolygon | null
    location: [number, number] | null
    timezone: string
    classes: Record<string, Omit<LandcoverClassData, 'label'>>
  }
  features: Array<{ type: 'Feature'; geometry: GeoJSON.Geometry; properties: { id: number; layer: string; kind: string } & Record<string, unknown> }>
  growth: { today: string; origin: string; plants: Bare[]; patches: Bare[]; hedges: Bare[] }
  stops: PublicStop[]
}
export type Bare = Record<string, unknown>
export type WalkFiles = Record<'grid' | 'surface' | 'landcover' | 'texture', string | null>

/** What a client wrote from this browser, and what the team answered to it (Walks::Said). No place: it was too far from the land. */
export type Said = { id: number; body: string; at: [number, number] | null; on: string; replies: { id: number; by: string; body: string; on: string; more: boolean }[] }

/** What a client answered at a place, as the team reads it on the land (Walks::Desk). */
export type WalkAnswer = {
  id: number
  body: string
  author: string
  at: string
  location: [number, number]
  stopId: string | null
  answered: boolean
  look: { taskId: number; done: boolean } | null
}

export type WalkLink = { guestId: number; name: string; path: string }

/** The walk for the person who composes it (Walks::Desk#as_json). */
export type WalkDesk = {
  stops: WalkStop[]
  max: number
  open: boolean
  shared: { at: string; changed: boolean } | null
  links: WalkLink[]
  guests: { id: number; name: string; email: string }[]
  suggestions: { name: string | null; email: string }[]
  answers: WalkAnswer[]
  idea: string | null
}
