import type { Polygon } from 'geojson'
import type { jsPDF as JsPDF } from 'jspdf'
import * as maplibregl from 'maplibre-gl'
import type { FilterSpecification, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl'
import { formatArea, formatNumber, t } from '@/lib/i18n'
import { DESIGN_LAYERS, elementFor, featureColor, layerColor } from '@/map/drawing/catalog'
import { GHOST_RASTER_PAINT, ghostPaint, type ThemeTest } from '@/map/drawing/ghost'
import { drawIcon } from '@/map/drawing/icons'
import { applyLayerVisibility, installDrawingImages, TRANSIENT_PREFIX } from '@/map/drawing/style'
import { BOUNDARY_MASK_SOURCE, BOUNDARY_SOURCE } from '@/map/layers/boundary'
import { FEATURES_SOURCE, paintPlantPoints } from '@/map/layers/features'
import { PARCELS_SOURCE } from '@/map/layers/parcels'
import { inTag } from '@/map/tags/tags'
import { inVariant } from '@/map/variants/variants'
import { applyPresentRender } from '@/map/presentation/render'
import { PLANT_NUMBER_LAYERS } from '@/map/plants/visibility'
import { PRINT_PASTILLE } from '@/map/plants/numberLayout'
import { LEADERS_SOURCE, NUMBERS_SOURCE, respreadCopiedNumbers, type PlacedCluster } from '@/map/plants/numberSpread'
import type { PlantListRow } from '@/map/drawing/plantList'
import { drawPlantList } from '@/map/drawing/plantListPdf'
import { detailFrame } from '@/map/drawing/detailSheets'
import { DESIGN_MODE_STATE, DRAWN_VIEW_STATE } from '@/map/scenario'
import { isZoneKind } from '@/map/zones/zones'
import type { MapFeature } from '@/types'
import { localeTag } from '@/lib/locale'

type PaintProperty = Parameters<MapLibreMap['setPaintProperty']>[1]
type PaintValue = Parameters<MapLibreMap['setPaintProperty']>[2]

/**
 * Plan at scale, made in the browser: the current map (base layers, overlays
 * and the visible design layers) is rendered again offscreen at the exact
 * ground resolution of the chosen scale, then laid out with jsPDF on A4/A3
 * with a title block, legend, scale bar, north arrow and sources.
 *
 * Scale: one CSS pixel is 1/96 inch on paper, so at 1:N it covers
 * N × 0.0254 / 96 meters; MapLibre (512 px tiles, Web Mercator) shows
 * 40 075 016.686 × cos(latitude) / (512 × 2^zoom) meters per CSS pixel at
 * the centre of the map, which gives the zoom. The offscreen canvas uses a
 * pixel ratio of DPI / 96 so symbols keep their on-screen size on paper.
 */
export type Paper = 'A4' | 'A3' | 'A2' | 'A1' | 'A0'
export type Orientation = 'portrait' | 'landscape'

export const SCALES = [20, 25, 50, 75, 100, 200, 250, 500, 1000, 2000, 2500]
const NICE_SCALES = [20, 25, 50, 75, 100, 200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000, 15000, 20000, 25000, 50000]
export const PAPER_MM: Record<Paper, [number, number]> = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189] }
const EARTH_CIRCUMFERENCE = 40075016.686
const CSS_DPI = 96
export const PRINT_DPI = 200
const MAX_CANVAS_PX = 4096
const RENDER_TIMEOUT_MS = 30_000

export type Box = { x: number; y: number; w: number; h: number }
export type Layout = { width: number; height: number; frame: Box; cartouche: Box }

export function pageLayout(paper: Paper, orientation: Orientation): Layout {
  const [short, long] = PAPER_MM[paper]
  const [width, height] = orientation === 'portrait' ? [short, long] : [long, short]
  const margin = 10
  const cartoucheHeight = paper === 'A3' ? 44 : 36
  const frame = { x: margin, y: margin, w: width - 2 * margin, h: height - 2 * margin - cartoucheHeight - 4 }
  return { width, height, frame, cartouche: { x: margin, y: frame.y + frame.h + 4, w: frame.w, h: cartoucheHeight } }
}

export const mmToCss = (mm: number) => (mm / 25.4) * CSS_DPI
export const metersPerCssPixel = (scale: number) => (scale * 0.0254) / CSS_DPI

export function zoomForScale(scale: number, latitude: number): number {
  return Math.log2((EARTH_CIRCUMFERENCE * Math.cos((latitude * Math.PI) / 180)) / (512 * metersPerCssPixel(scale)))
}

