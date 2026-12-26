import type { Feature, Geometry, MultiPolygon } from 'geojson'
import type { BBox, LngLat, RegionData, RegionLayerData } from '@/types'

export type TerritoryItemKind = 'actor' | 'source' | 'expectation' | 'basin' | 'marker' | 'lead' | 'request'
export type TerritoryItemStatus = 'draft' | 'active' | 'rejected'
export type Proof = 'computed' | 'seen' | 'confirmed'
export type LeadRank = 'soil' | 'slow' | 'structure'
export type LeadTheme = 'water' | 'tree'
export type LandType = 'public' | 'agricultural' | 'private' | 'unknown'
export type FarmerAnswer = 'yes' | 'no' | 'thinking'
export type LeadDecision = 'retained' | 'postponed' | 'dismissed'
/** « vu au bureau », « confirmé par un acteur », « vu sur place » (TerritoryItem::VERIFICATIONS). */
export type VerificationLevel = 'desk' | 'actor' | 'site'
/** Where to act first, sub-basin by sub-basin (TerritoryItem::PRIORITIES). */
export type BasinPriority = 'high' | 'medium' | 'low'
export type Verification = { level: VerificationLevel; by: string | null; on: string | null }
/** What a lead builds or plants (TerritoryItem::WORK_KINDS), and its family. */
export type WorkKind = 'hedge' | 'tree_line' | 'orchard' | 'grove' | 'riparian' | 'food_forest' | 'fascine' | 'swale' | 'pond' | 'grass_strip' | 'soil_practice' | 'other'
export type WorkFamily = 'tree' | 'water' | 'soil' | 'other'

/** The `properties` of a dossier entry; each kind keeps its own keys (TerritoryItem::SCHEMA). */
export type TerritoryItemProperties = {
  organization?: string
  function?: string
  met_on?: string
  contact?: string
  url?: string
  author?: string
  published_on?: string
  excerpts?: string[]
  rights?: 'open' | 'restricted' | 'unknown'
  source_kind?: string
  year?: number
  source_ids?: number[]
  validated?: boolean
  order?: number
  outlet?: string
  priority?: BasinPriority
  priority_reason?: string
  basin_id?: number
  occurred_on?: string
  occurred_precision?: 'day' | 'month' | 'season' | 'year'
  paris_sector_ids?: string[]
  area_km2?: number
  proof?: Proof
  marker_kind?: string
  rank?: LeadRank
  theme?: LeadTheme
  land?: LandType
  magnitude?: string
  expectation_ids?: number[]
  seen_on_site?: boolean
  seen_on?: string
  farmer?: { contacted_on?: string; answer?: FarmerAnswer; note?: string }
  keeper?: { role?: string; gestures?: string; hours_per_year?: number; agreement?: string; lifespan_years?: number }
  decision?: { status?: LeadDecision; reason?: string; decided_on?: string }
  first_step?: number
  this_winter?: boolean
  map_id?: number
  work_kind?: WorkKind
  quantities?: { length_m?: number; area_m2?: number; trees?: number; shrubs?: number; volume_m3?: number }
  species?: string[]
  timing?: string
  funding?: string
  request_kind?: 'document' | 'info'
  from?: string
  actor_id?: number
  state?: 'to_ask' | 'asked' | 'received' | 'refused'
  asked_on?: string
  received_on?: string
  source_id?: number
  verification?: VerificationLevel
  verified_by_id?: number
  verified_by?: string
  verified_on?: string
  confirm_with_id?: number
  confirm_question?: string
}

/** A change an AI proposed to a kept entry, field by field (`properties.keeper.role`), or its removal. */
export type TerritoryItemUpdate = {
  id: number
  rationale: string
  deletion: boolean
  clientName: string | null
  authorName: string | null
  changes: { field: string; before: unknown; after: unknown }[]
  createdAt: string
  /** A removal that waits for these entries to be kept. */
  supersededBy?: { id: number; title?: string; status: 'draft' | 'active' | 'rejected' | 'removed' }[]
  blocked?: boolean
}

