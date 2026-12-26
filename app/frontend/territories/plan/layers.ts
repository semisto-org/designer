import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { BOUNDARY_SOURCE } from '@/map/layers/boundary'
import { DETAIL_LAYER } from '@/territories/maquette/detailLayer'
import { PAPER } from '@/territories/model'
import { stretchAt } from '@/territories/modelView'
import { DAM_INK, INKS, INK_OF_KIND, WATER_INK, WOOD_INK, rowInk } from '@/territories/plan/ink'
import { DAM_LAYER, DamLayer } from '@/territories/works/damLayer'
import type { PlanDrawing } from '@/territories/works/drawing'
import { LABELS } from '@/territories/works/labels'
import type { PlanKind } from '@/types/territories'

/**
 * What the plan makes of the land, painted on the maquette's photo like the
 * washes of a field map: today's woods and every field with living soils;
 * over them the fields that change, the valleys given back, the strips
 * between the woods; the basins hatched in blue, for they are meadows most
 * of the year; their dams raised. Lines tell the hedges from afar, where
 * their trees are too small to be seen; the ditch runs on their uphill side.
 *
 * `rain`: while the storm runs over it, the works that hold the water stand
 * out and the fields step back; no paper, for the water is what is painted.
 */
export type Look = 'plan' | 'rain'
const SOURCE = 'plan'
const HATCH = 'plan-hatch'
const AREAS: PlanKind[] = ['wet', 'way', 'link', 'edge', 'orchard', 'forest', 'garden', 'alley']
/** What each layer shows: how opaque, and what it is when its kind stands out. */
const PAINTS: Record<string, [property: string, usual: number, strong: number, rain: number]> = {
  'plan-woods': ['fill-opacity', 0.5, 0.5, 0],
  'plan-soils': ['fill-opacity', 0.28, 0.6, 0],
  'plan-areas': ['fill-opacity', 0.65, 0.85, 0.4],
  'plan-outlines': ['line-opacity', 0.9, 1, 0.75],
  'plan-basins': ['fill-opacity', 0.9, 1, 0.9],
  'plan-basin-edges': ['line-opacity', 1, 1, 1],
  'plan-ditches': ['line-opacity', 0.75, 1, 0.9],
  'plan-lines': ['line-opacity', 0.85, 1, 0.85],
  'plan-rows': ['line-opacity', 0.9, 1, 0.6],
  'plan-brooks': ['line-opacity', 0.8, 1, 0.9],
  'plan-water': ['fill-opacity', 0.85, 1, 0.9],
  'plan-water-edges': ['line-opacity', 0.9, 1, 0.9],
  'plan-ponds': ['circle-opacity', 0.9, 1, 0.9],
  'plan-dots': ['circle-opacity', 0.95, 1, 0.95],
  'plan-crests': ['line-opacity', 0.9, 1, 1],
}
const PLAN_LAYERS = ['plan-paper', ...Object.keys(PAINTS), 'plan-dams', DAM_LAYER]
/** Those a click asks about, what lies on top first. */
export const ASKED_LAYERS = [LABELS, 'plan-dams', 'plan-crests', 'plan-dots', 'plan-water', 'plan-ponds', 'plan-basins', 'plan-lines', 'plan-rows', 'plan-areas', 'plan-soils']
/** What is drawn for a work under another name. */
const PART_OF: Record<string, PlanKind> = { dam: 'basin', crest: 'basin', dot: 'basin', water: 'pond', brook: 'wet', ditch: 'hedge', rows: 'alley' }
export const workOf = (kind: string): PlanKind => PART_OF[kind] ?? (kind as PlanKind)

const kind = (...kinds: string[]): ExpressionSpecification => ['match', ['get', 'kind'], kinds, true, false]
/** A width in metres on the ground, never under so many points. */
const wide = (metres: number, least: number): ExpressionSpecification => ['interpolate', ['exponential', 2], ['zoom'], 11, least, 14, Math.max(least, metres * 0.17), 18, metres * 2.7]

