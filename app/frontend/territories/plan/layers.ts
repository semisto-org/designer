import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { BOUNDARY_SOURCE } from '@/map/layers/boundary'
import { PAPER } from '@/territories/model'
import { stretchAt } from '@/territories/modelView'
import { DAM_INK, INKS, INK_OF_KIND, WOOD_INK } from '@/territories/plan/ink'
import type { PlanKind } from '@/types/territories'

/**
 * What the plan makes of the land, painted on the maquette's photo like the
 * washes of a field map: today's woods and every field with living soils;
 * over them the fields that change, the valleys given back, the strips
 * between the woods; the basins hatched in blue, for they are meadows most
 * of the year; their dams raised. Lines tell the hedges from afar, where
 * their trees are too small to be seen.
 */
const SOURCE = 'plan'
const HATCH = 'plan-hatch'
const AREAS: PlanKind[] = ['wet', 'way', 'link', 'edge', 'orchard', 'forest', 'garden']
export const PLAN_LAYERS = ['plan-paper', 'plan-woods', 'plan-soils', 'plan-areas', 'plan-outlines', 'plan-basins', 'plan-basin-edges', 'plan-lines', 'plan-ponds', 'plan-dams']
/** Those a click asks about, what lies on top first. */
export const ASKED_LAYERS = ['plan-dams', 'plan-ponds', 'plan-basins', 'plan-lines', 'plan-areas', 'plan-soils']

const kind = (...kinds: string[]): ExpressionSpecification => ['match', ['get', 'kind'], kinds, true, false]

export function layPlan(map: MapLibreMap, data: string, attribution: string | undefined): () => void {
  if (!map.hasImage(HATCH)) map.addImage(HATCH, hatch(INKS.basin), { pixelRatio: 2 })
  map.addSource(SOURCE, { type: 'geojson', data, attribution, tolerance: 0.2 })
  const under = map.getLayer('model-shade') ? 'model-shade' : undefined
  // From afar the photo is hardly more than a tint on the paper; close by, the land itself shows.
  if (map.getSource(BOUNDARY_SOURCE)) map.addLayer({ id: 'plan-paper', type: 'fill', source: BOUNDARY_SOURCE, paint: { 'fill-color': PAPER, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 11.5, 0.62, 15, 0.12] } }, under)
  map.addLayer({ id: 'plan-woods', type: 'fill', source: SOURCE, filter: kind('wood'), paint: { 'fill-color': WOOD_INK, 'fill-antialias': false, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 11.5, 0.6, 15, 0.2] } }, under)
  map.addLayer({ id: 'plan-soils', type: 'fill', source: SOURCE, filter: kind('soils'), paint: { 'fill-color': INKS.soils, 'fill-antialias': false } }, under)
  map.addLayer({ id: 'plan-areas', type: 'fill', source: SOURCE, filter: kind(...AREAS), paint: { 'fill-color': INK_OF_KIND, 'fill-antialias': false } }, under)
  map.addLayer({ id: 'plan-outlines', type: 'line', source: SOURCE, filter: kind(...AREAS), layout: { 'line-join': 'round' }, paint: { 'line-color': INK_OF_KIND, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.4, 15, 1.8] } }, under)
  map.addLayer({ id: 'plan-basins', type: 'fill', source: SOURCE, filter: kind('basin'), paint: { 'fill-pattern': HATCH } }, under)
  map.addLayer({ id: 'plan-basin-edges', type: 'line', source: SOURCE, filter: kind('basin'), layout: { 'line-join': 'round' }, paint: { 'line-color': INKS.basin, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 15, 3] } }, under)
  map.addLayer({ id: 'plan-lines', type: 'line', source: SOURCE, filter: kind('hedge', 'row'), layout: { 'line-cap': 'round' }, paint: { 'line-color': INK_OF_KIND, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 11, 0.5, 14, 1.4, 17, 6] } }, under)
  map.addLayer({ id: 'plan-ponds', type: 'circle', source: SOURCE, filter: kind('pond'), paint: { 'circle-color': INKS.pond, 'circle-pitch-alignment': 'map', 'circle-radius': ['interpolate', ['exponential', 1.7], ['zoom'], 11, 0.8, 14, 2.6, 17, 12] } }, under)
  // Stretched as the relief they stand on is.
  map.addLayer({ id: 'plan-dams', type: 'fill-extrusion', source: SOURCE, filter: kind('dam'), paint: { 'fill-extrusion-color': DAM_INK, 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], ...[12.5, 14, 15.5].flatMap((zoom) => [zoom, ['*', ['get', 'high_m'], stretchAt(zoom).relief]])] as unknown as ExpressionSpecification, 'fill-extrusion-opacity': 0.95 } })
  brighten(map, null)
  return () => {
    for (const id of PLAN_LAYERS) if (map.getLayer(id)) map.removeLayer(id)
    if (map.getSource(SOURCE)) map.removeSource(SOURCE)
    if (map.hasImage(HATCH)) map.removeImage(HATCH)
  }
}

/** One kind stands out, the others step back; null: all of them. */
export function brighten(map: MapLibreMap, only: PlanKind | null) {
  const share = (usual: number, strong: number): ExpressionSpecification | number => (only ? ['match', ['get', 'kind'], only === 'basin' ? ['basin', 'dam'] : only, strong, usual * 0.25] : usual)
  const paint = (id: string, property: string, value: ExpressionSpecification | number) => { if (map.getLayer(id)) map.setPaintProperty(id, property as 'fill-opacity', value) }
  paint('plan-soils', 'fill-opacity', share(0.28, 0.6))
  paint('plan-areas', 'fill-opacity', share(0.65, 0.85))
  paint('plan-outlines', 'line-opacity', share(0.9, 1))
  paint('plan-basins', 'fill-opacity', share(0.9, 1))
  paint('plan-basin-edges', 'line-opacity', share(1, 1))
  paint('plan-lines', 'line-opacity', share(0.85, 1))
  paint('plan-ponds', 'circle-opacity', share(0.9, 1))
}

/** Slanted strokes, as on a map drawn by hand. */
function hatch(colour: string): ImageData {
  const size = 24
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D
  pen.globalAlpha = 0.3
  pen.fillStyle = colour
  pen.fillRect(0, 0, size, size)
  pen.globalAlpha = 1
  pen.strokeStyle = colour
  pen.lineWidth = 5
  for (const at of [-size, 0, size]) {
    pen.beginPath()
    pen.moveTo(at - 4, size + 4)
    pen.lineTo(at + size + 4, -4)
    pen.stroke()
  }
  return pen.getImageData(0, 0, size, size)
}