export type TerritoryItem = {
  id: number
  kind: TerritoryItemKind
  status: TerritoryItemStatus
  source: 'human' | 'ai'
  title: string
  body: string | null
  rationale: string | null
  geometry: Geometry | null
  properties: TerritoryItemProperties
  file: { name: string; byteSize: number } | null
  /** Null for actors, sources and requests, which make no claim about the land. */
  verification: VerificationLevel | null
  orphan: boolean
  sharp: boolean | null
  waitingForFarmer: boolean
  pendingUpdate: TerritoryItemUpdate | null
  createdAt: string
  updatedAt: string
  lockVersion: number
  occurredLabel?: string | null
}

export type TerritoryData = {
  id: number
  name: string
  areaM2: number
  bbox: BBox
  boundary: MultiPolygon
  center: LngLat
  teamId: number
  teamName: string
  region: RegionData | null
  boundarySource: { provider?: string; id?: string; label?: string; licence?: string }
  notebook: { intro: string; nextStep: string; nextStepBudget: string }
  archived: boolean
  createdAt: string
  updatedAt: string
}

export type ResearchTopic = { topic: string; why?: string; where?: string[] }

export type TerritoryShowProps = {
  territory: TerritoryData
  items: TerritoryItem[]
  layers: RegionLayerData[]
  teamMaps: { id: number; name: string; boundary: MultiPolygon | null; areaM2: number | null }[]
  researchGrid: ResearchTopic[]
  canEdit: boolean
  moduleGranted: boolean
  relief: TerritoryReliefState
  verification: VerificationCounts
  summary: NotebookSummary
  /** The relief of the « maquette » (Providers::TerrainTiles), null when off. */
  modelTerrain: ModelTerrain | null
  detailedModel: DetailedModel | null
  storms: Storm[]
}

/** Elevation tiles relayed by the server, for MapLibre's 3D terrain. */
export type ModelTerrain = { tiles: string; encoding: 'terrarium' | 'mapbox'; maxZoom: number; attribution: string; canopy: ModelCanopy | null }
/** Heights of the trees as grey tiles, one level per metre. */
export type ModelCanopy = { tiles: string; minZoom: number; maxZoom: number; attribution: string }

/** The commune's own detailed model (Maquette::Status): `tiles` once built, even while it is being updated. */
export type DetailedModel = {
  status: 'none' | 'queued' | 'waiting' | 'running' | 'interrupted' | 'failed' | 'ready'
  step?: 'survey' | 'photos' | 'ground' | 'buildings' | 'trees'
  progress?: number
  tiles?: string
  /** The commune's middle height, metres. */
  level?: number
  attribution?: string
  built_at?: string
  buildings?: number
  measured?: number
  trees?: number
}

/** A past storm replayed on the commune's land (Flood::Status): `sheets` once worked out. */
export type Storm = StormWater & {
  storm: string
  /** Whether the detailed model it runs on is there. */
  ready: boolean
  /** Who helps a commune with it there (the region's settings): its key in the texts, and its page. */
  partners?: { key: string; url: string }[]
  /** The same rain on other landscapes (Flood::Works), once the storm is there. */
} & Partial<Record<Planting, StormWorks>>
/** With hedges and ponds; the plan of a team that brings landscapes back to life; the same with the neighbours. */
export type Planting = 'planted' | 'regenerated' | 'neighbours'
export type StormWorks = StormWater & {
  /** What grows there, as the maquette's tiles of trees. */
  plants?: string
  /** What goes where (Flood::Plan#drawing): the address of a GeoJSON file. */
  drawing?: string
  /** What it changes to the highest water, place by place (Flood::Change): the address of its sheet, and its figures. */
  changes?: string
  change?: StormChange
  works?: { hedge_m: number; hedge_m3: number; ponds: number; pond_m3: number; farm_ha: number } & Partial<PlanFigures>
  /** What it takes off the highest flow at each river gauge: 0.2 is a fifth. */
  less?: { name: string; river: string | null; km2: number; less: number }[]
  /** The same of how high the water stands in the small valleys, on average, and of the streets and houses it reaches. */
  less_valleys?: number
  less_built?: number
  less_ha?: number
  /** Where to start; a plan worked out before they were thought of has none. */
  pilots?: { summer_mm: number; valleys: PilotValley[] }
}
/** A small valley where a first team could start (Flood::Pilots); they come in the order the figures suggest. */
export type PilotValley = {
  /** Its number on the drawing, which its address keeps. */
  valley: number
  /** Its middle, and where its water leaves. */
  lng: number; lat: number; outlet: [number, number]
  km2: number
  /** The share of it in the commune. */
  inside: number
  place?: string; stream?: string
  farm_ha: number; fields: number
  works: Pick<PlanFigures, 'basins' | 'basin_m3' | 'bank_ha' | 'way_ha' | 'garden_ha' | 'forest_ha' | 'orchard_ha' | 'link_ha' | 'edge_ha' | 'row_m'> & { alley_ha: number; ponds: number; pond_m3: number; hedge_m: number }
  /** The storm of the plan, and a summer one on drier ground, on this valley's own water alone. */
  storm: PilotEffect; summer: PilotEffect
}
/** What its works change: the share off the highest flow where its water leaves; the houses the water comes to, without and with them. */
export type PilotEffect = { less_peak?: number; houses?: number; houses_with?: number; houses_lower?: number; houses_higher?: number }
/**
 * The highest water with the works against the one without, on the commune
 * alone: hectares, and the houses with 10 cm of water or more beside them.
 */
