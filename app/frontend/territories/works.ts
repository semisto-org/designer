import type { Feature, FeatureCollection, MultiPolygon } from 'geojson'
import * as maplibregl from 'maplibre-gl'
import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { installBoundary } from '@/map/layers/boundary'
import { installTerritoryItems, type MapItem } from '@/territories/layers'
import type { BBox } from '@/types'
import type { Work, WorkFamily, WorkKind, WorksProps, WorksRaster } from '@/types/territories'

maplibregl.setWorkerUrl(workerUrl)

/**
 * The « plan des ouvrages » drawn for paper: an offscreen MapLibre map on
 * the region's aerial photo, the commune in focus (outside veiled), its
 * sub-basins by priority, and every work by family and by how far it was
 * checked (solid: confirmed; dashed: to check on site; a blurred halo: the
 * farmer or owner has not said yes). Turned into an image, so it prints
 * sharp at A2 or A3 whatever the screen, with each work's number pinned
 * over it in HTML.
 */
export const WORK_KINDS: WorkKind[] = ['hedge', 'tree_line', 'orchard', 'grove', 'riparian', 'food_forest', 'fascine', 'swale', 'pond', 'grass_strip', 'soil_practice', 'other']
export const WORK_FAMILIES: WorkFamily[] = ['tree', 'water', 'soil', 'other']

/** Trees first (the plan is a planting plan), then water, then soil. */
export const FAMILY_COLORS: Record<WorkFamily, string> = { tree: '#afbd00', water: '#2b7bb9', soil: '#c97f05', other: '#726b9f' }

export type WorksImage = { url: string; widthPx: number; heightPx: number; metersPerPx: number; positions: Record<number, [number, number]> }

const EARTH_CIRCUMFERENCE = 40075016.686
const RENDER_TIMEOUT_MS = 25_000
const POLL_MS = 150
const WORKS = 'territory-works'

const absolute = (url: string) => (url.startsWith('/') ? `${window.location.origin}${url}` : url)

function style(base: WorksRaster | null): StyleSpecification {
  // OpenStreetMap under the photo: where the region's photo stops (a
  // neighbouring region), the plan still shows roads and villages.
  const osm = { type: 'raster' as const, tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19,
    attribution: '© OpenStreetMap' }
  const spec: StyleSpecification = {
    version: 8,
    sources: { osm },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#ede9e3' } },
      { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.4 } },
    ],
  }
  if (base) {
    spec.sources.base = { type: 'raster', tiles: [absolute(base.tileUrl)], tileSize: base.tileSize, ...(base.maxZoom != null ? { maxzoom: base.maxZoom } : {}) }
    spec.layers.push({ id: 'base', type: 'raster', source: 'base' })
  }
  return spec
}

function worksCollection(works: Work[], focus: number | null): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: works.filter((work) => work.geometry).map((work): Feature => ({
      type: 'Feature',
      geometry: work.geometry!,
      properties: { number: work.number, family: work.family, status: work.status, dim: focus != null && work.id !== focus },
    })),
  }
}

const color = ['match', ['get', 'family'], 'tree', FAMILY_COLORS.tree, 'water', FAMILY_COLORS.water, 'soil', FAMILY_COLORS.soil, FAMILY_COLORS.other]
const status = (value: string) => ['==', ['get', 'status'], value]
const geom = (...types: string[]) => ['in', ['geometry-type'], ['literal', types]]
const dimmed = (full: number) => ['case', ['get', 'dim'], full * 0.35, full]

