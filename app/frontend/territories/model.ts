import * as maplibregl from 'maplibre-gl'
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { MultiPolygon, Polygon } from 'geojson'
import mlcontour from 'maplibre-contour'
import garamondLatin from '@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-normal.woff2?url'
import garamondLatinExt from '@fontsource-variable/eb-garamond/files/eb-garamond-latin-ext-wght-normal.woff2?url'
import { boundaryMask } from '@/map/layers/boundary'
import { currentLocale } from '@/lib/locale'
import { DETAIL_LAYER, DetailLayer } from '@/territories/maquette/detailLayer'
import { groundTiles } from '@/territories/modelGround'
import { MODEL_EXAGGERATION, VOLUME_EXAGGERATION, modelCamera, neighbourhood, stretchAt } from '@/territories/modelView'
import type { BBox } from '@/types'
import type { DetailedModel, ModelTerrain } from '@/types/territories'

/**
 * « La maquette de la commune »: the commune in relief, tilted like a model
 * on a table. Inside its limit, the aerial photo of the base layer; around
 * it, the land turns into a paper topographic map (shaded relief, contour
 * lines, rivers and the main roads), so the eye stays on the commune while
 * the water that comes from the neighbours, and goes to them, stays
 * readable. The commune's limit is a pale band; its villages carry their
 * names in white, the neighbouring places theirs in small capitals on the
 * paper; far away the land fades into a soft haze.
 *
 * On a computer that can carry it, the woods and hedges stand on that relief
 * at their measured height (modelGround.ts), and the houses up close. Once
 * the commune's detailed model is built (Maquette::Build on the server), its
 * own relief at 1 m, roofs and trees take over (maquette/detailLayer.ts).
 *
 * The relief is coarse (about 30 m, Providers::TerrainTiles, relayed by our
 * server) and exaggerated so a Belgian valley can be read at all: it is a
 * picture to understand the place, never a measure. The fine relief of the
 * commune stays on the flat map and with the AI (catchments, flow axes).
 */

export const MODEL_PITCH = 50
const MODEL_BEARING = -12

const DEM_SOURCE = 'model-dem'
const SHADE_SOURCE = 'model-shade-dem'
const CONTOUR_SOURCE = 'model-contours'
const BASEMAP_SOURCE = 'model-basemap'
const OUTSIDE_SOURCE = 'model-outside'

// Place names in the notebook's serif: MapLibre draws them from our own font
// files, as the glyph server has no EB Garamond.
export const SERIF = 'EB Garamond SemiBold'
const FONT_FACES = {
  [SERIF]: [
    { url: garamondLatin, 'unicode-range': ['U+0000-00FF', 'U+0131', 'U+0152-0153', 'U+2000-206F'] },
    { url: garamondLatinExt, 'unicode-range': ['U+0100-0130', 'U+0132-0151', 'U+0154-02BA', 'U+1E00-1E9F'] },
  ],
}


/** OpenFreeMap's OpenMapTiles vector tiles: rivers, roads and place names. */
const BASEMAP_URL = 'https://tiles.openfreemap.org/planet'

// The paper of the notebook and its inks (Semisto loam, lichen and a soft
// water blue); the band of the commune is the paper's own cream, a shade
// warmer, as on a model's cut edge.
export const PAPER = '#efe8d8'
const PAPER_SHADOW = '#8f8470'
const PAPER_HIGHLIGHT = 'rgba(251, 248, 240, 0.3)' // stronger, it whitens the tree tops
const CONTOUR = '#94866c'
const WOOD = '#c9cfa9'
const BUILT = '#dfd3bd'
const WATER = '#b9d0d8'
const RIVER = '#86aabb'
const ROAD = '#fdfbf6'
const CARD = '#d3c3ab'
const BAND = '#f1dfb4'
const BAND_EDGE = '#c9b58a'
const NEIGHBOUR_INK = '#5f584c'
const HAZE = '#ebe5d8'
const SKY = '#cfdbe0'

/** The layers of the maquette, bottom to top; labels go above the dossier. */
export const MODEL_BASE_LAYERS = ['model-paper', 'model-woods', 'model-built', 'model-water', 'model-contours-minor', 'model-contours-major', 'model-waterways', 'model-lanes', 'model-roads', 'model-shade']
export const MODEL_LABEL_LAYERS = [DETAIL_LAYER, 'model-buildings', 'model-neighbours', 'model-villages']
/** The territory's own layers the maquette restyles (layers.ts). */
const VEIL = 'territory-focus-mask'
const CASING = 'territory-commune-casing'
const LINE = 'territory-commune-line'

