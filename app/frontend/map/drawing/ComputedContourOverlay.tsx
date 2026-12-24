import type { FeatureCollection, LineString } from 'geojson'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useMemo } from 'react'
import { t } from '@/lib/i18n'
import { computedContour } from '@/map/drawing/computedContour'
import { DAYLIGHT_COLORS } from '@/map/earthworks/daylight'
import { useEditor } from '@/map/editor/EditorContext'
import { whenStyleReady } from '@/map/layers/styleReady'

const SOURCE = 'computed-contour'
const HALO = 'computed-contour-halo'
const LINE = 'computed-contour-line'
const LABEL = 'computed-contour-label'

function install(map: MapLibreMap, data: FeatureCollection<LineString>) {
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined
  if (source) {
    source.setData(data)
    ;[HALO, LINE, LABEL].forEach((id) => map.getLayer(id) && map.moveLayer(id))
    return
  }
  map.addSource(SOURCE, { type: 'geojson', data })
  map.addLayer({
    id: HALO, type: 'line', source: SOURCE,
    layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: { 'line-color': DAYLIGHT_COLORS.halo, 'line-width': 3.5, 'line-opacity': 0.75 },
  })
  map.addLayer({
    id: LINE, type: 'line', source: SOURCE,
    layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: { 'line-color': DAYLIGHT_COLORS.label, 'line-width': 2, 'line-dasharray': [3, 2] },
  })
  map.addLayer({
    id: LABEL, type: 'symbol', source: SOURCE, minzoom: 17,
    layout: {
      'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': t('relief.contour.computed'),
      'text-size': 12, 'text-font': ['Noto Sans Regular'], 'text-offset': [0, 1.4],
    },
    paint: { 'text-color': DAYLIGHT_COLORS.label, 'text-halo-color': DAYLIGHT_COLORS.halo, 'text-halo-width': 1.6 },
  })
}

/**
 * While an element traced with « Suivre la courbe » is selected, the contour
 * as the relief gives it, dashed under the taut line proposed: the person sees
 * what was smoothed, and how far they move from it when they adjust the line.
 */
export default function ComputedContourOverlay() {
  const { instance: map, features, selectedId } = useEditor()

  const data = useMemo<FeatureCollection<LineString>>(() => {
    const feature = selectedId == null ? undefined : features.find((f) => f.properties.id === selectedId)
    const geometry = feature && computedContour(feature.geometry, feature.properties as Record<string, unknown>)
    return { type: 'FeatureCollection', features: geometry ? [{ type: 'Feature', geometry, properties: {} }] : [] }
  }, [features, selectedId])

  useEffect(() => {
    // Nothing to draw and nothing drawn yet: most maps never need the layer.
    if (!data.features.length && !map.getSource(SOURCE)) return
    let cancel = whenStyleReady(map, () => install(map, data))
    const reinstall = () => { cancel(); cancel = whenStyleReady(map, () => { if (!map.getSource(SOURCE)) install(map, data) }) }
    map.on('styledata', reinstall)
    return () => {
      cancel()
      map.off('styledata', reinstall)
    }
  }, [map, data])

  useEffect(() => () => {
    [HALO, LINE, LABEL].forEach((id) => map.getLayer(id) && map.removeLayer(id))
    if (map.getSource(SOURCE)) map.removeSource(SOURCE)
  }, [map])

  return null
}
