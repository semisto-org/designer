import type { Map as MapLibreMap, MapGeoJSONFeature, PointLike } from 'maplibre-gl'

// Which drawn element a click selects when several lie under the cursor:
// the most precise one wins. A plant (its dot or its name) beats the zone it
// sits in, a line beats the area around it, and of two nested zones the
// smaller one wins. MapLibre fires one listener per layer, so a listener per
// layer let the last one (the zone's fill) override the plant.

/** Layers that select something, from the most precise to the widest. */
export const PICK_LAYERS = [
  'plant-numbers-disc',
  'plant-numbers-text',
  'features-point',
  'plant-labels-text',
  'features-label',
  'zone-labels-line',
  'features-line',
  'zone-labels',
  'plant-crowns-fill',
  'features-fill',
] as const

/**
 * The rank of a hit. A surface's outline (drawn by `features-line` like a
 * path) counts as the surface: its edge must not beat a plant's crown or a
 * path that crosses it.
 */
const OUTLINE = 'features-outline'
const RANKS: string[] = [...PICK_LAYERS.slice(0, -1), OUTLINE, 'features-fill']

// Dots and names are small: a click a few pixels off still reaches them.
const TOLERANT_LAYERS = new Set<string>(['plant-numbers-disc', 'plant-numbers-text', 'features-point', 'plant-labels-text', 'features-label', 'zone-labels-line', 'zone-labels'])
export const TOLERANCE_PX = 6

export type Hit = { layer: string; id: number | null }

/** The id of the element to select among the hits, or null. */
export function pickFeature(hits: Hit[], areaOf: (id: number) => number = () => 0): number | null {
  let best: { rank: number; area: number; id: number } | null = null
  for (const hit of hits) {
    if (hit.id == null) continue
    const rank = RANKS.indexOf(hit.layer)
    if (rank < 0) continue
    const area = hit.layer === 'features-fill' || hit.layer === OUTLINE ? areaOf(hit.id) : 0
    if (!best || rank < best.rank || (rank === best.rank && area < best.area)) best = { rank, area, id: hit.id }
  }
  return best?.id ?? null
}

// Drawn elements carry their id as the feature id; the plant overlay's
// crowns, names and numbered pastilles carry it as `featureId`.
function hitOf(feature: MapGeoJSONFeature): Hit {
  const raw = feature.layer.id.startsWith('plant-') ? feature.properties?.featureId : feature.id
  const id = raw == null || raw === '' ? null : Number(raw)
  const type = feature.geometry?.type
  const outline = feature.layer.id === 'features-line' && (type === 'Polygon' || type === 'MultiPolygon')
  return { layer: outline ? OUTLINE : feature.layer.id, id: id != null && Number.isFinite(id) ? id : null }
}

type Pickable = Pick<MapLibreMap, 'getLayer' | 'queryRenderedFeatures'>

/** Everything selectable under a screen point (with a small margin for dots and names). */
export function hitsAt(map: Pickable, point: { x: number; y: number }): Hit[] {
  const present = PICK_LAYERS.filter((id) => map.getLayer(id))
  const tolerant = present.filter((id) => TOLERANT_LAYERS.has(id))
  const exact = present.filter((id) => !TOLERANT_LAYERS.has(id))
  const box: [PointLike, PointLike] = [[point.x - TOLERANCE_PX, point.y - TOLERANCE_PX], [point.x + TOLERANCE_PX, point.y + TOLERANCE_PX]]
  const found = [
    ...(tolerant.length ? map.queryRenderedFeatures(box, { layers: tolerant }) : []),
    ...(exact.length ? map.queryRenderedFeatures([point.x, point.y], { layers: exact }) : []),
  ]
  return found.map(hitOf)
}

/** Everything selectable drawn in a screen box (Shift+drag), even partly. */
export function hitsIn(map: Pickable, from: { x: number; y: number }, to: { x: number; y: number }): Hit[] {
  const present = PICK_LAYERS.filter((id) => map.getLayer(id))
  if (!present.length) return []
  const box: [PointLike, PointLike] = [[Math.min(from.x, to.x), Math.min(from.y, to.y)], [Math.max(from.x, to.x), Math.max(from.y, to.y)]]
  return map.queryRenderedFeatures(box, { layers: present }).map(hitOf)
}

/**
 * Overlays that take a click for themselves (a phase reopened over today's
 * map): while one of them answers true, the editor selects nothing there.
 */
export const clickClaimers = new Set<(point: { x: number; y: number }) => boolean>()
export const clickClaimed = (point: { x: number; y: number }) => [...clickClaimers].some((claims) => claims(point))

/** The element a click at this point selects, or null. */
export function featureAt(map: Pickable, point: { x: number; y: number }, areaOf?: (id: number) => number): number | null {
  return pickFeature(hitsAt(map, point), areaOf)
}