export function layPlan(map: MapLibreMap, drawing: PlanDrawing, { attribution, look, level }: { attribution: string | undefined; look: Look; level: number }): () => void {
  if (!map.hasImage(HATCH)) map.addImage(HATCH, hatch(INKS.basin), { pixelRatio: 2 })
  map.addSource(SOURCE, { type: 'geojson', data: drawing.shapes, attribution, tolerance: 0.2 })
  const under = map.getLayer('model-shade') ? 'model-shade' : undefined
  // From afar the photo is hardly more than a tint on the paper; close by, the land itself shows.
  if (look === 'plan' && map.getSource(BOUNDARY_SOURCE)) map.addLayer({ id: 'plan-paper', type: 'fill', source: BOUNDARY_SOURCE, paint: { 'fill-color': PAPER, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 11.5, 0.62, 15, 0.12] } }, under)
  map.addLayer({ id: 'plan-woods', type: 'fill', source: SOURCE, filter: kind('wood'), paint: { 'fill-color': WOOD_INK, 'fill-antialias': false } }, under)
  map.addLayer({ id: 'plan-soils', type: 'fill', source: SOURCE, filter: kind('soils'), paint: { 'fill-color': INKS.soils, 'fill-antialias': false } }, under)
  map.addLayer({ id: 'plan-areas', type: 'fill', source: SOURCE, filter: kind(...AREAS), paint: { 'fill-color': INK_OF_KIND, 'fill-antialias': false } }, under)
  map.addLayer({ id: 'plan-outlines', type: 'line', source: SOURCE, filter: kind(...AREAS), layout: { 'line-join': 'round' }, paint: { 'line-color': INK_OF_KIND, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.4, 15, 1.8] } }, under)
  map.addLayer({ id: 'plan-brooks', type: 'line', source: SOURCE, filter: kind('brook'), layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': WATER_INK, 'line-width': wide(4, 0.8) } }, under)
  map.addLayer({ id: 'plan-basins', type: 'fill', source: SOURCE, filter: kind('basin'), paint: { 'fill-pattern': HATCH } }, under)
  map.addLayer({ id: 'plan-basin-edges', type: 'line', source: SOURCE, filter: kind('basin'), layout: { 'line-join': 'round' }, paint: { 'line-color': INKS.basin, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 15, 3] } }, under)
  // The water comes to a hedge on the left of its line (native/flood/slopes.h).
  map.addLayer({ id: 'plan-ditches', type: 'line', source: SOURCE, filter: kind('ditch'), minzoom: 14, layout: { 'line-cap': 'round' }, paint: { 'line-color': WATER_INK, 'line-width': wide(2, 0.8), 'line-offset': ['interpolate', ['exponential', 2], ['zoom'], 14, -0.8, 18, -13] } }, under)
  map.addLayer({ id: 'plan-lines', type: 'line', source: SOURCE, filter: kind('hedge', 'row'), layout: { 'line-cap': 'round' }, paint: { 'line-color': INK_OF_KIND, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 11, 0.5, 14, 1.4, 17, 6] } }, under)
  map.addLayer({ id: 'plan-rows', type: 'line', source: SOURCE, filter: kind('rows'), minzoom: 13, layout: { 'line-cap': 'round' }, paint: { 'line-color': rowInk(), 'line-width': wide(2, 0.6) } }, under)
  map.addLayer({ id: 'plan-water', type: 'fill', source: SOURCE, filter: kind('water'), minzoom: 13.5, paint: { 'fill-color': INKS.pond } }, under)
  map.addLayer({ id: 'plan-water-edges', type: 'line', source: SOURCE, filter: kind('water'), minzoom: 13.5, paint: { 'line-color': INKS.way, 'line-width': wide(1.5, 0.8) } }, under)
  // From afar a pond and a basin are too small to see: a drop, a dot.
  map.addLayer({ id: 'plan-ponds', type: 'circle', source: SOURCE, filter: kind('pond'), ...(drawing.spots.length ? { maxzoom: 14.5 } : {}), paint: { 'circle-color': INKS.pond, 'circle-pitch-alignment': 'map', 'circle-radius': ['interpolate', ['exponential', 1.7], ['zoom'], 11, 0.9, 14, 2.6, 17, 12] } }, under)
  if (drawing.crests.length) {
    map.addLayer({ id: 'plan-crests', type: 'line', source: SOURCE, filter: kind('crest'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': DAM_INK, 'line-width': wide(8, 2) } }, under)
    map.addLayer(new DamLayer({ crests: drawing.crests, level, stretch: () => stretchAt(map.getZoom()) }), standing(map))
    map.addLayer({ id: 'plan-dots', type: 'circle', source: SOURCE, filter: kind('dot'), maxzoom: 14, paint: { 'circle-color': INKS.basin, 'circle-stroke-color': PAPER, 'circle-stroke-width': 1.5, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, ['+', 2, ['*', 0.02, ['sqrt', ['get', 'm3']]]], 14, ['+', 4, ['*', 0.04, ['sqrt', ['get', 'm3']]]]] } })
  } else {
    // Stretched as the relief they stand on is.
    map.addLayer({ id: 'plan-dams', type: 'fill-extrusion', source: SOURCE, filter: kind('dam'), paint: { 'fill-extrusion-color': DAM_INK, 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], ...[12.5, 14, 15.5].flatMap((zoom) => [zoom, ['*', ['get', 'high_m'], stretchAt(zoom).relief]])] as unknown as ExpressionSpecification, 'fill-extrusion-opacity': 0.95 } })
  }
  brighten(map, null, look)
  return () => {
    for (const id of PLAN_LAYERS) if (map.getLayer(id)) map.removeLayer(id)
    if (map.getSource(SOURCE)) map.removeSource(SOURCE)
    if (map.hasImage(HATCH)) map.removeImage(HATCH)
  }
}

/** Before what the plan's own things in relief go: the houses and trees; the water, drawn after them, covers their foot. */
export function standing(map: MapLibreMap): string | undefined {
  if (map.getLayer(DETAIL_LAYER)) return DETAIL_LAYER
  const layers = map.getStyle().layers.map(({ id }) => id)
  return layers[layers.indexOf('model-shade') + 1]
}

/** These kinds stand out and the others step back; null: all of them as they are; none: the land alone. */
export function brighten(map: MapLibreMap, only: PlanKind[] | null, look: Look = 'plan') {
  const drawn = only?.flatMap((name) => [name, ...Object.keys(PART_OF).filter((part) => PART_OF[part] === name)])
  for (const [id, [property, usual, strong, rain]] of Object.entries(PAINTS)) {
    if (!map.getLayer(id)) continue
    const rest = look === 'rain' ? rain : usual
    // The woods of today belong to every page of the story but the bare land's.
    const value: ExpressionSpecification | number = !drawn ? rest : !drawn.length ? 0 : id === 'plan-woods' ? rest : ['match', ['get', 'kind'], drawn, strong, rest * 0.2]
    map.setPaintProperty(id, property as 'fill-opacity', value)
    if (property === 'circle-opacity' && id === 'plan-dots') map.setPaintProperty(id, 'circle-stroke-opacity', value)
  }
  const dams = !drawn || drawn.includes('basin')
  for (const id of ['plan-dams', DAM_LAYER]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', dams ? 'visible' : 'none')
  if (map.getLayer('plan-paper')) map.setLayoutProperty('plan-paper', 'visibility', drawn && !drawn.length ? 'none' : 'visible')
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
