import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { Feature, FeatureCollection, Geometry, MultiPolygon } from 'geojson'
import { bbox as turfBbox, pointOnFeature } from '@turf/turf'
import { BOUNDARY_SOURCE, boundaryMask } from '@/map/layers/boundary'
import { ensureLabelBackground, markerLabel } from '@/map/layers/labels'

/**
 * A territory's dossier on the map. A lead on private or agricultural land
 * whose farmer has not said yes is a fuzzy zone (a blurred halo, never a
 * line on a parcel); a lead on public land, or agreed, is a sharp outline.
 * Markers are dots coloured by their proof: computed (attention), seen on
 * site (alive), confirmed (plum). A draft is paler, with an amber ring.
 * A sub-basin is a thin outline under everything else, washed by its
 * priority (act first, watch, later); one with no priority yet stays clear.
 * Outside the commune the land is veiled, so the eye stays on it (Michael,
 * 2026-11-30), and the commune's own limit is the strongest line.
 * The sub-basins where to act first carry their number (1, 2, 3, as in the
 * side column and the notebook), dated damage its year, and the sub-basin
 * opened in « Agir » a thicker outline while the others step back.
 */
export const ITEMS_SOURCE = 'territory-items'
export const TEAM_MAPS_SOURCE = 'territory-team-maps'
export const FOCUS_SOURCE = 'territory-focus'
export const RANKS_SOURCE = 'territory-basin-ranks'

export type MapItem = {
  id: number
  kind: 'basin' | 'marker' | 'lead'
  status: string
  geometry: Geometry
  proof?: string | null
  sharp?: boolean | null
  /** A sub-basin's priority, set or derived (TerritoryNotebook#basin_priority). */
  priority?: string | null
  /** 1, 2, 3 on the sub-basins where to act first. */
  rank?: number | null
  /** A dated marker's year, written beside its dot. */
  year?: string | null
  title: string
}

const LEAF = '#6d7a00'
const LEAF_LIGHT = '#c2cf45'
const PRUNE = '#5b5781'
const HUMUS = '#c47f17'
const INK = '#1a1a1a'
const PRUNE_DEEP = '#2b2940'
const CLAY = '#b01a19'
const HUMUS_LIGHT = '#f4b44c'
const LICHEN = '#8a917a'

/** The colours of a sub-basin's priority, shared with the legend. */
export const PRIORITY_COLORS: Record<'high' | 'medium' | 'low', string> = { high: CLAY, medium: HUMUS_LIGHT, low: LICHEN }
/** How dark the land outside the commune is. */
export const FOCUS_VEIL = 0.5

export const ITEM_LAYER_IDS = [
  'territory-basin-fill', 'territory-basin-line',
  'territory-lead-fuzzy-area', 'territory-lead-fuzzy-line', 'territory-lead-fuzzy-point',
  'territory-lead-sharp-area', 'territory-lead-sharp-outline', 'territory-lead-sharp-line', 'territory-lead-sharp-point',
  'territory-marker', 'territory-selected', 'territory-basin-rank',
]

/** The box to frame a sub-basin opened in « Agir ». */
export function itemBounds(geometry: Geometry): [number, number, number, number] {
  const [w, s, e, n] = turfBbox(geometry)
  return [w, s, e, n]
}

function rankPoints(items: MapItem[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: items.filter((item) => item.kind === 'basin' && item.rank != null && item.geometry.type !== 'Point').map((item): Feature => ({
      type: 'Feature',
      geometry: pointOnFeature({ type: 'Feature', geometry: item.geometry, properties: {} }).geometry,
      properties: { id: item.id, rank: String(item.rank), priority: item.priority ?? 'none' },
    })),
  }
}

function collection(items: MapItem[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: items.map((item): Feature => ({
      type: 'Feature',
      id: item.id,
      geometry: item.geometry,
      properties: { id: item.id, kind: item.kind, draft: item.status === 'draft', proof: item.proof ?? 'computed', sharp: item.sharp === true, priority: item.priority ?? 'none', year: item.year ?? '', title: item.title },
    })),
  }
}

const isLead = ['==', ['get', 'kind'], 'lead']
const isSharp = ['==', ['get', 'sharp'], true]
const geom = (type: string) => ['==', ['geometry-type'], type]
const opacity = (full: number) => ['case', ['get', 'draft'], full * 0.55, full]