export type StormChange = {
  before_ha: number; after_ha: number; lower_ha: number; freed_ha: number; higher_ha: number
  /** Hectares where more water is let in on purpose. */
  let_in_ha: number
  /** The share of the land under water before whose water mostly fell farther than the works go. */
  farther: number
  houses: number; houses_with: number; houses_lower: number; houses_higher: number
  /** Where houses stand that the water comes to less, or more; and all those it came to. */
  places: ChangedPlace[]; higher: ChangedPlace[]; hit?: ChangedPlace[]
}
/** `freed`: how many of its houses the water no longer comes to; `cm`: how much higher it stands, on average (lower: under 0). */
export type ChangedPlace = { lng: number; lat: number; houses: number; freed: number; cm: number; place?: string }
/** The works of the plan (native/flood/plan.c), as the page and the legend name them. */
export type PlanKind = 'basin' | 'wet' | 'way' | 'pond' | 'hedge' | 'row' | 'alley' | 'link' | 'edge' | 'orchard' | 'forest' | 'garden' | 'town' | 'soils'
/** What the plan makes of the commune, in all (Flood::Plan#lay). */
export type PlanFigures = {
  basins: number; basin_m3: number
  /** Hectares given back to the brooks, and metres of brooks with dead wood. */
  bank_ha: number; brook_m: number
  way_ha: number; garden_ha: number; forest_ha: number; orchard_ha: number
  /** Fields planted in rows, trees and soft fruit; a plan laid before they were thought of has none. */
  alley_ha?: number
  /** Woods joined two by two, hectares of the strips between them and of the edges. */
  links: number; link_ha: number; edge_ha: number
  row_m: number
  town_ha: number; town_m3: number
  /** The share of the farmland with a tenth of homes for wild life around it, and the largest network of them: before, after. */
  homes_share: [number, number]; network_ha: [number, number]
  /** How many times more living soils drink, and can hold. */
  soils: { rate: number; storage: number }
  /** People fed by each kind of field, at what each should eat. */
  food: Partial<Record<'garden' | 'orchard' | 'forest' | 'alley_nuts' | 'alley_fruit', { kg_ha: number; kg_person: number; people: number }>>
  food_sources: string
  visits: PlanPlace[]
  /** Of what is under water at the highest, the part where it is let in on purpose. */
  welcome_ha: number
  /** With the neighbours: all the land it was done on. */
  around_km2: number
}
/** One work, somewhere: what is known of it there. */
export type PlanPlace = PlanSpot & { lng: number; lat: number }
export type PlanSpot = {
  kind: PlanKind
  ha?: number; slope?: number; away_m?: number; drained_ha?: number
  km2?: number; m3?: number; high_m?: number; long_m?: number; houses?: number
  /** What people call the place, and the stream it lies by. */
  place?: string; stream?: string
}
/** The water of one storm, as worked out. */
export type StormWater = {
  status: DetailedModel['status']
  step?: 'land' | 'weather' | 'water' | 'valleys' | 'sheets'
  progress?: number
  sheets?: string
  place?: SheetPlace
  built_at?: string
  /** Worked out before the water was made to run otherwise: to be worked out again. */
  outdated?: boolean
  /** The first hour, and how many follow. */
  from?: string
  hours?: number
  /** Hectares of the commune under water, hour by hour, and at the highest. */
  flooded_ha?: number[]
  most?: number
  /** The share of the commune the survey covers. */
  surveyed_share?: number
  check?: {
    seen_ha: number
    found_share: number | null
    /** Ours against what each river gauge measured: 1 is the same. */
    gauges: { name: string; river: string | null; km2: number; peak: number; volume: number; late: number; whole: boolean }[]
  }
  /** Places flooded here and drawn by nobody then. */
  to_ask?: { lng: number; lat: number; ha: number }[]
  attribution?: string
}
/** Where a storm's sheets lie in the world's square, from 0 to 1, and their size in points. */
export type SheetPlace = { x: number; y: number; width: number; height: number; cols: number; rows: number }

