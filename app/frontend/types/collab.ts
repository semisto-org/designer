import type { FeatureCollection, Geometry, MultiPolygon } from 'geojson'
import type { BBox, LayerLegendData, LngLat, MapFeatureProperties } from '@/types'
import type { AerialView } from '@/types/drone'
import type { PublicGrowth } from '@/public_maps/garden'

/** What a discussion can hang on (server whitelist: Commentable::TYPES). */
export type ThreadType = 'Map' | 'MapFeature' | 'DocumentAnnotation' | 'TeamChannel' | 'ClientChannel'

export type Mention = { id: number; handle: string }

export type CitedFeature = { id: number; name: string; layer: string; kind: string }

export type CommentData = {
  id: number
  /** The first message of the thread it answers in (a live discussion only). */
  parentId?: number | null
  /** Deleted, but answered: only its place is left. */
  deleted?: boolean
  body: string
  author: { id: number; name: string; avatarUrl: string | null }
  /** Written by the project's client, a guest without an account (« Avec le client »). */
  client?: boolean
  /** Written by the team's AI colleague (« Collègue IA »), at the request of this member; `author` then bears her name. */
  agent?: { id: number; name: string; requestedBy: string } | null
  /** This message asked the colleague something: where her work stands. */
  agentRun?: { status: 'queued' | 'running' | 'done' | 'limit' | 'budget' | 'failed'; name: string } | null
  createdAt: string
  editedAt: string | null
  mentions: Mention[]
  applause: { count: number; mine: boolean; names: string[] }
  /** Elements of the map the message cites (« # »), each with its label. */
  features?: CitedFeature[]
  /** The spot the message is pinned to, [lng, lat]. */
  location?: [number, number] | null
  /** A photo of the map joined to the message. */
  photo?: { id: number; caption: string | null; video: boolean } | null
  /** A document of any kind joined to the message; out of the map's library until someone adds it. */
  document?: ChatDocument | null
  /** Spoken (« Message vocal »): its length, the bars drawn for it (0 to 100) and where its sound is. */
  voice?: { seconds: number; peaks: number[]; url: string } | null
  /** « À voir sur place »: the task of the map this message became. */
  fieldCheck?: { taskId: number; done: boolean } | null
  canEdit: boolean
  canDelete: boolean
}

/** A person who can be @mentioned. */
export type Mentionable = { id: number; name: string; handle: string; avatarUrl: string | null; agent?: boolean }

export type ChatLevel = 'all' | 'mentions' | 'none'

export type ThreadData = {
  commentable: { type: ThreadType; id: number; key: string; title: string }
  comments: CommentData[]
  subscribed: boolean
  /** The map's discussion: how much of it reaches me (the bell, e-mail, the phone). */
  level?: ChatLevel | null
  lastReadAt: string | null
  /** A live conversation: false once nobody can write in it (the plan, an archived channel); it stays readable. */
  open?: boolean | null
  /** Its messages can be answered in a thread. */
  threads?: boolean
  members: Mentionable[]
  /** The team's AI colleague when she is switched on for this map; `canAsk` for the members of her team. */
  colleague?: { id: number; name: string; avatarUrl?: string | null; canAsk: boolean } | null
  /** Who my next comment will e-mail (mentions aside); null for the map's live discussion. */
  notified?: string[] | null
  commentEmails: boolean
}

export type ThreadSummary = {
  type: ThreadType
  id: number
  key: string
  title: string
  /** Where the thread opens: a note on a document opens the document on it. */
  url?: string
  layer: string | null
  kind: string | null
  count: number
  lastCommentAt: string | null
  lastAuthorName: string | null
  preview: string | null
  unread: boolean
  subscribed: boolean
}

export type SharingMember = {
  id: number
  userId: number
  name: string
  avatarUrl: string | null
  email?: string | null
  role: 'owner' | 'editor' | 'viewer'
  you: boolean
  /** Owns the land the map draws (« Propriétaire du lieu »). */
  placeOwner: boolean
  /** Takes part in the map's discussion (always for the owner and editors). */
  chat: boolean
}

export type SharingInvitation = {
  id: number
  email: string
  role: 'editor' | 'viewer'
  expiresAt: string | null
  sentAt: string | null
  placeOwner: boolean
  /** Joins the map's discussion on accepting (always for an editor). */
  chat: boolean
}

export type SharingData = {
  role: 'owner' | 'editor' | 'viewer'
  editorsCount: number
  members: SharingMember[]
  organization: { id: number; name: string; members: number } | null
  invitations?: SharingInvitation[]
  link?: { enabled: boolean; role: 'editor' | 'viewer'; url: string | null }
  /** Owner only: their teams, where the map can be moved (teams area). */
  teams?: { id: number; name: string }[]
  /** The map's plan has a live discussion to let people into. */
  discussion: boolean
  /** The place's owners and the choices only they make. */
  place: SharingPlace
}