export function installTerritoryItems(map: MapLibreMap, items: MapItem[], selectedId: number | null, boundary: MultiPolygon | null = null, openBasin: number | null = null) {
  const data = collection(items)
  const ranks = rankPoints(items)
  const rankSource = map.getSource(RANKS_SOURCE) as GeoJSONSource | undefined
  if (rankSource) rankSource.setData(ranks)
  else map.addSource(RANKS_SOURCE, { type: 'geojson', data: ranks })
  const mask = boundaryMask(boundary)
  const focus = map.getSource(FOCUS_SOURCE) as GeoJSONSource | undefined
  if (focus) focus.setData(mask)
  else map.addSource(FOCUS_SOURCE, { type: 'geojson', data: mask })
  // The terrain's soft plum wash would dull the whole commune's photo.
  if (map.getLayer('boundary-fill')) map.setPaintProperty('boundary-fill', 'fill-opacity', 0)
  const source = map.getSource(ITEMS_SOURCE) as GeoJSONSource | undefined
  if (source) {
    source.setData(data)
  } else {
    map.addSource(ITEMS_SOURCE, { type: 'geojson', data })
    const isBasin = ['==', ['get', 'kind'], 'basin']
    const priorityColor = ['match', ['get', 'priority'], 'high', CLAY, 'medium', HUMUS_LIGHT, 'low', LICHEN, '#ffffff']
    map.addLayer({ id: 'territory-basin-fill', type: 'fill', source: ITEMS_SOURCE,
      filter: ['all', isBasin, ['!=', ['get', 'priority'], 'none']] as never,
      paint: { 'fill-color': priorityColor as never, 'fill-opacity': ['match', ['get', 'priority'], 'high', 0.34, 'medium', 0.26, 0.14] as never } })
    map.addLayer({ id: 'territory-basin-casing', type: 'line', source: ITEMS_SOURCE,
      filter: isBasin as never,
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 3, 'line-opacity': opacity(0.6) as never } })
    map.addLayer({ id: 'territory-basin-line', type: 'line', source: ITEMS_SOURCE,
      filter: isBasin as never,
      layout: { 'line-join': 'round' },
      paint: { 'line-color': ['match', ['get', 'priority'], 'high', CLAY, PRUNE] as never, 'line-width': ['match', ['get', 'priority'], 'high', 2, 1.2] as never, 'line-opacity': opacity(0.9) as never } })
    // Outside the commune, the land is veiled; its limit is the strongest line.
    if (map.getSource(BOUNDARY_SOURCE)) {
      map.addLayer({ id: 'territory-focus-mask', type: 'fill', source: FOCUS_SOURCE, paint: { 'fill-color': INK, 'fill-opacity': FOCUS_VEIL } })
      map.addLayer({ id: 'territory-commune-casing', type: 'line', source: BOUNDARY_SOURCE,
        layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 } })
      map.addLayer({ id: 'territory-commune-line', type: 'line', source: BOUNDARY_SOURCE,
        layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': PRUNE_DEEP, 'line-width': 3.5 } })
    }
    // Fuzzy zones: the blur says « somewhere around here », not « this parcel ».
    map.addLayer({ id: 'territory-lead-fuzzy-area', type: 'fill', source: ITEMS_SOURCE,
      filter: ['all', isLead, ['!', isSharp], geom('Polygon')] as never,
      paint: { 'fill-color': LEAF_LIGHT, 'fill-opacity': opacity(0.3) as never } })
    map.addLayer({ id: 'territory-lead-fuzzy-line', type: 'line', source: ITEMS_SOURCE,
      filter: ['all', isLead, ['!', isSharp], ['!=', ['geometry-type'], 'Point']] as never,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': LEAF_LIGHT, 'line-width': 22, 'line-blur': 14, 'line-opacity': opacity(0.75) as never } })
    map.addLayer({ id: 'territory-lead-fuzzy-point', type: 'circle', source: ITEMS_SOURCE,
      filter: ['all', isLead, ['!', isSharp], geom('Point')] as never,
      paint: { 'circle-color': LEAF_LIGHT, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 18, 16, 48] as never, 'circle-blur': 0.8, 'circle-opacity': opacity(0.8) as never } })
    // Sharp outlines: public land, or the farmer said yes.
    map.addLayer({ id: 'territory-lead-sharp-area', type: 'fill', source: ITEMS_SOURCE,
      filter: ['all', isLead, isSharp, geom('Polygon')] as never,
      paint: { 'fill-color': LEAF, 'fill-opacity': opacity(0.25) as never } })
    map.addLayer({ id: 'territory-lead-sharp-outline', type: 'line', source: ITEMS_SOURCE,
      filter: ['all', isLead, isSharp, geom('Polygon')] as never,
      paint: { 'line-color': LEAF, 'line-width': 2.5, 'line-opacity': opacity(1) as never } })
    map.addLayer({ id: 'territory-lead-sharp-casing', type: 'line', source: ITEMS_SOURCE,
      filter: ['all', isLead, isSharp, ['!=', ['geometry-type'], 'Point']] as never,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': opacity(0.9) as never } })
    map.addLayer({ id: 'territory-lead-sharp-line', type: 'line', source: ITEMS_SOURCE,
      filter: ['all', isLead, isSharp, geom('LineString')] as never,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': LEAF, 'line-width': 4, 'line-opacity': opacity(1) as never } })
    map.addLayer({ id: 'territory-lead-sharp-point', type: 'circle', source: ITEMS_SOURCE,
      filter: ['all', isLead, isSharp, geom('Point')] as never,
      paint: { 'circle-color': LEAF, 'circle-radius': 7, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2, 'circle-opacity': opacity(1) as never } })
    map.addLayer({ id: 'territory-marker', type: 'circle', source: ITEMS_SOURCE,
      filter: ['==', ['get', 'kind'], 'marker'] as never,
      paint: {
        'circle-color': ['match', ['get', 'proof'], 'confirmed', PRUNE, 'seen', LEAF, HUMUS] as never,
        'circle-radius': 6.5,
        'circle-stroke-color': ['case', ['get', 'draft'], HUMUS, '#ffffff'] as never,
        'circle-stroke-width': ['case', ['get', 'draft'], 3, 2] as never,
        'circle-opacity': opacity(1) as never,
      } })
    // The year beside a dated marker: the memory of the place, read at a glance.
    ensureLabelBackground(map)
    const year = markerLabel(['get', 'year'], { 'text-size': 12, 'text-font': ['Noto Sans Bold'], 'text-anchor': 'left', 'text-offset': [0.9, 0], 'text-optional': true })
    map.addLayer({ id: 'territory-marker-year', type: 'symbol', source: ITEMS_SOURCE, minzoom: 11,
      filter: ['all', ['==', ['get', 'kind'], 'marker'], ['!=', ['get', 'year'], '']] as never,
      layout: year.layout, paint: year.paint })
    // The number of a sub-basin where to act first, as in the side column.
    map.addLayer({ id: 'territory-basin-rank', type: 'circle', source: RANKS_SOURCE,
      paint: { 'circle-color': '#ffffff', 'circle-radius': 13, 'circle-stroke-width': 2.5,
        'circle-stroke-color': ['match', ['get', 'priority'], 'high', CLAY, 'medium', HUMUS, PRUNE] as never } })
    map.addLayer({ id: 'territory-basin-rank-label', type: 'symbol', source: RANKS_SOURCE,
      layout: { 'text-field': ['get', 'rank'], 'text-font': ['Noto Sans Bold'], 'text-size': 15, 'text-allow-overlap': true, 'icon-allow-overlap': true },
      paint: { 'text-color': ['match', ['get', 'priority'], 'high', CLAY, 'medium', HUMUS, PRUNE] as never } })
    map.addLayer({ id: 'territory-selected', type: 'circle', source: ITEMS_SOURCE,
      filter: ['==', ['get', 'id'], -1] as never,
      paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 14, 'circle-stroke-color': INK, 'circle-stroke-width': 2 } })
  }
  map.setFilter('territory-selected', ['all', ['==', ['get', 'id'], selectedId ?? -1], geom('Point')] as never)
  // The sub-basin opened in « Agir » stands out; the others step back.
  const isOpen = ['==', ['get', 'id'], openBasin ?? -1]
  map.setPaintProperty('territory-basin-line', 'line-width', (openBasin == null
    ? ['match', ['get', 'priority'], 'high', 2, 1.2]
    : ['case', isOpen, 4, 1]) as never)
  map.setPaintProperty('territory-basin-line', 'line-color', (openBasin == null
    ? ['match', ['get', 'priority'], 'high', CLAY, PRUNE]
    : ['case', isOpen, PRUNE_DEEP, ['match', ['get', 'priority'], 'high', CLAY, PRUNE]]) as never)
  map.setPaintProperty('territory-basin-fill', 'fill-opacity', (openBasin == null
    ? ['match', ['get', 'priority'], 'high', 0.34, 'medium', 0.26, 0.14]
    : ['case', isOpen, ['match', ['get', 'priority'], 'high', 0.2, 'medium', 0.18, 0.12], 0.08]) as never)
}

/** The team's own maps inside the commune: where the design already goes on. */
export function installTeamMaps(map: MapLibreMap, maps: { id: number; name: string; boundary: MultiPolygon | null }[], visible: boolean) {
  const data: FeatureCollection = {
    type: 'FeatureCollection',
    features: maps.filter((m) => m.boundary).map((m) => ({ type: 'Feature', geometry: m.boundary as MultiPolygon, properties: { id: m.id, name: m.name } })),
  }
  const source = map.getSource(TEAM_MAPS_SOURCE) as GeoJSONSource | undefined
  if (source) source.setData(data)
  else {
    map.addSource(TEAM_MAPS_SOURCE, { type: 'geojson', data })
    map.addLayer({ id: 'territory-team-maps-fill', type: 'fill', source: TEAM_MAPS_SOURCE, paint: { 'fill-color': PRUNE, 'fill-opacity': 0.15 } })
    map.addLayer({ id: 'territory-team-maps-line', type: 'line', source: TEAM_MAPS_SOURCE, paint: { 'line-color': PRUNE, 'line-width': 1.5, 'line-dasharray': [2, 1] } })
  }
  for (const id of ['territory-team-maps-fill', 'territory-team-maps-line']) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
}