export type VerificationCounts = { waiting: number; toVisit: number; unassigned: number; confirmed: number; seen: number; desk: number }

/** Where the commune's relief stands (Relief::TerritoryRelief, read by the AI's catchments). */
export type TerritoryReliefState = {
  status: 'none' | 'queued' | 'running' | 'stalled' | 'retrying' | 'failed' | 'ready'
  progress?: number
  error?: string
  attempts?: number
  max_attempts?: number
  retry_at?: string
  cell_size_m?: number
}

export type TerritorySummary = {
  id: number
  name: string
  teamName: string
  areaM2: number
  boundary: MultiPolygon
  archived: boolean
  updatedAt: string
  counts: Partial<Record<TerritoryItemKind, { active: number; draft: number }>>
}

export type CommuneCandidate = { id: string; name: string; detail: string | null; lng: number; lat: number; bbox: BBox | null }

type SourceRef = { id: number; title: string; url: string | null; author: string | null; publishedOn: string | null }

export type NotebookBasin = {
  id: number
  title: string
  body: string | null
  order: number | null
  outlet: string | null
  areaKm2: number | null
  seenMarkers: number
  leads: number
  priority: BasinPriority | null
}

export type NotebookLead = {
  id: number
  title: string
  body: string | null
  basinId: number | null
  rank: LeadRank | null
  theme: LeadTheme | null
  land: LandType
  magnitude: string | null
  answers: string[]
  seenOnSite: boolean
  seenOn: string | null
  farmer: TerritoryItemProperties['farmer'] | null
  keeper: TerritoryItemProperties['keeper'] | null
  orphan: boolean
  decision: TerritoryItemProperties['decision'] | null
  sharp: boolean
  verification: Verification
  geometry?: Geometry | null
}

export type NotebookMarker = { id: number; title: string; body: string | null; basinId: number | null; occurredOn: string | null; proof: Proof; markerKind: string | null; sources: SourceRef[]; verification: Verification }

/** What the notebook opens on (TerritoryNotebook#summary): counts from the dossier, never estimates. */
export type NotebookSummary = {
  areaKm2: number
  basins: number
  damage: { count: number; since: number | null; basins: number }
  expectations: { count: number; validated: number }
  actors: number
  sources: number
  leads: { count: number; byRank: Record<LeadRank, number> }
  priorities: {
    id: number
    title: string
    order: number | null
    level: BasinPriority
    set: boolean
    reason: string | null
    damage: number
    events: { title: string; occurredOn: string | null; markerKind: string | null }[]
    leads: number
  }[]
  basinPriorities: Record<string, BasinPriority | null>
  firstSteps: { id: number; title: string; order: number; magnitude: string | null; thisWinter: boolean }[]
  budget: string | null
  /** Working version only: how many kept entries an AI proposed, out of how many. */
  fromAi: number | null
  kept: number | null
  progress: VerificationCounts | null
}

