import type { Map as MapLibreMap } from 'maplibre-gl'

/**
 * The order in which a plan reads, bottom to top: the terrain's outline,
 * then the surfaces and lines (zones, beds, paths, ponds…), then the plants
 * (trees already there and planted or planned crowns), then the points and
 * their glyphs, and the names last. A zone is a wash under the garden: it
 * must never veil a tree.
 *
 * Several modules add these layers, each « before » a neighbour that may not
 * be there yet, and a base map change or a fresh install adds some again on
 * top: the order drifts. `stackFeatureLayers` puts it back, and moves nothing
 * when it is already right, so it is safe on every `styledata`.
 */
export const FEATURE_STACK = [
  // The terrain's outline.
  'boundary-mask', 'boundary-fill', 'boundary-casing', 'boundary-line',
  // Surfaces and lines: zones and other generic shapes, then the library's.
  'features-fill', 'features-line',
  'drawing-fill', 'drawing-pattern', 'drawing-path-edge', 'drawing-path-ribbon', 'drawing-line-casing', 'drawing-line', 'drawing-line-arrow',
  // Plants: trees already there (true-size crowns), then the plants' crowns,
  // each sorted by strata within its layer (see PlantsOverlay).
  'drawing-crown',
  'plant-crowns-shadow', 'plant-crowns-fill', 'plant-crowns-reach', 'plant-crowns-support', 'plant-crowns-reach-line', 'plant-crowns-casing', 'plant-crowns-line', 'plant-trunks',
  // The same plants as watercolours, in the studio (map/studio/Garden).
  'studio-garden-crowns',
  // Points and their glyphs, over the crowns they mark.
  'features-point', 'drawing-point', 'drawing-icon',
  // The pen's ink (map/ink): a sketch is drawn over the plan, like on tracing paper.
  'ink-halo', 'ink-fill',
  // Names: measures, plants, then the other features (placed first, on top).
  'drawing-measure-label', 'plant-labels-text', 'features-label', 'zone-labels', 'zone-labels-line',
]

/**
 * The moves that put the stack's layers present in `order` (the map's layer
 * ids, bottom to top) in `FEATURE_STACK` order, right under the first other
 * layer above the highest of them; [] when they already are in order.
 * Layers outside the stack keep their place: those below stay below, those
 * above (selection, photos, pending updates…) stay above.
 */
export function stackMoves(order: string[]): { id: string; before: string | undefined }[] {
  const present = FEATURE_STACK.filter((id) => order.includes(id))
  const positions = present.map((id) => order.indexOf(id))
  if (positions.every((position, i) => i === 0 || positions[i - 1] < position)) return []
  const top = Math.max(...positions)
  const stack = new Set(FEATURE_STACK)
  const before = order.slice(top + 1).find((id) => !stack.has(id))
  return present.map((id) => ({ id, before }))
}

/**
 * Whether `ids` (layers meant to sit over the stack, in that order) must be
 * raised: true when one of them is missing from its place right after the
 * previous one, or when a stack layer lies above them. Layers outside the
 * stack may stay above. False when nothing needs to move, so a caller on
 * every `styledata` moves nothing, and does not cause the next one.
 */
export function mustRaise(order: string[], ids: string[]): boolean {
  const positions = ids.map((id) => order.indexOf(id))
  if (positions.some((position) => position < 0)) return false
  if (positions.some((position, i) => i > 0 && position !== positions[i - 1] + 1)) return true
  const stack = new Set(FEATURE_STACK)
  return order.slice(positions[positions.length - 1] + 1).some((id) => stack.has(id))
}

/** Puts the feature layers back in reading order (see FEATURE_STACK). */
export function stackFeatureLayers(map: MapLibreMap) {
  if (!map.getStyle()) return
  for (const { id, before } of stackMoves(map.getLayersOrder())) map.moveLayer(id, before)
}
