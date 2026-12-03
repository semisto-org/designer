import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useMemo } from 'react'
import { formatArea } from '@/lib/i18n'
import { useDrawingState } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { LAYER_COLORS } from '@/map/layers/features'
import { whenStyleReady } from '@/map/layers/styleReady'
import { downspoutZones, type WaterFeature } from '@/map/water/collection'

const SOURCE = 'downspout-zones'
const LAYERS = ['downspout-zones-line', 'downspout-zones-label'] as const
type Zones = GeoJSON.FeatureCollection<GeoJSON.Polygon, { area: string }>

function install(map: MapLibreMap, data: Zones) {
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined
  if (source) {
    source.setData(data)
    LAYERS.forEach((id) => map.getLayer(id) && map.moveLayer(id))
    return
  }
  map.addSource(SOURCE, { type: 'geojson', data })
  map.addLayer({
    id: LAYERS[0], type: 'line', source: SOURCE, minzoom: 16,
    layout: { 'line-join': 'round' },
    paint: { 'line-color': LAYER_COLORS.water, 'line-width': 1.5, 'line-dasharray': [2, 2], 'line-opacity': 0.85 },
  })
  map.addLayer({
    id: LAYERS[1], type: 'symbol', source: SOURCE, minzoom: 18,
    layout: { 'text-field': ['get', 'area'], 'text-size': 12, 'text-font': ['Noto Sans Regular'], 'text-allow-overlap': false },
    // design-lint-ok: MapLibre paints with colours, not CSS classes; white is the paper halo of every map label
    paint: { 'text-color': LAYER_COLORS.water, 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
  })
}

/**
 * Always mounted in the editor: the part of its roof each downspout drains
 * (map/water/collection), a dashed outline with its m², shown with the
 * water layer. Only drawn when a roof has more than one downspout: one
 * downspout drains the whole roof, which the roof's own outline already shows.
 */
export default function DownspoutZonesOverlay() {
  const editor = useEditor()
  const map = editor.instance
  const hiddenLayers = useDrawingState((s) => s.hiddenLayers)
  const hidden = hiddenLayers.includes('water') || editor.moment === 'arrival'
  const hasDownspouts = editor.features.some((f) => f.properties.kind === 'downspout')

  const data = useMemo<Zones>(() => {
    if (hidden || !hasDownspouts) return { type: 'FeatureCollection', features: [] }
    const zones = [...downspoutZones(editor.features as unknown as WaterFeature[]).values()]
    const perRoof = new Map<unknown, number>()
    for (const zone of zones) perRoof.set(zone.roofId, (perRoof.get(zone.roofId) ?? 0) + 1)
    return {
      type: 'FeatureCollection',
      features: zones.filter((zone) => (perRoof.get(zone.roofId) ?? 0) > 1)
        .map((zone) => ({ type: 'Feature', geometry: zone.zone, properties: { area: formatArea(zone.area) } })),
    }
  }, [editor.features, hidden, hasDownspouts])

  useEffect(() => {
    let cancel = () => {}
    const timer = window.setTimeout(() => { cancel = whenStyleReady(map, () => install(map, data)) }, 0)
    const reinstall = () => { cancel(); cancel = whenStyleReady(map, () => { if (!map.getSource(SOURCE)) install(map, data) }) }
    map.on('styledata', reinstall)
    return () => {
      window.clearTimeout(timer)
      cancel()
      map.off('styledata', reinstall)
    }
  }, [map, data])

  useEffect(() => () => {
    LAYERS.forEach((id) => map.getLayer(id) && map.removeLayer(id))
    if (map.getSource(SOURCE)) map.removeSource(SOURCE)
  }, [map])

  return null
}