function installWorks(map: MapLibreMap, data: FeatureCollection, scale: number) {
  map.addSource(WORKS, { type: 'geojson', data })
  const w = (px: number) => px * scale
  // A fuzzy zone keeps its blur when zoomed in on one work: past zoom 14.5
  // it grows with the ground (about 70 m across), never a line on a parcel.
  const ground = (px: number) => ['interpolate', ['exponential', 2], ['zoom'], 10, w(px), 14.5, w(px), 20, w(px) * 2 ** 5.5]
  // The farmer or owner has not said yes: somewhere around here, never a parcel.
  map.addLayer({ id: `${WORKS}-fuzzy-area`, type: 'fill', source: WORKS, filter: ['all', status('fuzzy'), geom('Polygon', 'MultiPolygon')] as never,
    paint: { 'fill-color': color as never, 'fill-opacity': dimmed(0.28) as never } })
  map.addLayer({ id: `${WORKS}-fuzzy-line`, type: 'line', source: WORKS, filter: ['all', status('fuzzy'), ['!', geom('Point')]] as never,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': color as never, 'line-width': ground(16) as never, 'line-blur': ground(9) as never, 'line-opacity': dimmed(0.9) as never } })
  map.addLayer({ id: `${WORKS}-fuzzy-point`, type: 'circle', source: WORKS, filter: ['all', status('fuzzy'), geom('Point')] as never,
    paint: { 'circle-color': color as never, 'circle-radius': ground(22) as never, 'circle-blur': 0.8, 'circle-opacity': dimmed(0.85) as never } })
  // Sharp: confirmed (solid) or to check on site (dashed).
  const sharp = ['!=', ['get', 'status'], 'fuzzy']
  map.addLayer({ id: `${WORKS}-area`, type: 'fill', source: WORKS, filter: ['all', sharp, geom('Polygon', 'MultiPolygon')] as never,
    paint: { 'fill-color': color as never, 'fill-opacity': dimmed(0.3) as never } })
  map.addLayer({ id: `${WORKS}-casing`, type: 'line', source: WORKS, filter: ['all', sharp, ['!', geom('Point')]] as never,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': w(7), 'line-opacity': dimmed(0.85) as never } })
  map.addLayer({ id: `${WORKS}-line`, type: 'line', source: WORKS, filter: ['all', status('verified'), ['!', geom('Point')]] as never,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': color as never, 'line-width': w(4), 'line-opacity': dimmed(1) as never } })
  map.addLayer({ id: `${WORKS}-line-dashed`, type: 'line', source: WORKS, filter: ['all', status('to_check'), ['!', geom('Point')]] as never,
    layout: { 'line-join': 'round' },
    paint: { 'line-color': color as never, 'line-width': w(4), 'line-dasharray': [2, 1.4], 'line-opacity': dimmed(1) as never } })
  map.addLayer({ id: `${WORKS}-point`, type: 'circle', source: WORKS, filter: ['all', sharp, geom('Point')] as never,
    paint: { 'circle-color': color as never, 'circle-radius': w(9), 'circle-stroke-color': '#ffffff', 'circle-stroke-width': w(2.5), 'circle-opacity': dimmed(1) as never } })
}

function until(map: MapLibreMap, ready: () => boolean, deadline: number): Promise<void> {
  return new Promise((resolve) => {
    const tick = () => {
      if (ready() || performance.now() >= deadline) return resolve()
      map.triggerRepaint()
      window.setTimeout(tick, POLL_MS)
    }
    tick()
  })
}

function nextRender(map: MapLibreMap): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, 1000)
    map.once('render', () => {
      window.clearTimeout(timer)
      resolve()
    })
    map.triggerRepaint()
  })
}

/**
 * Renders the plan, or one work in its surroundings (`focus`: the others
 * stay, paler), at `width` × `height` CSS pixels. `bbox` frames it.
 */
export async function renderWorksImage(plan: Pick<WorksProps, 'base' | 'territory' | 'basins' | 'works'>, { bbox, width, height, focus = null, padding = 0.06, lineScale = 1 }: {
  bbox: BBox; width: number; height: number; focus?: number | null; padding?: number; lineScale?: number
}): Promise<WorksImage> {
  const container = document.createElement('div')
  Object.assign(container.style, { position: 'fixed', left: '-30000px', top: '0', width: `${width}px`, height: `${height}px` })
  document.body.appendChild(container)
  const [w, s, e, n] = bbox
  const map = new maplibregl.Map({
    container,
    style: style(plan.base),
    bounds: [[w, s], [e, n]],
    fitBoundsOptions: { padding: Math.round(Math.min(width, height) * padding), maxZoom: 18 },
    interactive: false,
    attributionControl: false,
    pixelRatio: 2,
    fadeDuration: 0,
    maxZoom: 20,
    canvasContextAttributes: { preserveDrawingBuffer: true },
  })
  const deadline = performance.now() + RENDER_TIMEOUT_MS
  try {
    await new Promise<void>((resolve) => {
      if (map.style?._loaded) return resolve()
      map.once('style.load', () => resolve())
      window.setTimeout(resolve, RENDER_TIMEOUT_MS)
    })
    const boundary = plan.territory.boundary as MultiPolygon | null
    installBoundary(map, boundary)
    const basins: MapItem[] = plan.basins.map((basin) => ({ id: basin.id, kind: 'basin', status: 'active', geometry: basin.geometry, priority: basin.priority, title: basin.title }))
    installTerritoryItems(map, basins, null, boundary)
    // On the works plan the priority is context, not the subject: a lighter wash.
    if (map.getLayer('territory-basin-fill')) map.setPaintProperty('territory-basin-fill', 'fill-opacity', ['match', ['get', 'priority'], 'high', 0.16, 'medium', 0.12, 0.07])
    installWorks(map, worksCollection(plan.works, focus), lineScale)
    await until(map, () => map.loaded(), deadline)
    await nextRender(map)
    const positions: Record<number, [number, number]> = {}
    for (const work of plan.works) {
      if (!work.anchor) continue
      const point = map.project(work.anchor as [number, number])
      if (point.x < 0 || point.y < 0 || point.x > width || point.y > height) continue
      positions[work.id] = [(point.x / width) * 100, (point.y / height) * 100]
    }
    const latitude = map.getCenter().lat
    const metersPerPx = (EARTH_CIRCUMFERENCE * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** map.getZoom())
    return { url: map.getCanvas().toDataURL('image/jpeg', 0.88), widthPx: width, heightPx: height, metersPerPx, positions }
  } finally {
    map.remove()
    container.remove()
  }
}

/** A round scale bar no longer than a fifth of the image. */
export function scaleBar(image: WorksImage): { meters: number; percent: number } {
  const steps = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000]
  const imageMeters = image.metersPerPx * image.widthPx
  const meters = steps.filter((m) => m <= imageMeters / 5).pop() ?? steps[0]
  return { meters, percent: (meters / imageMeters) * 100 }
}

/** The box around one work, widened so its surroundings show (at least `minMeters` across). */
export function workFrame(work: Work, minMeters = 400): BBox | null {
  if (!work.bbox) return null
  const [w, s, e, n] = work.bbox
  const lat = (s + n) / 2
  const mPerDegLng = 111_320 * Math.cos((lat * Math.PI) / 180)
  const mPerDegLat = 110_540
  const cx = (w + e) / 2
  const cy = (s + n) / 2
  const halfW = Math.max(((e - w) * mPerDegLng) / 2 * 1.35, minMeters / 2) / mPerDegLng
  const halfH = Math.max(((n - s) * mPerDegLat) / 2 * 1.35, minMeters / 2) / mPerDegLat
  return [cx - halfW, cy - halfH, cx + halfW, cy + halfH]
}
