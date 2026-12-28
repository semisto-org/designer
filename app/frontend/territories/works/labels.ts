import type { Feature, MultiPolygon, Polygon } from 'geojson'
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { PAPER, SERIF } from '@/territories/model'
import type { Look } from '@/territories/plan/layers'
import { INKS } from '@/territories/plan/ink'
import type { PlanKind } from '@/types/territories'
import type { Spot } from './drawing'

/**
 * What each main work is, on a paper tag pinned where it stands: its name and
 * the figure that says what it does. The largest come first, from afar; the
 * others as one comes near, wherever there is room. A click on a tag opens
 * the work.
 */
export const LABELS = 'plan-labels'
const INK = '#2b2622'
const FAINT = '#5b5148'

/** From which zoom a kind is named, for the few largest and for the others; and what goes first. */
const FROM: Partial<Record<PlanKind, [first: number, others: number, rank: number]>> = {
  basin: [11, 12.6, 0], wet: [12, 13.2, 1], alley: [12.6, 13.8, 2], hedge: [13, 14, 3], link: [13, 14, 4], forest: [13.2, 14.2, 5], orchard: [13.2, 14.4, 6], garden: [13.2, 14.4, 7], pond: [14.6, 15.2, 8],
}
/** From afar the plan's places carry their pins: no tag between them. In the rain, there are none, and only what holds the water is named from afar. */
const APART = 12.6
const HOLDS: PlanKind[] = ['basin', 'wet', 'hedge', 'pond']
const LATER = 1.6
/** So many of a kind are among its largest. */
const FIRST = 8

/** `words`: a work's name and its figure (words.ts); `pinned`: the places that already carry a numbered pin. */
export function layLabels(map: MapLibreMap, spots: Spot[], { look, words, pinned }: { look: Look; words: (spot: Spot) => [string, string | null]; pinned: { lng: number; lat: number }[] }): () => void {
  for (const kind of Object.keys(FROM) as PlanKind[]) if (!map.hasImage(tag(kind))) map.addImage(tag(kind), ...paperTag(INKS[kind]))
  const weight = ({ kind, houses = 0, m3 = 0, ha = 0, drained_ha = 0 }: Spot) => (kind === 'basin' ? houses * 100 + m3 / 1000 : drained_ha + ha)
  const count = new Map<PlanKind, number>()
  const features = [...spots].sort((a, b) => weight(b) - weight(a)).flatMap((spot) => {
    const known = FROM[spot.kind]
    if (!known) return []
    const nth = count.get(spot.kind) ?? 0
    count.set(spot.kind, nth + 1)
    const [name, figure] = words(spot)
    const { lng, lat, ...figures } = spot
    const first = known[nth < FIRST ? 0 : 1]
    const from = look === 'plan' ? Math.max(first, APART) : first + (HOLDS.includes(spot.kind) ? 0 : LATER)
    return [{ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [lng, lat] }, properties: { ...figures, name, figure: figure ?? '', tag: tag(spot.kind), from, rank: known[2] * 1000 + nth, high: pinned.some((pin) => pin.lng === lng && pin.lat === lat) } }]
  })
  const data = { type: 'FeatureCollection' as const, features }
  if (map.getSource(LABELS)) (map.getSource(LABELS) as GeoJSONSource).setData(data)
  else map.addSource(LABELS, { type: 'geojson', data })
  if (!map.getLayer(LABELS)) map.addLayer({
    id: LABELS, type: 'symbol', source: LABELS, filter: ['>=', ['zoom'], ['get', 'from']],
    layout: {
      'text-field': ['format', ['get', 'name'], { 'font-scale': 1 }, ['case', ['==', ['get', 'figure'], ''], '', '\n'], {}, ['get', 'figure'], { 'font-scale': 0.94, 'text-color': FAINT }],
      'text-font': [SERIF], 'text-size': 16, 'text-line-height': 1.15, 'text-max-width': 13, 'text-padding': 4,
      // Above its place, and above the pin where there is one.
      'text-anchor': 'bottom', 'text-offset': ['case', ['get', 'high'], ['literal', [0, -2.8]], ['literal', [0, -1.15]]],
      'icon-image': ['get', 'tag'], 'icon-text-fit': 'both',
      'symbol-sort-key': ['get', 'rank'],
    },
    paint: { 'text-color': INK },
  })
  return () => {
    if (map.getLayer(LABELS)) map.removeLayer(LABELS)
    if (map.getSource(LABELS)) map.removeSource(LABELS)
  }
}

/** Only the works of these kinds keep their tag; null: all. `within`: only those in this outline. */
export function labelOnly(map: MapLibreMap, only: PlanKind[] | null, within: Feature<Polygon | MultiPolygon> | null = null) {
  if (!map.getLayer(LABELS)) return
  const kinds: ExpressionSpecification = only ? ['all', ['match', ['get', 'kind'], only.length ? only : ['none'], true, false], ['>=', ['zoom'], ['-', ['get', 'from'], 0.8]]] : ['>=', ['zoom'], ['get', 'from']]
  map.setFilter(LABELS, within ? ['all', ['within', within], kinds] : kinds)
}

const tag = (kind: PlanKind) => `plan-tag-${kind}`

/** A slip of paper with its tail, edged in the ink of its kind; it stretches around the words, never its corners nor its tail. */
function paperTag(ink: string): Parameters<MapLibreMap['addImage']> extends [string, ...infer Rest] ? Rest : never {
  const [ratio, wide, high, round, tail] = [2, 60, 32, 7, 9]
  const canvas = document.createElement('canvas')
  canvas.width = wide * ratio
  canvas.height = (high + tail) * ratio
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D
  pen.scale(ratio, ratio)
  const [left, top, right, bottom, middle] = [1.5, 1.5, wide - 1.5, high - 0.5, wide / 2]
  pen.beginPath()
  pen.moveTo(left + round, top)
  pen.arcTo(right, top, right, bottom, round)
  pen.arcTo(right, bottom, left, bottom, round)
  pen.lineTo(middle + 6, bottom)
  pen.lineTo(middle, high + tail - 1.5)
  pen.lineTo(middle - 6, bottom)
  pen.arcTo(left, bottom, left, top, round)
  pen.arcTo(left, top, right, top, round)
  pen.closePath()
  pen.fillStyle = PAPER
  pen.fill()
  pen.lineWidth = 2
  pen.lineJoin = 'round'
  pen.strokeStyle = ink
  pen.stroke()
  const at = (value: number) => value * ratio
  return [pen.getImageData(0, 0, canvas.width, canvas.height), {
    pixelRatio: ratio, content: [at(9), at(5), at(wide - 9), at(high - 5)],
    stretchX: [[at(round + 3), at(middle - 8)], [at(middle + 8), at(wide - round - 3)]], stretchY: [[at(round + 3), at(high - round - 3)]],
  }]
}
