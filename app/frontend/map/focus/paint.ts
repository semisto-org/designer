/**
 * « Mettre en avant » on the map: a few elements stay as they are, the rest
 * fades (« Les montrer sur la carte », « Montre-moi ») or almost leaves
 * (« Isoler ce massif »). The paint reads two MapLibre global states, so a
 * change costs no data reload: `focusIds` (the ids kept, or null for none)
 * and `focusDim` (the opacity of the rest). Kept free of React and of
 * MapLibre for node:test.
 */

export const FOCUS_IDS_STATE = 'focusIds'
export const FOCUS_DIM_STATE = 'focusDim'

/** The rest at half strength: what is shown stands out, the place stays readable. */
export const DIM_OPACITY = 0.5
/** Isolating a bed: the rest is a ghost, enough to keep one's bearings. */
export const ISOLATE_OPACITY = 0.12

/**
 * Sources whose features carry the map element's id: the features source
 * (`id`) and the plants overlay's own (`featureId`, see PlantsOverlay).
 */
export const FOCUS_SOURCES = ['features', 'plant-crowns', 'plant-labels', 'plant-numbers', 'plant-trunks']

const ELEMENT_ID = ['coalesce', ['get', 'featureId'], ['get', 'id']]

/** Paint factor: 1 when nothing is put forward or for an element kept, else the dim opacity. */
export const FOCUS_FACTOR = [
  'case',
  ['!=', ['typeof', ['global-state', FOCUS_IDS_STATE]], 'array'], 1,
  ['in', ELEMENT_ID, ['global-state', FOCUS_IDS_STATE]], 1,
  ['coalesce', ['global-state', FOCUS_DIM_STATE], DIM_OPACITY],
]

/** The opacity paint properties of each kind of layer. */
export const OPACITY_PROPERTIES: Record<string, string[]> = {
  fill: ['fill-opacity'],
  line: ['line-opacity'],
  circle: ['circle-opacity', 'circle-stroke-opacity'],
  symbol: ['text-opacity', 'icon-opacity'],
}

const MARK = FOCUS_IDS_STATE

/** Whether this paint value already carries the focus factor. */
export function isWrapped(value: unknown): boolean {
  return JSON.stringify(value ?? null).includes(`"${MARK}"`)
}

const isZoomInput = (input: unknown) => Array.isArray(input) && input[0] === 'zoom'

/**
 * The paint value multiplied by the focus factor, or null when it cannot be
 * (a legacy `{ stops }` function). A zoom curve must stay the outermost
 * expression in MapLibre: its outputs are multiplied one by one.
 */
export function withFocus(value: unknown): unknown {
  if (isWrapped(value)) return value
  if (value == null) return FOCUS_FACTOR
  if (typeof value === 'number') return ['*', value, FOCUS_FACTOR]
  if (!Array.isArray(value)) return null
  const [op] = value
  if ((op === 'interpolate' || op === 'interpolate-hcl' || op === 'interpolate-lab') && isZoomInput(value[2])) {
    return value.map((part, index) => (index >= 4 && index % 2 === 0 ? ['*', part, FOCUS_FACTOR] : part))
  }
  if (op === 'step' && isZoomInput(value[1])) {
    return value.map((part, index) => (index >= 2 && index % 2 === 0 ? ['*', part, FOCUS_FACTOR] : part))
  }
  return ['*', value, FOCUS_FACTOR]
}

type LayerLike = { id: string; type: string; source?: unknown }
type Paintable = {
  getStyle(): { layers?: LayerLike[] } | undefined
  getPaintProperty(layer: string, name: string): unknown
  setPaintProperty(layer: string, name: string, value: unknown): void
}

/**
 * Gives every layer drawn from a focus source the factor, once: layers added
 * later (a style change, an overlay mounted after) get it at the next call.
 * Returns how many paint properties changed.
 */
export function wrapFocusLayers(map: Paintable): number {
  let changed = 0
  for (const layer of map.getStyle()?.layers ?? []) {
    if (typeof layer.source !== 'string' || !FOCUS_SOURCES.includes(layer.source)) continue
    for (const name of OPACITY_PROPERTIES[layer.type] ?? []) {
      const current = map.getPaintProperty(layer.id, name)
      if (isWrapped(current)) continue
      const next = withFocus(current)
      if (next == null) continue
      try {
        map.setPaintProperty(layer.id, name, next)
        changed++
      } catch {
        // A paint MapLibre refuses to combine: that layer simply does not fade.
      }
    }
  }
  return changed
}