export type NotebookProps = {
  version: 'working' | 'public'
  territory: Pick<TerritoryData, 'id' | 'name' | 'areaM2' | 'bbox' | 'boundary' | 'teamName' | 'region' | 'boundarySource'>
  intro: string
  summary: NotebookSummary
  generatedOn: string
  says: {
    actors: { id: number; title: string; body: string | null; organization: string | null; function: string | null; metOn: string | null }[]
    expectations: { id: number; title: string; body: string | null; year: number | null; validated: boolean; sources: SourceRef[] }[]
  }
  basins: NotebookBasin[]
  shows: { markers: NotebookMarker[] }
  seen: { markers: NotebookMarker[]; leads: { id: number; title: string; seenOn: string | null }[] }
  leads: NotebookLead[]
  hypotheses: NotebookLead[]
  waitingForFarmer: number
  /** Entries waiting for an actor's opinion (working version only). */
  toConfirm: number
  firstSteps: { id: number; title: string; order: number; thisWinter: boolean }[]
  decision: { nextStep: string; budget: string }
  sources: (SourceRef & { sourceKind: string | null; rights: string })[]
  mapFeatures: Feature[]
  canEdit: boolean
  baseLayer: RegionLayerData | null
  /** The overlays a territory opens with (where water concentrates). */
  overlays: RegionLayerData[]
}

export type ConfirmationActor = { id: number; title: string; organization: string | null; function: string | null; contact: string | null; metOn: string | null }

export type ConfirmationEntry = {
  id: number
  kind: 'lead' | 'marker' | 'expectation' | 'basin'
  title: string
  body: string | null
  question: string | null
  level: VerificationLevel
  basin: string | null
  land?: LandType | null
  occurredLabel?: string | null
  /** [lng, lat] of a point on it, to find it on site. */
  point: [number, number] | null
  lockVersion: number
}

export type ConfirmationsProps = {
  territory: Pick<TerritoryData, 'id' | 'name' | 'teamName' | 'areaM2'>
  generatedOn: string
  actorId: number | null
  byActor: { actor: ConfirmationActor; items: ConfirmationEntry[] }[]
  toVisit: ConfirmationEntry[]
  unassigned: ConfirmationEntry[]
  /** Everything placed on the map and still read at the desk only, in the order of a walk (upstream first). */
  tour: ConfirmationEntry[]
  /** « La tournée » on a phone, or the sheets for the meeting. */
  view: 'tour' | 'sheets'
  actors: ConfirmationActor[]
  counts: VerificationCounts
  canEdit: boolean
  theme: import('@/types/documentThemes').DocumentTheme
}

/** verified: confirmed, drawn sharp; to_check: only read at the desk; fuzzy: the farmer or owner has not said yes. */
export type WorkStatus = 'verified' | 'to_check' | 'fuzzy'

/** One work of the « plan des ouvrages » (TerritoryWorksPlan#work_json). */
export type Work = {
  number: number
  id: number
  title: string
  body: string | null
  workKind: WorkKind | null
  family: WorkFamily
  rank: LeadRank | null
  theme: LeadTheme | null
  land: LandType
  status: WorkStatus
  verification: Verification
  confirmWith: string | null
  basin: { id: number; title: string; order: number | null; priority: BasinPriority | null; reason: string | null } | null
  damage: { title: string; occurredOn: string | null; markerKind: string | null }[]
  answers: { title: string; year: number | null }[]
  quantities: { lengthM: number | null; lengthMeasured: boolean; areaM2: number | null; areaMeasured: boolean; trees: number | null; shrubs: number | null; volumeM3: number | null }
  species: string[]
  magnitude: string | null
  keeper: TerritoryItemProperties['keeper'] | null
  timing: string | null
  thisWinter: boolean
  firstStep: number | null
  funding: string | null
  decision: TerritoryItemProperties['decision'] | null
  geometry: Geometry | null
  anchor: LngLat | null
  bbox: BBox | null
}

export type WorksRaster = { key: string; name: string; tileUrl: string; tileSize: number; minZoom: number | null; maxZoom: number | null; attribution: string | null }

export type WorksProps = {
  version: 'working' | 'public'
  generatedOn: string
  territory: Pick<TerritoryData, 'id' | 'name' | 'areaM2' | 'bbox' | 'boundary' | 'teamName' | 'boundarySource'>
  base: WorksRaster | null
  basins: { id: number; title: string; order: number | null; priority: BasinPriority | null; geometry: Geometry }[]
  works: Work[]
  totals: {
    count: number
    byStatus: Record<WorkStatus, number>
    treeLengthM: number
    treeAreaM2: number
    trees: number
    shrubs: number
    volumeM3: number
  }
  budget: string | null
  canEdit: boolean
  /** The sheets page: one work only (?work=ID). */
  only?: number | null
}
