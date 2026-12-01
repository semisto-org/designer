import type { FilterSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { PLAN_COLORS } from '../map/plants/strataColors.ts'
import { pixelsPerMeter } from './gardenLayer.ts'

const EDGE = 'public-path-edge'
const RIBBON = 'public-path-ribbon'
const ZOOMS = [12, 14, 16, 17, 18, 19, 20, 21, 22, 24]
const FILTER = ['all', ['==', ['geometry-type'], 'LineString'], ['in', ['get', 'kind'], ['literal', ['path', 'track']]]] as unknown as FilterSpecification
const PLANNED = ['==', ['get', 'planned'], true]

/**
 * Paths and tracks as a sand band of their true width (`width_m`, 1.2 m when
 * the snapshot has none), as the editor's « rendu présentation » paints them:
 * a 2 px line was lost under the crowns of year 15. Above the crowns, under
 * the points and names. Idempotent.
 */
export function installPathRibbons(map: MapLibreMap, latitude: number) {
  if (map.getLayer(RIBBON) || !map.getSource('features')) return
  const width = (extraM: number) => {
    const metres = ['+', ['to-number', ['coalesce', ['get', 'width_m'], 1.2], 1.2], extraM]
    return ['interpolate', ['exponential', 2], ['zoom'], ...ZOOMS.flatMap((zoom) => [zoom, ['max', ['*', metres, pixelsPerMeter(zoom, latitude)], 2]])]
  }
  const before = map.getLayer('features-point') ? 'features-point' : undefined
  map.addLayer({
    id: EDGE,
    type: 'line',
    source: 'features',
    filter: FILTER,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': PLAN_COLORS.pathEdge, 'line-width': width(0.35) as never, 'line-opacity': ['case', PLANNED, 0.45, 0.6] as never, 'line-blur': 1 },
  }, before)
  map.addLayer({
    id: RIBBON,
    type: 'line',
    source: 'features',
    filter: FILTER,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': PLAN_COLORS.pathFill, 'line-width': width(0) as never, 'line-opacity': ['case', PLANNED, 0.8, 0.95] as never },
  }, before)
}