export type SharingPlace = {
  owners: string[]
  you: boolean
  sharesPlantedPalette: boolean
  acceptsPropagationRequests: boolean
  /** Place owners only: requests waiting for an answer. */
  pendingRequests: number | null
}

export type PublicationOptions = {
  feature_layers: string[]
  region_layers: string[]
  hide_networks: boolean
  hide_address: boolean
  /** The place veiled: plain paper, coordinates moved, no address, region or 3D. */
  hide_place?: boolean
  show_notes: boolean
  /** Names of zones and paths; off by default (they often carry private notes). */
  show_zone_names?: boolean
  /** What is still a project (planned elements, plants not planted yet); off by default. */
  show_planned?: boolean
  /** With the project shown: the plants to come without species nor number (strata colour only), out of the palette and harvest calendar; off by default. */
  hide_planned_species?: boolean
  /** The newest drone view (drone area); off by default. */
  show_aerial_view?: boolean
  /** The sector analysis around the terrain, to present the design; off by default. */
  show_sectors?: boolean
  /** The years bar and the garden growing on arrival; on by default. */
  show_growth?: boolean
  /** The project variants shown (MapVariant ids, the first on arrival); empty follows the one retained when publishing. */
  variant_ids?: number[]
  /** The owner's consent to « Carnets ouverts » on the public site; off by default. */
  in_gallery?: boolean
}

export type PublicationState = {
  title: string
  description: string | null
  version: number
  publishedAt: string
  token: string
  path: string
  url: string
  live: boolean
  stale: boolean
  options: PublicationOptions
  /** The link preview painted for this snapshot (collab/preview.ts), when there is one. */
  previewPath?: string | null
  /** Visits of the public view (one per browser session, robots and the map's people left out). */
  views?: number
  /** Accounts this view brought (users.source_publication_id). */
  gardensStarted?: number
}

export type PublicationData = {
  publication: PublicationState | null
  defaults: { title: string; options: PublicationOptions }
  featureLayers: { key: string; count: number }[]
  regionLayers: { key: string; name: string; category: 'base' | 'overlay'; group: string | null; sensitive: boolean }[]
  /** The project's variants, to choose the one a publication shows (empty without variants). */
  variants?: { id: number; name: string; retained: boolean }[]
  /** The variants the current snapshot shows, the first on arrival. */
  shownVariantIds?: number[]
  /** The drone view a publication would show (drone area), null without one. */
  aerialView?: Pick<AerialView, 'name' | 'capturedOn'> | null
  /** After publishing: what the public view shows, to paint the link preview from. */
  publicProps?: PublicMapProps
  /** Client deliverable only: whether the map's plan includes it (Pro and Team). */
  entitled?: boolean
  /** Client deliverable only: how many files the team marked for it. */
  contents?: DeliverableCounts
}

export type DeliverableCounts = { documents: number; photos: number; videos: number; soilSamples: number }

/** A photo or video of the client deliverable: stills only, never the original file. */
export type DeliverablePhoto = {
  id: number
  kind: 'photo' | 'video'
  caption: string | null
  takenAt: string | null
  lng: number | null
  lat: number | null
  heading: number | null
  width: number | null
  height: number | null
  durationS: number | null
  thumbUrl: string
  largeUrl: string
  videoUrl: string | null
}

export type DeliverableDocument = {
  id: number
  title: string
  description: string | null
  tags: string[]
  kind: string
  preview: 'image' | 'pdf' | 'audio' | null
  filename: string | null
  byteSize: number | null
  createdAt: string
  thumbUrl: string | null
  previewUrl: string | null
  downloadUrl: string
}

export type DeliverableSoilSample = {
  id: number
  label: string
  lng: number | null
  lat: number | null
  depthFromCm: number | null
  depthToCm: number | null
  sampledOn: string | null
  lab: string | null
  results: Record<string, number>
  otherResults: { name: string; value: string; unit?: string | null }[]
  interpretation: import('./soil_photos').SoilReading | null
  reports: { filename: string; byteSize: number; url: string }[]
  photos: DeliverablePhoto[]
}

/** /livrable/:token: the published plan, plus what the team marked for the client, read live. */
export type DeliverableProps = PublicMapProps & {
  path: string
  madeBy: string | null
  contents: { documents: DeliverableDocument[]; photos: DeliverablePhoto[]; soilSamples: DeliverableSoilSample[] }
  /** The plan's plants, for the palette and harvest pages and a plant's sheet (Deliverable::Plants); null without plants. */
  plants: DeliverablePlants | null
  /** Whether the reader may turn calendar lines into tasks (a signed-in participant of the map). */
  tasks: DeliverableTasks
}

/** « En faire une tâche » on the garden calendar (DeliverablesController#tasks_access). */
export type DeliverableTasks = { canCreate: boolean; tasksUrl?: string; signedIn?: boolean }

