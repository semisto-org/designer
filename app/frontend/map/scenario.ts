/**
 * What is still a project on the map: a plant not yet marked as planted, an
 * element marked « En projet ». The editor draws it apart (dashed crown or
 * outline, faint fill, hollow point, 75 % opacity), and the time strip
 * (map/time) leaves it out of the land on arrival.
 */
type Properties = Record<string, unknown> | null | undefined

/** A plant drawn on the plan but not marked as planted yet. */
export function isPlannedPlant(properties: Properties): boolean {
  return properties?.kind === 'plant' && properties?.layer === 'plants' && typeof properties?.planted_on !== 'string'
}

/**
 * Any other element (pond, hedge, path, shed…) marked « En projet »:
 * `planned: true`, until it is marked as done (`built_on`).
 */
export function isPlannedElement(properties: Properties): boolean {
  return properties?.planned === true && !(properties?.kind === 'plant' && properties?.layer === 'plants')
}

/**
 * Constructions with a roof: drawn, they stand as volumes in the 3D view
 * (and cast their shadow); planned, they never leave in a public view.
 * Twin of MapFeature::BUILDING_KINDS.
 */
export const BUILDING_KINDS: ReadonlySet<string> = new Set(['building', 'shed', 'shelter', 'greenhouse', 'fruit_store', 'poultry_house'])

/**
 * Drawn over the land without standing on it: free zones and lines
 * (« Dessins »), notes, measures, sketches, sectors, permaculture zones
 * (« Notes »). Twin of MapFeature::ANNOTATION_LAYERS.
 */
export const ANNOTATION_LAYERS: ReadonlySet<string> = new Set(['drawings', 'notes'])

export function isAnnotationLayer(layer: unknown): boolean {
  return typeof layer === 'string' && ANNOTATION_LAYERS.has(layer)
}

/** What the « Existant » layer holds that can still be a project: a building, a wall. */
const PLANNABLE_EXISTING = new Set(['building', 'wall'])

/**
 * Whether an element of this layer and kind can be « En projet ». Notes are
 * not works on the land, a plant has its planting date, and what the
 * « Existant » layer holds is there by definition, except a building or a
 * wall that is yet to be built. A drawing can (a zone or a row to come).
 * Twin of MapFeature#plannable?.
 */
export function canBePlanned(layer: unknown, kind: unknown): boolean {
  if (layer === 'notes' || (layer === 'plants' && kind === 'plant')) return false
  if (layer === 'existing') return PLANNABLE_EXISTING.has(String(kind))
  return typeof layer === 'string'
}

/**
 * Whether an element on the ground can be marked « À retirer » for the
 * project (a fence to move, a shed to take down, a tree to fell): anything
 * but a note or a plant of the plan (a plant has its own life: dead, moved).
 * Twin of MapFeature.removable?.
 */
export function canBeRemoved(layer: unknown, kind: unknown): boolean {
  return typeof layer === 'string' && !isAnnotationLayer(layer) && !(layer === 'plants' && kind === 'plant')
}

/** The day an element was taken away (`removed_on`, ISO day), or null. */
export function removedOn(properties: Properties): string | null {
  const value = properties?.removed_on
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null
}

/**
 * On the ground today, gone from the project: `to_remove: true` until it is
 * marked as taken away (`removed_on`). It shows on arrival and today, drawn
 * faded and dotted, and leaves the years to come.
 */
export function isToRemove(properties: Properties): boolean {
  return properties?.to_remove === true && !removedOn(properties) && !isPlanned(properties) && canBeRemoved(properties?.layer, properties?.kind)
}

/** What is not on the ground yet: a planned plant or a planned element. */
export function isPlanned(properties: Properties): boolean {
  return isPlannedPlant(properties) || isPlannedElement(properties)
}

/** Opacity of what is still a project, so it reads as « not there yet ». */
export const PLANNED_OPACITY = 0.75