// One DEM source per page: maplibre-contour registers a protocol on the
// MapLibre module, which must happen once.
let dem: InstanceType<typeof mlcontour.DemSource> | null = null
let demUrl: string | null = null
function demSource(terrain: ModelTerrain) {
  if (dem && demUrl === terrain.tiles) return dem
  dem = new mlcontour.DemSource({ url: terrain.tiles, encoding: terrain.encoding, maxzoom: terrain.maxZoom, worker: true, cacheSize: 200 })
  dem.setupMaplibre(maplibregl as never)
  demUrl = terrain.tiles
  return dem
}

/** A place's name in the interface language, else its local name. */
function placeName(): ExpressionSpecification {
  return ['coalesce', ['get', `name:${currentLocale()}`], ['get', 'name']]
}

/** A name's size, town then village: smaller from afar (a phone), full from zoom 11. */
function sizeByZoom(farTown: number, farVillage: number, town: number, village: number) {
  const size = (big: number, small: number) => ['match', ['get', 'class'], ['city', 'town'], big, small]
  return ['interpolate', ['linear'], ['zoom'], 9, size(farTown, farVillage), 11, size(town, village)] as never
}

/**
 * Whether this machine raises the woods and houses. A phone or a modest
 * computer keeps the photo on the bare relief: same map, lighter to turn.
 */
function standsVolumes() {
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8
  return window.innerWidth >= 768 && memory > 4 && (navigator.hardwareConcurrency || 8) > 4
}

/** Outside the commune. */
function outside(boundary: MultiPolygon): ExpressionSpecification {
  return ['!', ['within', boundary as never]] as ExpressionSpecification
}

function inside(boundary: MultiPolygon | Polygon): ExpressionSpecification {
  return ['within', boundary as never] as ExpressionSpecification
}

