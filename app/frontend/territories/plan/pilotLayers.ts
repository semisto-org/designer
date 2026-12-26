import type { Feature, Polygon } from 'geojson'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { PAPER } from '@/territories/model'
import { INKS } from '@/territories/plan/ink'
import { edgesOf, type ValleyShape } from '@/territories/works/drawing'
import type { BBox } from '@/types'

const SOURCE = 'plan-valleys'
const VEIL = 'plan-valleys-veil'
const LAYERS = [VEIL, SOURCE, 'plan-valleys-edge', 'plan-valleys-line']
/** The veil goes this far around the commune (degrees). */
const AROUND = 0.2

/**
 * The small valleys where to start, as one rings them on a paper map, or the
 * chosen one alone: with a veil on all that is not them.
 */
export function layValleys(map: MapLibreMap, shapes: ValleyShape[], chosen: number | null, bbox: BBox): () => void {
  const shown = chosen == null ? shapes : shapes.filter(({ properties }) => properties.valley === chosen)
  const under = map.getLayer('model-shade') ? 'model-shade' : undefined
  map.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: shown }, tolerance: 0.2 })
  map.addSource(VEIL, { type: 'geojson', data: allBut(shown, bbox) })
  map.addLayer({ id: VEIL, type: 'fill', source: VEIL, paint: { 'fill-color': PAPER, 'fill-opacity': chosen == null ? 0.55 : 0.7 } }, under)
  // Not seen, but a click finds it.
  if (chosen == null) map.addLayer({ id: SOURCE, type: 'fill', source: SOURCE, paint: { 'fill-opacity': 0 } }, under)
  // A light line under the dark one: it is read on a wood as on a field.
  map.addLayer({ id: 'plan-valleys-edge', type: 'line', source: SOURCE, layout: { 'line-join': 'round' }, paint: { 'line-color': PAPER, 'line-width': 6, 'line-opacity': 0.9 } }, under)
  map.addLayer({ id: 'plan-valleys-line', type: 'line', source: SOURCE, layout: { 'line-join': 'round' }, paint: { 'line-color': INKS.basin, 'line-width': 2.8 } }, under)
  return () => {
    for (const id of LAYERS) if (map.getLayer(id)) map.removeLayer(id)
    for (const id of [SOURCE, VEIL]) if (map.getSource(id)) map.removeSource(id)
  }
}

/** Which valley lies under a point of the map. */
export function valleyAt(map: MapLibreMap, { lng, lat }: { lng: number; lat: number }): number | null {
  if (!map.getLayer(SOURCE)) return null
  return (map.queryRenderedFeatures(map.project([lng, lat]), { layers: [SOURCE] })[0]?.properties.valley as number | undefined) ?? null
}

function allBut(shapes: ValleyShape[], [west, south, east, north]: BBox): Feature<Polygon> {
  const [w, s, e, n] = [west - AROUND, south - AROUND, east + AROUND, north + AROUND]
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]], ...shapes.flatMap(edgesOf)] } }
}
