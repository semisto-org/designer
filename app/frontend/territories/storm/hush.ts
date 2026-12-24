import type { Map as MapLibreMap } from 'maplibre-gl'
import { DETAIL_LAYER, type DetailLayer } from '@/territories/maquette/detailLayer'

/** How far the maquette's colours go to paper while water runs over it. */
const QUIET = 0.6
const PALE = { 'raster-saturation': -0.55, 'raster-contrast': -0.18, 'raster-brightness-min': 0.12 } as const

/**
 * While a storm plays, the land goes pale like a first wash and the dossier's
 * own colours step back: the eye goes to the water, and to the hedges.
 * Returns what gives the colours back.
 */
export function hush(map: MapLibreMap): () => void {
  const undo: (() => void)[] = []
  const paint = (id: string, name: string, value: number) => {
    const before = map.getPaintProperty(id, name as 'raster-saturation')
    map.setPaintProperty(id, name as 'raster-saturation', value)
    undo.push(() => { if (map.getLayer(id)) map.setPaintProperty(id, name as 'raster-saturation', before) })
  }
  for (const { id, type } of map.getStyle().layers) {
    if (type === 'raster') for (const [name, value] of Object.entries(PALE)) paint(id, name, value)
  }
  if (map.getLayer('territory-basin-fill')) paint('territory-basin-fill', 'fill-opacity', 0)
  const detail = () => (map.getLayer(DETAIL_LAYER) as unknown as { implementation?: DetailLayer } | undefined)?.implementation
  detail()?.hush(QUIET)
  undo.push(() => detail()?.hush(0))
  return () => undo.forEach((step) => step())
}
