import type { Feature, Polygon } from 'geojson'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { MapFeatureCollection } from '@/types'
import { inkPolygons } from './stroke.ts'

/**
 * The ink of the pen engine on any map that draws features (editor, public
 * map, dossier): one filled outline per stroke, in a source of its own next
 * to the features. The features source keeps the centre lines (to pick,
 * select and move a sketch) without the strokes' data, flagged `inked`.
 */
export const INK_SOURCE = 'ink-strokes'
export const INK_LAYERS = ['ink-halo', 'ink-fill']

const WHITE = '#ffffff'

type Cached = { key: string; polygons: Feature<Polygon>[] }
const cache = new Map<number | string, Cached>()

const colorOf = (properties: Record<string, unknown>) => {
  const style = properties.style as { color?: unknown } | undefined
  const color = typeof style?.color === 'string' && /^#[0-9a-f]{6}$/i.test(style.color) ? style.color.toLowerCase() : '#1b1712'
  return color
}

/** The ink polygons of every sketch drawn with the pen engine, rebuilt only for a sketch that changed. */
export function inkCollection(data: MapFeatureCollection): { type: 'FeatureCollection'; features: Feature<Polygon>[] } {
  const features: Feature<Polygon>[] = []
  const seen = new Set<number | string>()
  for (const feature of data.features) {
    const properties = (feature.properties ?? {}) as Record<string, unknown>
    if (properties.kind !== 'sketch' || properties.strokes == null) continue
    const id = (properties.id as number | undefined) ?? (feature.id as number)
    seen.add(id)
    const key = `${properties.lockVersion ?? ''}:${properties.updatedAt ?? ''}:${colorOf(properties)}:${JSON.stringify(feature.geometry).length}`
    let cached = cache.get(id)
    if (!cached || cached.key !== key) {
      cached = { key, polygons: inkPolygons(feature as Feature, colorOf(properties), 1) }
      cache.set(id, cached)
    }
    // The ink follows the sketch's live properties (variant, status, tags…).
    for (const polygon of cached.polygons) {
      features.push({ ...polygon, properties: { ...polygon.properties, status: properties.status, variant_id: properties.variant_id, tags: properties.tags, tracing: properties.tracing, sketch_layer_id: properties.sketch_layer_id ?? null } })
    }
  }
  for (const id of [...cache.keys()]) if (!seen.has(id)) cache.delete(id)
  return { type: 'FeatureCollection', features }
}

/** The features as the features source holds them: a sketch's strokes stay out (they can be large), `inked` says the ink layer draws it. */
export function withoutStrokes(data: MapFeatureCollection): MapFeatureCollection {
  if (!data.features.some((f) => f.properties?.kind === 'sketch' && f.properties?.strokes != null)) return data
  return {
    ...data,
    features: data.features.map((f) => {
      if (f.properties?.kind !== 'sketch' || f.properties?.strokes == null) return f
      const { strokes: _strokes, ...properties } = f.properties as Record<string, unknown>
      return { ...f, properties: { ...properties, inked: true } } as unknown as typeof f
    }),
  }
}

/** Adds (once) or refreshes the ink source and its layers, just above the features' lines. */
export function installInk(map: MapLibreMap, data: MapFeatureCollection) {
  const collection = inkCollection(data)
  const source = map.getSource(INK_SOURCE) as GeoJSONSource | undefined
  if (source) {
    source.setData(collection)
    return
  }
  if (collection.features.length === 0 && !hasSketches(data)) return
  map.addSource(INK_SOURCE, { type: 'geojson', data: collection, tolerance: 0.2 })
  // White ink keeps a fine dark edge, so it reads on a light map as on a photo.
  map.addLayer({
    id: 'ink-halo',
    type: 'line',
    source: INK_SOURCE,
    filter: ['==', ['get', 'ink_color'], WHITE],
    paint: { 'line-color': '#1b1712', 'line-width': 1, 'line-opacity': ['*', 0.55, ['get', 'ink_opacity']] },
  })
  map.addLayer({
    id: 'ink-fill',
    type: 'fill',
    source: INK_SOURCE,
    paint: { 'fill-color': ['get', 'ink_color'], 'fill-opacity': ['get', 'ink_opacity'], 'fill-antialias': true },
  })
}

const hasSketches = (data: MapFeatureCollection) => data.features.some((f) => f.properties?.kind === 'sketch')

/** Each named layer's own opacity (« Calques de croquis »), on top of the brush's. */
export function setInkOpacities(map: MapLibreMap, opacities: Record<number, number>) {
  if (!map.getLayer('ink-fill')) return
  const entries = Object.entries(opacities).filter(([, opacity]) => opacity < 1)
  const layerOpacity = entries.length
    ? ['match', ['coalesce', ['get', 'sketch_layer_id'], -1], ...entries.flatMap(([id, opacity]) => [Number(id), opacity]), 1]
    : 1
  map.setPaintProperty('ink-fill', 'fill-opacity', ['*', ['get', 'ink_opacity'], layerOpacity] as never)
  map.setPaintProperty('ink-halo', 'line-opacity', ['*', 0.55, ['get', 'ink_opacity'], layerOpacity] as never)
}