/** MapLibre expression twin of isPlannedPlant, for paint and filters. */
export const PLANNED_PLANT_EXPR = [
  'all',
  ['==', ['get', 'layer'], 'plants'],
  ['==', ['get', 'kind'], 'plant'],
  ['!=', ['typeof', ['get', 'planted_on']], 'string'],
] as const

/** MapLibre expression twin of isPlannedElement. */
export const PLANNED_ELEMENT_EXPR = [
  'all',
  ['==', ['get', 'planned'], true],
  ['!', ['all', ['==', ['get', 'layer'], 'plants'], ['==', ['get', 'kind'], 'plant']]],
] as const

/** MapLibre expression twin of isPlanned. */
export const PLANNED_EXPR = ['any', PLANNED_PLANT_EXPR, PLANNED_ELEMENT_EXPR] as const

/** Opacity of what is to be taken away: still there, but on its way out. */
export const TO_REMOVE_OPACITY = 0.55

/** A `removed_on` day is set (the element was taken away). */
export const REMOVED_EXPR = ['==', ['typeof', ['get', 'removed_on']], 'string'] as const

/** MapLibre expression twin of isToRemove. */
export const TO_REMOVE_EXPR = [
  'all',
  ['==', ['get', 'to_remove'], true],
  ['!', REMOVED_EXPR],
  ['!', PLANNED_EXPR],
  ['!', ['in', ['get', 'layer'], ['literal', [...ANNOTATION_LAYERS]]]],
  ['!', ['all', ['==', ['get', 'layer'], 'plants'], ['==', ['get', 'kind'], 'plant']]],
] as const

/**
 * The editor's mode (« Existant » or « Projet », map/time/mode), handed to
 * the map's paint as the MapLibre global state `designMode`.
 */
export const DESIGN_MODE_STATE = 'designMode'

/**
 * Whether the editor presents the project as a designer's plan
 * (map/presentation/render), handed to the paint as the MapLibre global
 * state `presentRender`.
 */
export const PRESENT_RENDER_STATE = 'presentRender'

/** True while the plan rendering is on. */
export const IN_PRESENT_RENDER = ['==', ['global-state', PRESENT_RENDER_STATE], true] as const

/**
 * Whether the editor draws the land as a designer's base plan while one
 * designs (map/drawn), handed to the paint as the MapLibre global state
 * `drawnView`.
 */
export const DRAWN_VIEW_STATE = 'drawnView'

/** True while the drawn view is on. */
export const IN_DRAWN_VIEW = ['==', ['global-state', DRAWN_VIEW_STATE], true] as const

/**
 * True while the map looks like a designer's plan: presenting the project,
 * or designing it in the drawn view. Crowns as washes, what is there in
 * grey, water in slate, paths as ribbons, the project drawn solid. What the
 * working tool still needs (names, numbers, icons, measures) is left to the
 * presentation alone, through IN_PRESENT_RENDER.
 */
export const IN_PLAN_LOOK = ['any', IN_PRESENT_RENDER, IN_DRAWN_VIEW] as const

/** Opacity of what is on the ground while the editor shows the project: still there, behind it. */
export const GROUND_IN_PROJECT_OPACITY = 0.45

/**
 * Paint factor: what stands on the ground (not a draft, a project, something
 * to take away or a note) fades while the editor shows « Projet ».
 */
export const GROUND_IN_PROJECT_FACTOR = [
  'case',
  [
    'all',
    ['==', ['global-state', DESIGN_MODE_STATE], 'project'],
    ['!=', ['coalesce', ['get', 'status'], 'active'], 'draft'],
    ['!', PLANNED_EXPR],
    ['!', TO_REMOVE_EXPR],
    ['!', ['in', ['get', 'layer'], ['literal', [...ANNOTATION_LAYERS]]]],
  ],
  GROUND_IN_PROJECT_OPACITY,
  1,
] as const