function install(map: MapLibreMap, terrain: ModelTerrain, detail: DetailedModel | null, boundary: MultiPolygon, bbox: BBox) {
  const volumes = standsVolumes()
  const tiles = detail?.tiles ?? null
  const before = map.getLayer('boundary-mask') ? 'boundary-mask' : undefined
  if (!map.getSource(DEM_SOURCE)) {
    const raster = { type: 'raster-dem' as const, ...groundTiles(volumes ? terrain : { ...terrain, canopy: null }, tiles ? { tiles: tiles.replace('{kind}', 'ground'), level: detail?.level ?? 0 } : null, boundary), tileSize: 256, encoding: terrain.encoding }
    map.setFontFaces({ ...map.getFontFaces(), ...FONT_FACES })
    map.addSource(DEM_SOURCE, { ...raster, attribution: [terrain.attribution, volumes && terrain.canopy?.attribution, detail?.attribution].filter(Boolean).join(' | ') })
    // MapLibre advises a second source for the shading, so both stay sharp.
    map.addSource(SHADE_SOURCE, raster)
    map.addSource(CONTOUR_SOURCE, {
      type: 'vector',
      tiles: [demSource(terrain).contourProtocolUrl({
        // zoom: [minor, major] in metres.
        thresholds: { 9: [20, 100], 10: [10, 50], 11: [5, 25], 12: [5, 25], 13: [5, 25], 14: [5, 25] },
        contourLayer: 'contours', elevationKey: 'ele', levelKey: 'level',
      })],
      maxzoom: 14,
    })
    map.addSource(BASEMAP_SOURCE, { type: 'vector', url: BASEMAP_URL })
    map.addSource(OUTSIDE_SOURCE, { type: 'geojson', data: boundaryMask(boundary) })

    map.addLayer({ id: 'model-paper', type: 'fill', source: OUTSIDE_SOURCE, paint: { 'fill-color': PAPER, 'fill-opacity': 0.97 } }, before)
    // From here to the roads, all of it runs under the commune's photo
    // (modelPhoto.ts), which hides what falls inside the limit.
    // The neighbours' woods and built-up land, as washes on the paper.
    map.addLayer({ id: 'model-woods', type: 'fill', source: BASEMAP_SOURCE, 'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': WOOD, 'fill-opacity': 0.6 } }, before)
    map.addLayer({ id: 'model-built', type: 'fill', source: BASEMAP_SOURCE, 'source-layer': 'landuse',
      filter: ['match', ['get', 'class'], ['residential', 'commercial', 'industrial'], true, false], paint: { 'fill-color': BUILT, 'fill-opacity': 0.7 } }, before)
    map.addLayer({ id: 'model-water', type: 'fill', source: BASEMAP_SOURCE, 'source-layer': 'water',
      paint: { 'fill-color': WATER, 'fill-opacity': 0.85 } }, before)
    map.addLayer({ id: 'model-contours-minor', type: 'line', source: CONTOUR_SOURCE, 'source-layer': 'contours',
      filter: ['==', ['get', 'level'], 0],
      paint: { 'line-color': CONTOUR, 'line-width': 0.5, 'line-opacity': 0.55 } }, before)
    map.addLayer({ id: 'model-contours-major', type: 'line', source: CONTOUR_SOURCE, 'source-layer': 'contours',
      filter: ['>', ['get', 'level'], 0],
      paint: { 'line-color': CONTOUR, 'line-width': 1, 'line-opacity': 0.75 } }, before)
    map.addLayer({ id: 'model-waterways', type: 'line', source: BASEMAP_SOURCE, 'source-layer': 'waterway',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': RIVER, 'line-width': ['match', ['get', 'class'], ['river', 'canal'], 2, 0.9] as never, 'line-opacity': 0.9 } }, before)
    map.addLayer({ id: 'model-lanes', type: 'line', source: BASEMAP_SOURCE, 'source-layer': 'transportation',
      filter: ['match', ['get', 'class'], ['tertiary', 'minor', 'rail'], true, false],
      paint: { 'line-color': ROAD, 'line-width': 0.6, 'line-opacity': 0.8 } }, before)
    map.addLayer({ id: 'model-roads', type: 'line', source: BASEMAP_SOURCE, 'source-layer': 'transportation',
      filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], true, false],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': ROAD, 'line-width': ['match', ['get', 'class'], ['motorway', 'trunk'], 1.6, 1] as never, 'line-opacity': 0.8 } }, before)
    // Over the paper and the photo alike: the valleys show on both.
    map.addLayer({ id: 'model-shade', type: 'hillshade', source: SHADE_SOURCE, paint: {
      'hillshade-exaggeration': 0.45, 'hillshade-shadow-color': PAPER_SHADOW, 'hillshade-highlight-color': PAPER_HIGHLIGHT,
      'hillshade-accent-color': PAPER_SHADOW, 'hillshade-illumination-direction': 315,
    } }, before)

    // Up close, every house under its own roof and every tree at its height;
    // without the detailed model, plain card blocks.
    const under = map.getLayer('territory-basin-rank') ? 'territory-basin-rank' : undefined
    if (volumes && tiles) map.addLayer(new DetailLayer({ tiles, bbox, level: detail?.level ?? 0, stretch: () => stretchAt(map.getZoom()) }), under)
    else if (volumes) map.addLayer({ id: 'model-buildings', type: 'fill-extrusion', source: BASEMAP_SOURCE, 'source-layer': 'building', minzoom: 13,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': CARD, 'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 13.6, 0.95],
        'fill-extrusion-height': ['*', ['coalesce', ['get', 'render_height'], 5], VOLUME_EXAGGERATION],
        'fill-extrusion-base': ['*', ['coalesce', ['get', 'render_min_height'], 0], VOLUME_EXAGGERATION],
      } }, under)

    // Names above everything: neighbours in small capitals on the paper,
    // the commune's villages in white on the photo.
    map.addLayer({ id: 'model-neighbours', type: 'symbol', source: BASEMAP_SOURCE, 'source-layer': 'place',
      filter: ['all', ['match', ['get', 'class'], ['city', 'town', 'village'], true, false], inside(neighbourhood(bbox)), outside(boundary)] as never,
      layout: {
        'text-field': placeName(), 'text-font': [SERIF], 'text-transform': 'uppercase',
        'text-size': sizeByZoom(12, 10, 17, 14), 'text-letter-spacing': 0.14,
        'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] as never, 'text-padding': 12,
      },
      paint: { 'text-color': NEIGHBOUR_INK, 'text-halo-color': PAPER, 'text-halo-width': 1.5 } })
    map.addLayer({ id: 'model-villages', type: 'symbol', source: BASEMAP_SOURCE, 'source-layer': 'place',
      filter: ['all', ['match', ['get', 'class'], ['city', 'town', 'village', 'suburb'], true, ['hamlet'], ['>=', ['zoom'], 13], false], inside(boundary)] as never,
      layout: {
        'text-field': placeName(), 'text-font': [SERIF],
        'text-size': sizeByZoom(17, 13, 27, 22),
        'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] as never, 'text-padding': 8,
        // Beside a sub-basin's number rather than over it.
        'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.9,
      },
      paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(26, 26, 26, 0.8)', 'text-halo-width': 1.8, 'text-halo-blur': 1.2 } }, under)
  } else {
    ;(map.getSource(OUTSIDE_SOURCE) as GeoJSONSource).setData(boundaryMask(boundary))
  }
  for (const id of [...MODEL_BASE_LAYERS, ...MODEL_LABEL_LAYERS]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible')
}

/**
 * The closer, the truer the relief (stretchAt). MapLibre has no expression
 * for it, and setTerrain would load the whole relief again.
 */
function easeRelief({ target: map }: { target: MapLibreMap }) {
  const { terrain } = map
  if (!terrain) return
  terrain.exaggeration = stretchAt(map.getZoom()).relief
  // Its own copy, for where a click falls on the land.
  ;(terrain.coverage as unknown as { exaggeration: number }).exaggeration = terrain.exaggeration
}

/**
 * Turns the maquette on (relief, paper around, names, haze, tilted camera)
 * or off (the flat map of the dossier, as before). Idempotent.
 */
export function setCommuneModel(map: MapLibreMap, on: boolean, terrain: ModelTerrain | null, detail: DetailedModel | null, boundary: MultiPolygon | null, bbox: BBox, animate = true) {
  if (on && terrain && boundary) {
    install(map, terrain, detail, boundary, bbox)
    map.setTerrain({ source: DEM_SOURCE, exaggeration: detail?.tiles ? stretchAt(map.getZoom()).relief : MODEL_EXAGGERATION })
    if (detail?.tiles) map.on('zoom', easeRelief)
    map.setSky({
      'sky-color': SKY, 'horizon-color': HAZE, 'fog-color': HAZE,
      // Over a village, the haze keeps to the horizon.
      'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.8, 'fog-ground-blend': ['interpolate', ['linear'], ['zoom'], 13, 0.55, 16, 0.85], 'atmosphere-blend': 0,
    })
    if (map.getLayer(VEIL)) map.setLayoutProperty(VEIL, 'visibility', 'none')
    if (map.getLayer(CASING)) {
      map.setPaintProperty(CASING, 'line-color', BAND)
      map.setPaintProperty(CASING, 'line-width', 6)
      map.setPaintProperty(CASING, 'line-opacity', 1)
    }
    if (map.getLayer(LINE)) {
      map.setPaintProperty(LINE, 'line-color', BAND_EDGE)
      map.setPaintProperty(LINE, 'line-width', 1)
    }
    // The photo is drawn into textures laid on the relief. Their usual size
    // blurs it on a dense screen; a phone or a modest computer keeps it,
    // for its memory's sake.
    // MapLibre asks for a power of two.
    map.terrain.qualityFactor = window.devicePixelRatio > 1 && standsVolumes() ? 4 : 2
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    const side = width < 768 ? 14 : 36
    const camera = modelCamera(boundary, { width, height, top: 90, bottom: width < 768 ? 60 : 70, left: side, right: side }, MODEL_PITCH, MODEL_BEARING, map.getVerticalFieldOfView())
    map.easeTo({ ...camera, pitch: MODEL_PITCH, bearing: MODEL_BEARING, duration: animate ? 1400 : 0 })
    return
  }
  map.off('zoom', easeRelief)
  if (map.getTerrain()) map.setTerrain(null)
  for (const id of [...MODEL_BASE_LAYERS, ...MODEL_LABEL_LAYERS]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none')
  if (map.getLayer(VEIL)) map.setLayoutProperty(VEIL, 'visibility', 'visible')
  if (map.getLayer(CASING)) {
    map.setPaintProperty(CASING, 'line-color', '#ffffff')
    map.setPaintProperty(CASING, 'line-width', 7)
    map.setPaintProperty(CASING, 'line-opacity', 0.9)
  }
  if (map.getLayer(LINE)) {
    map.setPaintProperty(LINE, 'line-color', '#2b2940')
    map.setPaintProperty(LINE, 'line-width', 3.5)
  }
  if (map.getPitch() !== 0 || map.getBearing() !== 0) map.fitBounds(bbox, { padding: 40, pitch: 0, bearing: 0, duration: animate ? 900 : 0 })
}
