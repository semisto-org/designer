import type { Map as MapLibreMap } from 'maplibre-gl'
import { DETAIL_LAYER, type DetailLayer } from '@/territories/maquette/detailLayer'

/** How far the maquette's colours go to paper while water runs over it, among the trees of a plan, or under the map of what changes. */
const QUIET = { storm: 0.6, plan: 0.35, change: 0.8 }
const PALE = {
  storm: { 'raster-saturation': -0.55, 'raster-contrast': -0.18, 'raster-brightness-min': 0.12 },
  // Under a plan the land keeps some of its green.
  plan: { 'raster-saturation': -0.2, 'raster-contrast': -0.2, 'raster-brightness-min': 0.14 },
  // Nothing but what changes has a colour: the paper comes through the photograph.
  change: { 'raster-saturation': -0.7, 'raster-contrast': -0.3, 'raster-brightness-min': 0.34, 'raster-opacity': 0.42 },
} as const

/**
 * While a storm plays or a plan is shown, the land goes pale like a first wash and the dossier's
 * own colours step back: the eye goes to the water, and to the hedges.
 * Returns what gives the colours back.
 */
export function hush(map: MapLibreMap, under: keyof typeof PALE = 'storm'): () => void {
  const undo: (() => void)[] = []
  const paint = (id: string, name: string, value: number) => {
    const before = map.getPaintProperty(id, name as 'raster-saturation')
    map.setPaintProperty(id, name as 'raster-saturation', value)
    undo.push(() => { if (map.getLayer(id)) map.setPaintProperty(id, name as 'raster-saturation', before) })
  }
  for (const { id, type } of map.getStyle().layers) {
    if (type === 'raster') for (const [name, value] of Object.entries(PALE[under])) paint(id, name, value)
  }
  if (map.getLayer('territory-basin-fill')) paint('territory-basin-fill', 'fill-opacity', 0)
  const detail = () => (map.getLayer(DETAIL_LAYER) as unknown as { implementation?: DetailLayer } | undefined)?.implementation
  detail()?.hush(QUIET[under])
  undo.push(() => detail()?.hush(0))
  return () => undo.forEach((step) => step())
}
