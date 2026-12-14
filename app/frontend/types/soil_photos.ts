// Types of the « Photos » and « Sol » modules (JSON of Maps::PhotosController,
// Maps::SoilSamplesController and Maps::BioindicatorObservationsController).

export type PhotoLocationSource = 'exif' | 'device' | 'map' | 'manual'
export type PhotoSource = 'web' | 'phone' | 'import' | 'ai'

export type MapPhotoKind = 'photo' | 'video'

export type MapPhotoData = {
  id: number
  /** A video of the terrain is filed with the photos, shown with a still frame. */
  kind: MapPhotoKind
  caption: string | null
  takenAt: string | null
  createdAt: string
  lng: number | null
  lat: number | null
  /** Compass direction the camera faced, 0-360 (north = 0). */
  heading: number | null
  source: PhotoSource
  locationSource: PhotoLocationSource | null
  albumId: number | null
  featureId: number | null
  /** The soil sampling point the photo was taken at (the hole, the core). */
  soilSampleId: number | null
  /** Sketches drawn over the photo (PhotoSketch). */
  sketchesCount: number
  /** Painted by « Mettre en image » from that photo (PhotoRendering). */
  derivedFromId: number | null
  renderingStyle: PhotoRenderingStyle | null
  /** What the file says about the camera (PhotoCamera), once read; null before or when it says nothing. */
  camera: PhotoCameraData | null
  width: number | null
  height: number | null
  /** Length of a video in seconds (null for a photo, or before the file is read). */
  durationS: number | null
  byteSize: number | null
  filename: string | null
  uploadedBy: string | null
  /** Distance to a feature, when listed for the inspector. */
  distanceM: number | null
  /** Left for the AI's bio-indicator reading: waiting (to_analyze) or read (analyzed). */
  bioindicatorStatus: 'to_analyze' | 'analyzed' | null
  /** What the AI read in the photo about the soil, when analyzed. */
  bioindicatorSummary: string | null
  /** Shown to the client in the map's deliverable (« Livrable client »). */
  inDeliverable?: boolean
  /** « Lien public »: the address that opens this file alone, without an account. */
  publicPath?: string | null
}

/** Camera tags of a photo file; a DJI drone adds its flight and gimbal. Only what the file had. */
export type PhotoCameraData = {
  make?: string
  model?: string
  /** Commercial name of a known DJI drone camera (« DJI Mavic Mini » for FC7203). */
  model_name?: string
  drone?: boolean
  focal_length_35mm?: number
  f_number?: number
  /** « 1/500 » */
  exposure_time?: string
  iso?: number
  gps_altitude_m?: number
  /** Height above the take-off point. */
  relative_altitude_m?: number
  /** Altitude above sea level. */
  absolute_altitude_m?: number
  /** 0 = horizon, -90 = straight down. */
  gimbal_pitch?: number
  /** Compass direction, 0-360. */
  gimbal_yaw?: number
  gimbal_roll?: number
  flight_yaw?: number
  flight_pitch?: number
  flight_roll?: number
}

export type PhotoAlbumData = {
  id: number
  name: string
  description: string | null
  position: number
  photosCount: number
}

export type PhotoLimits = { maxBytes: number; videoMaxBytes: number; contentTypes: string[]; videoTypes: string[] }

export type PhotosResponse = { photos: MapPhotoData[]; albums: PhotoAlbumData[]; limits: PhotoLimits }

/** What the browser reads from the EXIF block of a file. */
export type PhotoMeta = {
  lng: number | null
  lat: number | null
  heading: number | null
  /** Local wall-clock time without zone: "2026-05-17T14:32:10". */
  takenAt: string | null
}

// --- Soil -------------------------------------------------------------

export type SoilResultKey =
  | 'ph_water' | 'ph_kcl' | 'organic_matter_pct' | 'c_n_ratio'
  | 'p_mg_100g' | 'k_mg_100g' | 'mg_mg_100g' | 'ca_mg_100g' | 'cec_meq_100g'
  | 'sand_pct' | 'silt_pct' | 'clay_pct'

export type SoilBand = 'low' | 'ok' | 'high'

export type SoilFieldSpec = { key: SoilResultKey; unit: string | null; min: number; max: number }

export type SoilParameterReading = {
  key: SoilResultKey
  value: number
  unit: string | null
  band: SoilBand
  /** « low »: in the « ok » band, but in its lower third (« tout juste »). */
  edge?: 'low' | null
  explanation: string
  sources: { label: string; url: string }[]
  /** The band limits: below `lowBelow` is low, above `highAbove` (when set) is high. */
  lowBelow?: number
  highAbove?: number | null
}

export type SoilTextureReading = {
  key: string
  name: string
  description: string
  sand: number
  silt: number
  clay: number
}

export type SoilReading = {
  parameters: SoilParameterReading[]
  texture: SoilTextureReading | null
  provenance: string
}

export type SoilSampleStatus = 'planned' | 'sampled'

