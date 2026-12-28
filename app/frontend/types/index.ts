import type { Feature, FeatureCollection, Geometry, MultiPolygon } from 'geojson'

export type FlashData = {
  notice?: string
  alert?: string
}

export type CurrentUser = {
  id: number
  name: string
  email: string
  avatarUrl: string | null
  admin: boolean
  /** Accepts or merges the species people propose to the plant catalogue. */
  catalogueReviewer: boolean
  /** Has closed the editor's « carnet de route » once (it no longer opens by itself). */
  tourSeen?: boolean
  /** Designs their own place or for clients (welcome page); null until chosen. */
  accountKind?: 'individual' | 'professional' | null
  /** « Messages » shows in the My Bar and the discussion's switcher (Collab::Rooms). */
  messages?: boolean
  /** My Semisto's Messagerie, for a hub's member who follows everything there. */
  messagesUrl?: string | null
  /** « Mes heures » shows in the avatar menu. */
  timeEntries?: boolean
  /** « Situation financière » shows in the avatar menu. */
  financialOverview?: boolean
}

export type OtherAccount = { sessionId: number; name: string; email: string; avatarUrl: string | null }

export type EntitlementsData = {
  plan: 'free' | 'yearly' | 'atelier' | 'bureau'
  maxMaps: number
  pdfExport: boolean
  analyses: boolean
  aiDrafts: boolean
  /** « Mettre en image » on photos. */
  renderings: boolean
  offers: boolean
  /** The client deliverable (« Livrable client »), Pro and Team. */
  deliverables?: boolean
  /** The live discussion of a map (Home, Pro, Team). */
  discussion?: boolean
  /** « Messages », every discussion on one page (Pro, Team). */
  messages?: boolean
}

export type SharedProps = {
  /** The interface language (Localized) and the ones LanguageSwitch offers. */
  locale: string
  locales: string[]
  currentUser: CurrentUser | null
  entitlements: EntitlementsData | null
  /** An admin is signed in as this user (« Se connecter en tant que »). */
  impersonation: import('./admin').ImpersonationData | null
  /** Other accounts signed in on this browser (« Changer de compte »). */
  otherAccounts?: OtherAccount[]
  /** Signed in: entries of « Nouveautés » not seen yet. */
  releaseNotes: import('./releaseNotes').ReleaseNotesStatus | null
  /** Sentry Session Replay during the beta (SessionReplayConsent): ask the question, record, finish the session, or nothing. */
  sessionReplay: ReplayState
  env: { googleSignIn: boolean; appleSignIn: boolean; billing: boolean; plantnet: boolean; planPrices: { yearly: number; atelier: number }; replaySessions: number }
}

export type ReplayState = 'ask' | 'record' | 'keep' | 'off'

export type LngLat = [number, number]
export type BBox = [number, number, number, number]

export type RegionData = {
  id: number
  key: string
  name: string
  center: LngLat | null
  bounds: BBox | null
  defaultZoom: number
}

/** How to read a data layer (seeded in db/seeds/layer_legends.yml). */
export type LayerLegendData = {
  /** A continuous scale: colours from low to high, labels evenly spaced under it. */
  gradient?: { colors: string[]; labels: string[] }
  /** Classes, with optional headings between them. */
  items?: LayerLegendItem[]
  /** One sentence on how to read the layer. */
  note?: string
}

export type LayerLegendItem =
  | { heading: string }
  | { label: string; color: string; stroke?: string; shape?: 'fill' | 'line' | 'dashed' | 'outline' | 'hatch' | 'split' | 'point' }

export type RegionLayerData = {
  id: number
  key: string
  name: string
  group: string | null
  category: 'base' | 'overlay'
  kind: 'wms' | 'xyz' | 'arcgis_rest' | 'style'
  layers: string | null
  attribution: string | null
  opacity: number
  legend?: LayerLegendData | null
  /** An upstream legend image, when the layer has no legend of its own. */
  legendUrl: string | null
  minZoom: number | null
  maxZoom: number | null
  identifiable: boolean
  proxied: boolean
  url: string | null
  options: Record<string, unknown>
  /** Short plain-language explanation shown in the layers panel. */
  description?: string | null
  /** MapLibre tile template (relay path for proxied layers) or style URL. */
  tileUrl?: string | null
  tileSize?: number
  version?: number
  /** Stacking order (higher draws above). */
  position?: number
}

export type MapRole = 'owner' | 'editor' | 'viewer'
export type MapStage = 'observe' | 'map' | 'design' | 'plant'

export type MapData = {
  id: number
  name: string
  description: string | null
  address: string | null
  stage: MapStage
  parcels: string[]
  areaM2: number | null
  boundary: MultiPolygon | null
  center: LngLat | null
  zoom: number | null
  bbox: BBox | null
  region: RegionData
  role: MapRole | null
  /** A Pro or Team map: no design steps, next task nor « Passer à l'action » (they guide free and Home designers; map/editor/designSteps). */
  hidesDesignSteps?: boolean
  /** The team the map belongs to, if any. */
  teamId?: number | null
  ownerName: string
  /** When the map was made: the land « on arrival » of the time strip. */
  createdAt?: string
  /** « Ta première heure »: when « Voici ton lieu » was read; null until then. */
  firstHourStartedAt?: string | null
  updatedAt: string
  lockVersion: number
  /** The owner's plan no longer covers this map: it stays readable but cannot be edited. */
  readOnlyByPlan?: boolean
  /** Put away by its owner: readable, not editable, out of the plan's count. */
  archived?: boolean
  /** The person takes part in the map's live discussion (owner, editors, team, viewers let in). */
  chat?: boolean
}

export type FeatureLayer =
  | 'existing' | 'water' | 'access' | 'structures' | 'plants' | 'animals' | 'networks' | 'drawings' | 'notes'

export type MapFeatureProperties = {
  id: number
  layer: FeatureLayer
  kind: string
  name: string | null
  notes: string | null
  status: 'active' | 'draft' | 'rejected'
  source: 'human' | 'ai'
  rationale: string | null
  style: Record<string, unknown>
  /** Free tags shared by the map's elements (MapFeature::Tags). */
  tags?: string[]
  /** The project variant it belongs to (map/variants); null: common to all, or on the ground. */
  variant_id?: number | null
  lockVersion: number
  updatedAt: string
  [key: string]: unknown
}

export type MapFeature = Feature<Geometry, MapFeatureProperties>
export type MapFeatureCollection = FeatureCollection<Geometry, MapFeatureProperties>