export function scaleForZoom(zoom: number, latitude: number): number {
  const mpp = (EARTH_CIRCUMFERENCE * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom)
  return (mpp * CSS_DPI) / 0.0254
}

/** The smallest usual scale at which these bounds fit in the frame. */
export function fitScale(bounds: [number, number, number, number], frame: Box): number {
  const [w, s, e, n] = bounds
  const sw = maplibregl.MercatorCoordinate.fromLngLat([w, s])
  const ne = maplibregl.MercatorCoordinate.fromLngLat([e, n])
  const dx = Math.max(Math.abs(ne.x - sw.x), 1e-12)
  const dy = Math.max(Math.abs(sw.y - ne.y), 1e-12)
  const zoom = Math.log2(Math.min(mmToCss(frame.w) / (dx * 512), mmToCss(frame.h) / (dy * 512)))
  const exact = scaleForZoom(zoom, (s + n) / 2) * 1.06
  return NICE_SCALES.find((scale) => scale >= exact) ?? Math.ceil(exact / 10_000) * 10_000
}

/** Ground footprint (lon/lat) of the frame printed around `center`. */
export function frameGeometry(center: [number, number], scale: number, frame: Box): Polygon {
  const zoom = zoomForScale(scale, center[1])
  const c = maplibregl.MercatorCoordinate.fromLngLat(center)
  const world = 512 * 2 ** zoom
  const hx = mmToCss(frame.w) / 2 / world
  const hy = mmToCss(frame.h) / 2 / world
  const corner = (x: number, y: number) => {
    const p = new maplibregl.MercatorCoordinate(x, y).toLngLat()
    return [p.lng, p.lat]
  }
  const ring = [corner(c.x - hx, c.y - hy), corner(c.x + hx, c.y - hy), corner(c.x + hx, c.y + hy), corner(c.x - hx, c.y + hy)]
  return { type: 'Polygon', coordinates: [[...ring, ring[0]]] }
}

export const groundSize = (scale: number, frame: Box) => ({ width: (frame.w / 1000) * scale, height: (frame.h / 1000) * scale })

/** A round scale bar length no longer than `maxMm` on paper. */
export function scaleBar(scale: number, maxMm: number): { meters: number; mm: number } {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000]
  let best = { meters: steps[0], mm: (steps[0] * 1000) / scale }
  for (const meters of steps) {
    const mm = (meters * 1000) / scale
    if (mm <= maxMm) best = { meters, mm }
  }
  return best
}

// --- Offscreen rendering -----------------------------------------------------

function waitFor(map: MapLibreMap, event: 'load' | 'idle'): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, RENDER_TIMEOUT_MS)
    map.once(event, () => {
      window.clearTimeout(timer)
      resolve()
    })
  })
}

/** The editor's style without its drawing tools (Terra Draw, measures, frame). */
function printableStyle(source: MapLibreMap): StyleSpecification {
  const style = source.getStyle()
  const skip = (id: string) => id.startsWith('td-') || id.startsWith(TRANSIENT_PREFIX)
  return {
    ...style,
    layers: style.layers.filter((layer) => !skip(layer.id) && !('source' in layer && typeof layer.source === 'string' && skip(layer.source))),
    sources: Object.fromEntries(Object.entries(style.sources).filter(([id]) => !skip(id))),
  }
}

/** Sources credited on the plan: those of the layers that will be visible. */
export function attributions(source: MapLibreMap): string[] {
  const style = source.getStyle()
  const used = new Set(
    style.layers
      .filter((l) => 'source' in l && l.layout?.visibility !== 'none')
      .map((l) => (l as { source: string }).source),
  )
  const texts = Object.entries(style.sources)
    .filter(([id, s]) => used.has(id) && 'attribution' in s && s.attribution)
    .map(([, s]) => new DOMParser().parseFromString(String((s as { attribution: string }).attribution), 'text/html').body.textContent?.trim() ?? '')
  return [...new Set(texts.filter(Boolean))]
}

/** Sources of the plants overlay (crowns, names, numbers): they belong to the plants layer. */
const PLANT_SOURCES = ['plant-crowns', 'plant-labels', NUMBERS_SOURCE, LEADERS_SOURCE]
/** Context kept as it is on every sheet. */
const CONTEXT_SOURCES = [BOUNDARY_SOURCE, PARCELS_SOURCE]

/**
 * On a thematic sheet, the theme layer keeps its colours; the other design
 * layers, the overlays and the base map fade to grey (see ghost.ts).
 */
