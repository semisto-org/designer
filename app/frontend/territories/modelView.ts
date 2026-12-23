import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Polygon } from 'geojson'
import type { BBox, RegionLayerData } from '@/types'

/** How much the maquette's relief is stretched, so a Belgian valley can be read at all. */
export const MODEL_EXAGGERATION = 2.5

/** How far around the commune places are named, in shares of its width and height. */
const NEIGHBOURHOOD = 0.22

/** The commune's box and a margin around it: only true neighbours are named on the maquette. */
export function neighbourhood([w, s, e, n]: BBox): Polygon {
  const x = (e - w) * NEIGHBOURHOOD
  const y = (n - s) * NEIGHBOURHOOD
  return { type: 'Polygon', coordinates: [[[w - x, s - y], [e + x, s - y], [e + x, n + y], [w - x, n + y], [w - x, s - y]]] }
}

/**
 * The photo the maquette opens on: the latest one taken in summer that
 * covers the whole region, woods and hedges in leaf. Null when the region
 * has none: the map's usual photo stays.
 */
export function summerPhoto(layers: Pick<RegionLayerData, 'key' | 'options'>[]): string | null {
  const summers = layers.filter(({ options }) => options.season === 'summer' && options.partial !== true && !options.infrared_of)
  summers.sort((a, b) => Number(b.options.year ?? 0) - Number(a.options.year ?? 0))
  return summers[0]?.key ?? null
}

/** The aerial photo, a little brighter: they are dark once tilted. */
const PHOTO_PAINT = { 'raster-brightness-min': 0.18, 'raster-saturation': 0.25, 'raster-contrast': 0.08 }
const PHOTO_DEFAULT = { 'raster-brightness-min': 0, 'raster-saturation': 0, 'raster-contrast': 0 }

/** Brightens the base photo for the maquette, or gives it back its own tones. */
export function paintPhoto(map: MapLibreMap, layerId: string | null, on: boolean) {
  if (!layerId || map.getLayer(layerId)?.type !== 'raster') return
  for (const [key, value] of Object.entries(on ? PHOTO_PAINT : PHOTO_DEFAULT)) map.setPaintProperty(layerId, key as 'raster-saturation', value)
}