/** One line of the deliverable's palette: a species and variety, how many, which numbers. */
export type DeliverablePlantRow = {
  key: string
  speciesId: number | null
  varietyId: number | null
  name: string | null
  latinName: string | null
  strata: string
  count: number
  numbers: string[]
  /** The plants of the line the team named otherwise on the plan (their variety, mostly). */
  ownNames: { number: string | null; name: string }[]
  harvestMonths: number[]
  floweringMonths: number[]
  /** When to prune it (the species' months): the « Entretien » calendar. */
  pruningMonths: number[]
  productionStartYear: number | null
}

/** « Existant », then the project: one group per variant shown, or one « Projet ». */
export type DeliverablePlantGroup = {
  key: string
  variantId: number | null
  name: string | null
  rows: DeliverablePlantRow[]
}

export type DeliverableSpecies = {
  id: number
  latinName: string
  commonName: string | null
  plantType: string | null
  strata: string | null
  foliageType: string | null
  heightMaxM: number | null
  spreadMaxM: number | null
  hardinessZone: string | number | null
  minTemperatureC: number | null
  exposures: string[]
  soilMoisture: string[]
  edibleParts: string[]
  ecoServices: string[]
  edibleRating: number | null
  nativeCountries: string[]
  harvestMonths: number[]
  floweringMonths: number[]
  fruitingMonths: number[]
  pruningMonths: number[]
  growthRate: string | null
  lifeCycle: string | null
  wateringNeed: string | null
  maturityYears: number | null
  productionStartYear: number | null
  photo: { url: string; cardUrl: string; author: string | null; license: string | null; licenseUrl: string | null; pageUrl: string | null; source: string | null } | null
}

export type DeliverableVariety = {
  id: number
  speciesId: number
  name: string
  latinName: string | null
  commonName: string | null
  tasteRating: number | null
  productivity: string | null
  ripening: string | null
  diseaseResistance: string | null
  uses: string[]
  pickingMonth: number | null
  eatingFromMonth: number | null
  eatingUntilMonth: number | null
}

export type DeliverablePlants = {
  groups: DeliverablePlantGroup[]
  species: Record<string, DeliverableSpecies>
  varieties: Record<string, DeliverableVariety>
  /** The plan has plants to come whose species are kept for the detailed design (`hide_planned_species`): not listed. */
  speciesToCome?: boolean
}

/** A region layer as the public view receives it: tiles come from our own proxy. */
export type PublicLayer = {
  key: string
  name: string
  group: string | null
  category: 'base' | 'overlay'
  attribution: string | null
  opacity: number
  legend?: LayerLegendData | null
  legendUrl: string | null
  minZoom: number | null
  maxZoom: number | null
  tiles: string
}

export type PublicMapProps = {
  token: string
  title: string
  description: string | null
  version: number
  publishedAt: string
  map: {
    areaM2: number | null
    stage: string
    boundary: MultiPolygon | null
    center: LngLat | null
    zoom: number | null
    bbox: BBox | null
    address?: string | null
    parcels?: string[] | null
    regionName: string | null
    /** The town of the address, only when the owner shows it. */
    locality?: string | null
  }
  /** The owner veiled the place: no photo under the plan, which stands on plain paper, moved some kilometres away. */
  placeHidden?: boolean
  /** How the published plants grow, for the years bar (absent from older snapshots). */
  growth?: PublicGrowth | null
  /** False when the owner turned the years bar off: the garden stays as it is today. */
  showGrowth?: boolean
  features: FeatureCollection<Geometry, MapFeatureProperties>
  layers: PublicLayer[]
  /** The drone view the owner chose to show (drone area): tiles straight from Semisto's host. */
  aerialView?: AerialView | null
  /** The simplified 3D view (/p/:token/3d), when the terrain's relief is there. */
  reliefPath?: string | null
  /** The sector analysis, when the owner shows it: the sun at the solstices and the accepted sectors. */
  sectors?: PublicSectors | null
  /** Several variants of the project published: the visitor switches between them (first on arrival). */
  variants?: { id: number; name: string }[] | null
}

export type PublicSectors = {
  sun: { type: 'summer_sun' | 'winter_sun'; from_deg: number; to_deg: number }[]
  drawn: { type: string; season: string; from_deg: number; to_deg: number; name?: string }[]
}

/** What a person invited to a map sees before signing in, and once on the map. */
export type InvitationWelcome = {
  mapId: number
  mapName: string
  boundary: import('geojson').Geometry | null
  areaM2: number | null
  inviterName: string | null
  role: 'editor' | 'viewer'
  chat: boolean
  /** The day the map was started (ISO date). */
  since: string
  plants: number
  plantsInGround: number
}

/** A document joined to a message of the map's discussion. */
export type ChatDocument = {
  id: number
  title: string
  filename: string | null
  kind: import('./documents').DocumentKind
  byteSize: number | null
  inLibrary: boolean
  previewUrl: string | null
  downloadUrl: string
}