function applyTheme(map: MapLibreMap, theme: string) {
  for (const layer of map.getStyle().layers) {
    if (layer.type === 'background' || layer.type === 'hillshade') continue
    if (layer.type === 'raster') {
      for (const [property, value] of Object.entries(GHOST_RASTER_PAINT)) map.setPaintProperty(layer.id, property as PaintProperty, value)
      continue
    }
    const source = 'source' in layer ? layer.source : null
    if (typeof source !== 'string' || CONTEXT_SOURCES.includes(source)) continue
    const test: ThemeTest = source === FEATURES_SOURCE
      ? ['==', ['get', 'layer'], theme]
      : PLANT_SOURCES.includes(source) ? theme === 'plants' : false
    const paint = (layer as { paint?: Record<string, unknown> }).paint
    for (const [property, value] of Object.entries(ghostPaint(layer.type, paint, test))) {
      try {
        map.setPaintProperty(layer.id, property as PaintProperty, value as PaintValue)
      } catch (error) {
        // A property this layer cannot take as an expression stays as it is.
        console.warn(error)
      }
    }
  }
}

/**
 * `hiddenKinds` and `hiddenIds` (plants of a hidden strata): what « Calques » hides inside the shown layers; `theme`: the design layer of a thematic sheet;
 * `hideBoundary`: the terrain's outline (line, fill and the presentation mask around it) is left out of the print.
 */
type RenderOptions = {
  center: [number, number]; scale: number; frame: Box; hiddenLayers: string[]; variant?: number | null; tag?: string | null; hiddenKinds?: string[]; hiddenIds?: number[]
  theme?: string | null; hideBoundary?: boolean
  /** The designer's plan look of « Présenter » (paper, crowns, ink outline). */
  planLook?: boolean
  /**
   * Only what is painted: no text, icon or trunk dot on the map (the
   * watercolour master plan, where the numbers and legend say the rest).
   */
  paintOnly?: boolean
  /**
   * The design's names step aside (zone names, element names, plant names and
   * numbers): the master plan writes its own numbers and codes, and a name
   * left on the map would cover them. Icons stay.
   */
  withoutNames?: boolean
  /** Each plant shows its number in its dot, as in the « Numéro » mode, whatever the editor shows (its name steps aside). */
  numbered?: boolean
  /** Called with the offscreen map once drawn, before it goes (to project points on the page). */
  inspect?: (map: MapLibreMap) => void
  /** With `numbered`: each cluster pill on the sheet gets a letter (« A · 125–133 ») naming its detail sheet, and comes back here. */
  onClusters?: (clusters: PlacedCluster[]) => void
}

/** Hides every layer drawn from the terrain's outline. */
function hideBoundaryLayers(map: MapLibreMap) {
  for (const layer of map.getStyle().layers) {
    const source = 'source' in layer ? layer.source : null
    if (source === BOUNDARY_SOURCE || source === BOUNDARY_MASK_SOURCE) map.setLayoutProperty(layer.id, 'visibility', 'none')
  }
}

/** The working marks a painted plan leaves out: every text and icon, and the trunk discs; a plant keeps a painted dot. */
function hideMarks(map: MapLibreMap) {
  for (const layer of map.getStyle().layers) {
    if (layer.type === 'symbol' || layer.id === 'plant-trunks' || layer.id === 'plant-numbers-disc' || layer.id === 'plant-numbers-leader') map.setLayoutProperty(layer.id, 'visibility', 'none')
  }
  // A plant keeps its place: a small painted dot, no white ring (a vine without a crown stays on the sheet).
  paintPlantPoints(map)
}

/**
 * The plants overlay (crowns, names, numbers) is drawn by the editor from
 * its own state, outside the features source: the plants left out of the
 * print (a hidden strata, an AI draft) are taken out of it here.
 */
function hidePlantOverlay(map: MapLibreMap, ids: number[]) {
  const test = ['!', ['in', ['get', 'featureId'], ['literal', ids]]]
  for (const layer of map.getStyle().layers) {
    if (!('source' in layer) || !PLANT_SOURCES.includes(layer.source)) continue
    const current = map.getFilter(layer.id)
    map.setFilter(layer.id, (current ? ['all', current, test] : test) as FilterSpecification)
  }
}

/** Clears the text of the design's own symbols, keeping their icons. */
function hideDesignNames(map: MapLibreMap) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol') continue
    const source = layer.source
    if ((source === FEATURES_SOURCE || PLANT_SOURCES.includes(source)) && layer.layout?.['text-field'] != null) map.setLayoutProperty(layer.id, 'text-field', '')
  }
}

/**
 * The plants' numbers in their dots, their names beside them hidden, at any
 * print scale (the editor shows them from zoom 17), at a paper size that
 * does not follow the zoom (map/plants/numberLayout PRINT_PASTILLE): about
 * 4 mm, so that every number reads at 1/50 as at 1/200.
 */
