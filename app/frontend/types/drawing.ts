import type { FeatureLayer } from '@/types'

// Element library (config/map_elements.yml), as the frontend uses it.
export type ElementGeometry = 'Point' | 'LineString' | 'Polygon' | 'MultiLineString'
export type ElementFieldType = 'number' | 'integer' | 'select' | 'boolean' | 'text' | 'date'

export type ElementField = {
  key: string
  type: ElementFieldType
  unit?: string
  min?: number
  max?: number
  step?: number
  options?: string[]
  readonly?: boolean
  /** Only asked of an element drawn with this geometry (a walkway's width, not a deck's). */
  geometry?: ElementGeometry
}

/** A shape the element can take, chosen while drawing it (`drawing.forms.<kind>.<key>`). */
export type ElementForm = { key: string; geometry: ElementGeometry; properties?: Record<string, unknown> }

/** `arrows`: arrows along the line, in the direction it was drawn (where the water goes). */
export type ElementLineStyle = { width?: number; dash?: number[]; opacity?: number; casing?: string; arrows?: boolean }
export type ElementFillStyle = { opacity?: number; pattern?: 'hatch' | 'dots' }

export type ElementSpec = {
  kind: string
  layer: FeatureLayer
  geometries: ElementGeometry[]
  icon: string
  color: string
  line?: ElementLineStyle
  fill?: ElementFillStyle
  /** Property holding a crown diameter in meters (drawn at true size). */
  crown?: string
  /** A point drawn on the plan at its true size (map/drawing/footprint.ts). */
  footprint?: 'rect' | 'disc' | 'tank'
  defaults: Record<string, unknown>
  fields: ElementField[]
  computed: string[]
  pickable: boolean
  /** The line can follow the contour through a clicked point (« Suivre la courbe »). */
  contour?: boolean
  /** The line carries water between two elements: its ends snap to them (`from_id`, `to_id`). */
  links?: boolean
  /** Water can be led into the line anywhere along it (a swale, a ditch): a link may start or end on it. */
  receives?: boolean
  /** A line with a width (a path) can send the rain on it to a tank or a pond through a link. */
  collects?: boolean
  /** Its shapes, when one chooses between several while drawing (a pontoon). The first is proposed. */
  forms?: ElementForm[]
  /** Its group in the library's picker (`groups` of its layer gives the order). */
  group?: string
  /** What the element does in the design, proposed from its kind (absent: left out of the functions review). */
  functions?: string[]
  needs?: string[]
  yields?: string[]
}

/** A family of the library, by what one wants to do: its elements under the headings of their groups. */
export type ElementFamily = {
  key: string
  icon: string
  color: string
  sections: { layer: FeatureLayer; group: string | null; specs: ElementSpec[] }[]
}

export type ElementLayer = { layer: FeatureLayer; color: string; groups: string[]; elements: ElementSpec[] }

// Regulatory alerts (GET /maps/:id/alerts).
export type RegulatoryAlert = {
  rule: string
  check: string
  severity: 'info' | 'warning'
  featureIds: number[]
  kind: string
  title: string
  explanation: string
  source: { label?: string; url?: string } | null
}

export type AlertsResponse = { alerts: RegulatoryAlert[]; rulesCount: number; boundary: boolean }

// Real-time messages of MapFeaturesChannel.
export type FeatureBroadcast =
  | { action: 'upsert'; id: number; actorId: number | null; feature: import('@/types').MapFeature }
  | { action: 'remove'; id: number; actorId: number | null; feature: null }