export type SoilSampleData = {
  id: number
  label: string
  lng: number | null
  lat: number | null
  status: SoilSampleStatus
  source: 'human' | 'suggested'
  depthFromCm: number
  depthToCm: number
  sampledOn: string | null
  lab: string | null
  labReference: string | null
  results: Partial<Record<SoilResultKey, number>>
  notes: string | null
  /** Figures without a typed field (heavy metals, nitrogen…), as the lab wrote them. */
  otherResults: SoilOtherResult[]
  /** The lab reports, one PDF per analysis (standard, heavy metals…). */
  reports: SoilReportFile[]
  /** Photos taken at the point (the hole, the core, the profile), newest first. */
  photos: MapPhotoData[]
  /** Values the person's AI read in the reports, waiting to be kept or refused. */
  draft: SoilResultsDraft | null
  createdAt: string
  /** Null when the owner's plan has no analyses. */
  interpretation: SoilReading | null
  /** Shown to the client in the map's deliverable (« Livrable client »), once sampled. */
  inDeliverable?: boolean
}

export type SoilOtherResult = { name: string; value: string; unit?: string }

export type SoilReportFile = { id: number; filename: string; byteSize: number }

export type SoilResultsDraft = {
  results: { key: SoilResultKey; value: number; note?: string; current: number | null }[]
  otherResults: { name: string; value: string; unit?: string; note?: string; current: string | null }[]
  lab: string | null
  labReference: string | null
  sampledOn: string | null
  rationale: string | null
  /** Names of the reports the values were read from. */
  reports: string[]
  proposedAt: string | null
}

export type SoilSamplesResponse = {
  samples: SoilSampleData[]
  analyses: boolean
  fields: SoilFieldSpec[]
  bands: Record<string, { low_below: number; high_above?: number }> | null
  provenance: string
}

export type SuggestedPoint = { lng: number; lat: number; rank: number }
export type SuggestionsResponse = { points: SuggestedPoint[]; usableAreaM2: number; edgeMargin: number; obstacleMargin: number }

export type SoilIndicatorKey =
  | 'compaction' | 'waterlogging' | 'acidic' | 'calcareous' | 'nitrogen_rich'
  | 'nitrogen_poor' | 'disturbed' | 'dry' | 'fertile' | 'trampled'

export type Abundance = 'rare' | 'present' | 'frequent' | 'dominant'

export type EvidenceSource = { label: string; title: string; url: string | null }

export type IndicatorEvidence = { status: 'sourced' | 'to_verify'; detail: string | null; sources: EvidenceSource[] }

export type CatalogPlant = {
  key: string
  name: string
  latin: string
  indicates: SoilIndicatorKey[]
  /** The claims no open dataset supports (« à vérifier »). */
  unverified: SoilIndicatorKey[]
  evidence: Partial<Record<SoilIndicatorKey, IndicatorEvidence>>
  note: string
  provenance: string
}

export type BioObservation = {
  id: number
  speciesName: string
  latinName: string | null
  catalogKey: string | null
  plantSpeciesId: number | null
  /** The photo it was noted from, among the map's photos. */
  photoId: number | null
  abundance: Abundance
  observedOn: string | null
  lng: number | null
  lat: number | null
  notes: string | null
  indicators: SoilIndicatorKey[]
  unverified: SoilIndicatorKey[]
  note: string | null
  provenance: string | null
  observedBy: string | null
  /** A draft is a plant the AI proposed from a photo, waiting for the person. */
  status: 'active' | 'draft'
  source: 'human' | 'ai'
  confidence: 'high' | 'medium' | 'low' | null
  /** What the AI saw that made it propose the plant. */
  rationale: string | null
}

export type IndicatorTally = { key: SoilIndicatorKey; score: number; plants: string[]; unverified: boolean }

export type BioObservationsResponse = {
  observations: BioObservation[]
  summary: IndicatorTally[]
  /** Photos left for the AI's reading, waiting or read. */
  photos: MapPhotoData[]
  catalog: CatalogPlant[]
  plantCatalog: boolean
}

export type PlantSuggestion = { id: number; name: string; latin: string | null }

// --- Photo sketches ---------------------------------------------------

/** A hand-drawn line over a photo: points in the photo's frame (0..1), width as a fraction of its width. */
export type SketchLine = { type: 'line'; color: string; width: number; points: [number, number][] }
/** A handwritten note: its baseline starts at x, y; size is a fraction of the photo's width. */
export type SketchText = { type: 'text'; color: string; size: number; x: number; y: number; text: string }
export type SketchMark = SketchLine | SketchText

export type PhotoSketchData = {
  id: number
  photoId: number
  name: string
  strokes: SketchMark[]
  lockVersion: number
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export type PhotoRenderingStyle = 'photo' | 'watercolor' | 'pencil'

/** « Mettre en image »: a photo and its sketch painted by an image model (PhotoRendering). */
export type PhotoRenderingData = {
  id: number
  photoId: number
  sketchId: number | null
  sketchName: string | null
  style: PhotoRenderingStyle
  instructions: string | null
  status: 'queued' | 'running' | 'done' | 'failed'
  errorCode: string | null
  resultPhotoId: number | null
  requestedBy: string | null
  createdAt: string
  /** Once done. */
  resultPhoto?: MapPhotoData
}

export type PhotoRenderingsResponse = {
  /** The image service is configured on the server. */
  available: boolean
  /** The map owner's plan includes it. */
  allowed: boolean
  remaining: number
  monthlyLimit: number
  renderings: PhotoRenderingData[]
}