function showPlantNumbers(map: MapLibreMap) {
  for (const id of PLANT_NUMBER_LAYERS) {
    if (!map.getLayer(id)) continue
    map.setLayoutProperty(id, 'visibility', 'visible')
    map.setLayerZoomRange(id, 0, 24)
  }
  if (map.getLayer('plant-labels-text')) map.setLayoutProperty('plant-labels-text', 'visibility', 'none')
  const set = (layer: string, kind: 'paint' | 'layout', property: string, value: unknown) => {
    if (!map.getLayer(layer)) return
    if (kind === 'paint') map.setPaintProperty(layer, property as PaintProperty, value as PaintValue)
    else map.setLayoutProperty(layer, property as Parameters<MapLibreMap['setLayoutProperty']>[1], value as Parameters<MapLibreMap['setLayoutProperty']>[2])
  }
  set('plant-numbers-disc', 'paint', 'circle-radius', PRINT_PASTILLE.disc)
  set('plant-numbers-disc', 'paint', 'circle-stroke-width', PRINT_PASTILLE.stroke)
  set('plant-numbers-text', 'layout', 'text-size', PRINT_PASTILLE.text)
  set('plant-numbers-cluster', 'layout', 'text-size', PRINT_PASTILLE.text)
  set('plant-numbers-leader', 'paint', 'line-width', PRINT_PASTILLE.leader)
}

export async function renderMap(source: MapLibreMap, { center, scale, frame, hiddenLayers, variant, tag, hiddenKinds, hiddenIds, theme, hideBoundary, planLook, paintOnly, withoutNames, numbered, inspect, onClusters }: RenderOptions): Promise<string> {
  const widthCss = Math.round(mmToCss(frame.w))
  const heightCss = Math.round(mmToCss(frame.h))
  const pixelRatio = Math.min(PRINT_DPI / CSS_DPI, MAX_CANVAS_PX / Math.max(widthCss, heightCss))
  const container = document.createElement('div')
  Object.assign(container.style, { position: 'fixed', left: '-20000px', top: '0', width: `${widthCss}px`, height: `${heightCss}px` })
  document.body.appendChild(container)
  const map = new maplibregl.Map({
    container,
    style: printableStyle(source),
    center,
    zoom: zoomForScale(scale, center[1]),
    bearing: 0,
    pitch: 0,
    interactive: false,
    attributionControl: false,
    pixelRatio,
    fadeDuration: 0,
    maxZoom: 24,
    canvasContextAttributes: { preserveDrawingBuffer: true },
  })
  try {
    installDrawingImages(map, source)
    await waitFor(map, 'load')
    applyLayerVisibility(map, hiddenLayers, { activeOnly: true, variant, tag, hiddenKinds, hiddenIds })
    if (theme) applyTheme(map, theme)
    if (hideBoundary) hideBoundaryLayers(map)
    if (hiddenIds?.length) hidePlantOverlay(map, hiddenIds)
    if (numbered && !hiddenLayers.includes('plants')) showPlantNumbers(map)
    // Crowded pastilles step aside or gather in a pill again, at the print's own scale (map/plants/numberLayout).
    const clusters = respreadCopiedNumbers(map, new Set(hiddenIds ?? []), { lettered: numbered && onClusters != null, print: numbered })
    onClusters?.(clusters.filter((c) => c.letter != null))
    if (planLook) {
      // The project as designed, in the designer's plan look; the working marks step aside.
      map.setGlobalStateProperty(DESIGN_MODE_STATE, 'project')
      map.setGlobalStateProperty(DRAWN_VIEW_STATE, false)
      applyPresentRender(map, true)
    }
    if (paintOnly) hideMarks(map)
    if (withoutNames) hideDesignNames(map)
    await waitFor(map, 'idle')
    inspect?.(map)
    return map.getCanvas().toDataURL('image/jpeg', 0.92)
  } finally {
    map.remove()
    container.remove()
  }
}

// --- Legend ------------------------------------------------------------------

/** `layer`: the design layer of the entry (none for the terrain boundary, shown on every sheet). */
export type LegendEntry = { key: string; label: string; color: string; geometry: 'Point' | 'LineString' | 'Polygon'; dash?: number[]; icon?: string; layer?: string }

/** One entry per kind (and per named zone) drawn on the visible layers, in design layer order. */
export function legendEntries(
  features: MapFeature[], hiddenLayers: string[], withBoundary: boolean, variant: number | null = null,
  hiddenInside: { kinds?: string[]; ids?: number[]; tag?: string | null } = {},
): LegendEntry[] {
  const hiddenKinds = hiddenInside.kinds ?? []
  const hiddenIds = new Set(hiddenInside.ids ?? [])
  const entries: LegendEntry[] = withBoundary
    ? [{ key: 'boundary', label: t('drawing.pdf.boundary'), color: '#5b5781', geometry: 'LineString' }]
    : []
  const seen = new Set<string>()
  const visible = features.filter((f) => f.properties.status === 'active' && !hiddenLayers.includes(f.properties.layer) && inVariant(f.properties, variant) && inTag(f, hiddenInside.tag ?? null) &&
    !hiddenIds.has(f.properties.id) && !(f.properties.kind && hiddenKinds.includes(f.properties.kind)))
  for (const layer of DESIGN_LAYERS) {
    for (const feature of visible.filter((f) => f.properties.layer === layer)) {
      const kind = feature.properties.kind
      const color = featureColor(feature)
      // A named zone is its own entry: « Forêt-jardin » reads better than « Zone ».
      const zoneName = isZoneKind(kind) ? feature.properties.name?.trim() : null
      const key = zoneName ? `${kind}:${color}:${zoneName}` : `${kind}:${color}`
      if (seen.has(key)) continue
      seen.add(key)
      const spec = elementFor(kind)
      const type = feature.geometry.type.replace('Multi', '') as LegendEntry['geometry']
      entries.push({
        key,
        label: zoneName || t(`editor.kinds.${kind}`),
        color: spec || feature.properties.style?.color ? color : layerColor(layer),
        geometry: type,
        dash: spec?.line?.dash,
        icon: spec?.icon,
        layer,
      })
    }
  }
  return entries
}

// --- PDF ---------------------------------------------------------------------

/** Standard PDF fonts are Latin-1: replace typographic characters they lack. */
export function pdfText(text: string): string {
  return text
    .replace(/[   ]/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/³/g, '3')
    .replace(/[^\u0000-ÿ]/g, '')
}

function badge(color: string, icon: string): string {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, size / 2 - 3, 0, Math.PI * 2)
  ctx.fillStyle = color === '#ffffff' ? '#1b1712' : color
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = '#ffffff'
  ctx.stroke()
  drawIcon(ctx, icon, size * 0.22, size * 0.22, size * 0.56, '#ffffff', 2.5)
  return canvas.toDataURL('image/png')
}

/** A lighter tint of a colour, to stand for a translucent fill on paper. */
function tint(hex: string, amount = 0.65): string {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(c + (255 - c) * amount)
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => mix(c).toString(16).padStart(2, '0')).join('')}`
}

export function drawLegendSwatch(doc: JsPDF, entry: LegendEntry, x: number, y: number) {
  doc.setLineDashPattern([], 0)
  if (entry.geometry === 'Polygon') {
    doc.setFillColor(tint(entry.color))
    doc.setDrawColor(entry.color)
    doc.setLineWidth(0.35)
    doc.rect(x, y - 1.6, 6, 3.2, 'FD')
  } else if (entry.geometry === 'LineString') {
    doc.setDrawColor(entry.color === '#ffffff' ? '#1b1712' : entry.color)
    doc.setLineWidth(0.7)
    // Dashes are in line widths, as in MapLibre.
    if (entry.dash) doc.setLineDashPattern(entry.dash.map((d) => d * 0.7), 0)
    doc.line(x, y, x + 6, y)
    doc.setLineDashPattern([], 0)
  } else if (entry.icon) {
    doc.addImage(badge(entry.color, entry.icon), 'PNG', x + 1.2, y - 1.8, 3.6, 3.6)
  } else {
    doc.setFillColor(entry.color)
    doc.circle(x + 3, y, 1.4, 'F')
  }
}

export function drawNorthArrow(doc: JsPDF, cx: number, cy: number, k = 1) {
  doc.setLineDashPattern([], 0)
  doc.setFillColor('#ffffff')
  doc.setDrawColor('#1b1712')
  doc.setLineWidth(0.3 * k)
  doc.circle(cx, cy, 6.5 * k, 'FD')
  doc.setFillColor('#1b1712')
  doc.triangle(cx, cy - 4.2 * k, cx - 2.2 * k, cy + 3.2 * k, cx, cy + 1.8 * k, 'F')
  doc.triangle(cx, cy - 4.2 * k, cx + 2.2 * k, cy + 3.2 * k, cx, cy + 1.8 * k, 'S')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(6.5 * k)
  doc.setTextColor('#1b1712')
  doc.text(t('drawing.pdf.north'), cx, cy - 4.8 * k, { align: 'center' })
}

export function drawScaleBar(doc: JsPDF, scale: number, x: number, y: number, maxMm: number) {
  const bar = scaleBar(scale, maxMm)
  const segment = bar.mm / 4
  doc.setLineDashPattern([], 0)
  doc.setLineWidth(0.25)
  doc.setDrawColor('#1b1712')
  for (let i = 0; i < 4; i++) {
    doc.setFillColor(i % 2 === 0 ? '#1b1712' : '#ffffff')
    doc.rect(x + i * segment, y, segment, 1.6, 'FD')
  }
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6.5)
  doc.setTextColor('#1b1712')
  doc.text('0', x, y + 4.4, { align: 'center' })
  doc.text(pdfText(formatNumber(bar.meters / 2)), x + bar.mm / 2, y + 4.4, { align: 'center' })
  doc.text(pdfText(`${formatNumber(bar.meters)} m`), x + bar.mm, y + 4.4, { align: 'center' })
}

export type PdfInput = {
  title: string
  paper: Paper
  orientation: Orientation
  scale: number
  center: [number, number]
  hiddenLayers: string[]
  hiddenKinds?: string[]
  hiddenIds?: number[]
  /** Leaves the terrain's outline out of the plan (its legend entry is left out by the caller). */
  hideBoundary?: boolean
  /** The project variant printed (map/variants): the common project and its own elements. */
  variant?: number | null
  /** The tag shown on its own in « Calques », if any. */
  tag?: string | null
  author: string | null
  areaM2: number | null
  legend: LegendEntry[]
  sources: string[]
  /** « Carnet de planches »: the overall plan, then one sheet per design layer. Without it, the single plan. */
  sheets?: Sheet[]
  /** The plants numbered on the map, listed on pages that follow the plan (« Liste des plantes »). */
  plantList?: PlantListRow[]
  /** The team (or designer) that signs the plan: its name and logo in the title block. */
  signature?: Signature | null
}

/** Who signs a printed plan (their document charter, DocumentTheme): `logo` as a PNG data URL with its size in px. */
export type Signature = { name: string; logo: { data: string; width: number; height: number } | null }

/** Fits a logo in a box (mm), keeping its proportions. */
export function logoSize(logo: { width: number; height: number }, maxW: number, maxH: number): { w: number; h: number } {
  const k = Math.min(maxW / logo.width, maxH / logo.height)
  return { w: logo.width * k, h: logo.height * k }
}

/** One page of the PDF: `theme` is the design layer it is about (null: the whole design). */
export type Sheet = { theme: string | null; title: string; legend: LegendEntry[] }

/** Layers that get a sheet of their own, in Semisto's design order (water before plants). */
export const SHEET_LAYERS = ['existing', 'water', 'access', 'structures', 'plants', 'animals', 'networks'] as const

/**
 * The sheets of a « Carnet de planches »: the overall plan, then each design
 * layer that has something to show on it, with only its own legend entries.
 */
export function bookSheets(title: string, legend: LegendEntry[], features: MapFeature[], hiddenLayers: string[], variant: number | null, tag: string | null = null): Sheet[] {
  const drawn = new Set(features
    .filter((f) => f.properties.status === 'active' && inVariant(f.properties, variant) && inTag(f, tag))
    .map((f) => f.properties.layer))
  const themes = SHEET_LAYERS.filter((layer) => drawn.has(layer) && !hiddenLayers.includes(layer))
  return [
    { theme: null, title, legend },
    ...themes.map((layer) => ({
      theme: layer,
      title: `${title} · ${t(`editor.layers.${layer}`)}`,
      legend: legend.filter((entry) => entry.layer == null || entry.layer === layer),
    })),
  ]
}

/** A page to draw: a sheet of the book, or the detail of a cluster of the plan. */
type Page = { sheet: Sheet; scale: number; center: [number, number]; detail: PlacedCluster | null }

/** Renders the map and writes the PDF, one page per sheet; resolves with the file name. */
export async function exportPdf(source: MapLibreMap, input: PdfInput, onProgress?: (step: 'map' | 'pdf', sheet?: { page: number; pages: number }) => void): Promise<string> {
  const sheets: Sheet[] = input.sheets?.length ? input.sheets : [{ theme: null, title: input.title, legend: input.legend }]
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: input.orientation, unit: 'mm', format: input.paper.toLowerCase(), compress: true })
  doc.setProperties({ title: pdfText(input.title), creator: 'Semisto Terranova', author: pdfText(input.author ?? '') })
  const letters = await drawPlanPages(doc, source, input, { firstPage: true, onProgress })
  if (input.plantList?.length) drawPlantList(doc, input.plantList, { ...input, details: letters })
  const kind = sheets.length > 1 ? `-${slug(t('drawing.pdf.book_file'))}` : ''
  const fileName = `${slug(input.title) || 'plan'}${kind}-1-${input.scale}.pdf`
  doc.save(fileName)
  return fileName
}

/**
 * Draws one plan (or book of sheets) onto `doc`, with the detail sheets of
 * its crowded beds right after it; resolves with the letter of each plant
 * held in a detail sheet (featureId → letter). `firstPage`: the plan starts
 * on the document's first page, else on a new page of its own paper;
 * `numbering`: what the title block says of the plan's place in a larger
 * set (« Planche 2 / 5 »), instead of counting its own pages.
 */
export async function drawPlanPages(doc: JsPDF, source: MapLibreMap, input: PdfInput, options: {
  firstPage: boolean
  numbering?: { page: number; pages: number } | null
  onProgress?: (step: 'map' | 'pdf', sheet?: { page: number; pages: number }) => void
}): Promise<Map<number, string>> {
  const layout = pageLayout(input.paper, input.orientation)
  const sheets: Sheet[] = input.sheets?.length ? input.sheets : [{ theme: null, title: input.title, legend: input.legend }]
  const numbered = input.plantList != null
  const pages: Page[] = sheets.map((sheet) => ({ sheet, scale: input.scale, center: input.center, detail: null }))
  const letters = new Map<number, string>()
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]
    options.onProgress?.('map', { page: i + 1, pages: pages.length })
    const image = await renderMap(source, {
      center: page.center, scale: page.scale, frame: layout.frame, hiddenLayers: input.hiddenLayers, variant: input.variant, tag: input.tag,
      hiddenKinds: input.hiddenKinds, hiddenIds: input.hiddenIds, theme: page.sheet.theme, hideBoundary: input.hideBoundary,
      numbered,
      // The plan's crowded beds: a detail sheet each, right after the plan, at a scale where every number reads.
      onClusters: numbered && i === 0 && page.detail == null ? (clusters) => {
        const plants = page.sheet.legend.filter((entry) => entry.layer == null || entry.layer === 'plants')
        const details = clusters.map((cluster): Page => {
          for (const id of cluster.featureIds) letters.set(id, cluster.letter!)
          return {
            sheet: { theme: null, title: `${input.title} · ${t('drawing.pdf.plant_list.detail_title', { letter: cluster.letter ?? '', numbers: cluster.label })}`, legend: plants },
            ...detailFrame(cluster.bounds, layout.frame, input.scale),
            detail: cluster,
          }
        })
        pages.splice(1, 0, ...details)
      } : undefined,
    })
    options.onProgress?.('pdf', { page: i + 1, pages: pages.length })
    if (i > 0 || !options.firstPage) doc.addPage(input.paper.toLowerCase(), input.orientation)
    const numbering = options.numbering !== undefined
      ? (page.detail == null ? options.numbering : null)
      : pages.length > 1 ? { page: i + 1, pages: pages.length } : null
    drawSheet(doc, layout, { ...input, scale: page.scale }, page.sheet, image, numbering)
  }
  return letters
}

/** One page: the map in its frame, then the title block with this sheet's title and legend. */
export function drawSheet(doc: JsPDF, layout: Layout, input: PdfInput, sheet: Sheet, image: string, numbering: { page: number; pages: number } | null) {
  const { frame, cartouche: cart } = layout
  const big = input.paper === 'A3'

  // Map and frame.
  doc.addImage(image, 'JPEG', frame.x, frame.y, frame.w, frame.h, undefined, 'FAST')
  doc.setDrawColor('#1b1712')
  doc.setLineWidth(0.35)
  doc.rect(frame.x, frame.y, frame.w, frame.h, 'S')
  drawNorthArrow(doc, frame.x + frame.w - 11, frame.y + 11)

  // Sources, bottom right of the map.
  if (input.sources.length) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(5.5)
    const text = pdfText(`${t('drawing.pdf.sources')} : ${input.sources.join(' · ')}`)
    const lines: string[] = doc.splitTextToSize(text, frame.w * 0.6)
    const height = lines.length * 2.3 + 1.6
    const width = Math.max(...lines.map((l) => doc.getTextWidth(l))) + 3
    doc.setFillColor('#ffffff')
    doc.rect(frame.x + frame.w - width - 0.2, frame.y + frame.h - height - 0.2, width, height, 'F')
    doc.setTextColor('#423a30')
    doc.text(lines, frame.x + frame.w - width + 1.3, frame.y + frame.h - height + 2.1)
  }

  // Title block.
  doc.setLineWidth(0.3)
  doc.rect(cart.x, cart.y, cart.w, cart.h, 'S')
  const c1 = cart.w * 0.36
  const c3 = Math.max(cart.w * 0.2, 42)
  const c2 = cart.w - c1 - c3
  doc.line(cart.x + c1, cart.y, cart.x + c1, cart.y + cart.h)
  doc.line(cart.x + c1 + c2, cart.y, cart.x + c1 + c2, cart.y + cart.h)

  let y = cart.y + (big ? 8 : 7)
  doc.setTextColor('#1b1712')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(big ? 15 : 12)
  const titleLines: string[] = doc.splitTextToSize(pdfText(sheet.title), c1 - 8)
  doc.text(titleLines.slice(0, 2), cart.x + 4, y)
  y += (big ? 6 : 5) * Math.min(titleLines.length, 2) + 0.5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(big ? 8.5 : 7.5)
  doc.setTextColor('#332d25')
  const date = new Intl.DateTimeFormat(localeTag(), { dateStyle: 'long' }).format(new Date())
  const facts = [
    `${t('drawing.pdf.date')} : ${date}`,
    input.author ? `${t('drawing.pdf.author')} : ${input.author}` : null,
    input.areaM2 ? `${t('drawing.pdf.area')} : ${formatArea(input.areaM2)}` : null,
  ].filter((v): v is string => Boolean(v))
  facts.forEach((fact, i) => doc.text(pdfText(fact), cart.x + 4, y + i * (big ? 4.2 : 3.6)))
  doc.setFontSize(6)
  doc.setTextColor('#6e6355')
  const signed = input.signature?.name ? `${input.signature.name} · ${t('drawing.pdf.made_with')}` : t('drawing.pdf.made_with')
  doc.text(pdfText(signed), cart.x + 4, cart.y + cart.h - 3)
  const logo = input.signature?.logo
  if (logo) {
    const size = logoSize(logo, Math.min(28, c1 * 0.3), big ? 14 : 11)
    doc.addImage(logo.data, 'PNG', cart.x + c1 - 4 - size.w, cart.y + cart.h - 6 - size.h, size.w, size.h)
  }

  // Legend.
  const lx = cart.x + c1 + 4
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(big ? 8.5 : 7.5)
  doc.setTextColor('#1b1712')
  doc.text(pdfText(t('drawing.pdf.legend')), lx, cart.y + 6)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(big ? 7.5 : 6.5)
  const rowHeight = big ? 4.6 : 4
  const rows = Math.max(1, Math.floor((cart.h - 11) / rowHeight))
  const columns = Math.max(1, Math.floor((c2 - 6) / 40))
  const capacity = rows * columns
  const legend = sheet.legend
  const shown = legend.length > capacity ? legend.slice(0, capacity - 1) : legend
  const columnWidth = (c2 - 6) / columns
  shown.forEach((entry, i) => {
    const x = lx + Math.floor(i / rows) * columnWidth
    const ey = cart.y + 11 + (i % rows) * rowHeight
    drawLegendSwatch(doc, entry, x, ey - 1)
    doc.setTextColor('#332d25')
    const label: string[] = doc.splitTextToSize(pdfText(entry.label), columnWidth - 9)
    doc.text(label[0] ?? '', x + 8, ey)
  })
  if (shown.length < legend.length) {
    const i = shown.length
    doc.setTextColor('#6e6355')
    doc.text(pdfText(t('drawing.pdf.more', { count: legend.length - shown.length })), lx + Math.floor(i / rows) * columnWidth + 8, cart.y + 11 + (i % rows) * rowHeight)
  }

  // Scale.
  const sx = cart.x + c1 + c2 + 5
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(big ? 11 : 9.5)
  doc.setTextColor('#1b1712')
  doc.text(pdfText(t('drawing.pdf.scale_label', { scale: formatNumber(input.scale) })), sx, cart.y + (big ? 9 : 8))
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6.5)
  doc.setTextColor('#6e6355')
  doc.text(pdfText(`${input.paper} ${t(`drawing.pdf.${input.orientation}`).toLowerCase()}`), sx, cart.y + (big ? 13 : 11.5))
  if (numbering) doc.text(pdfText(t('drawing.pdf.sheet_number', numbering)), sx, cart.y + (big ? 17 : 15))
  drawScaleBar(doc, input.scale, sx + 1, cart.y + cart.h - (big ? 14 : 12), c3 - 12)
}

export function slug(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
}
