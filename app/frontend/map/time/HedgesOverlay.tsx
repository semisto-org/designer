import { featureCollection } from '@turf/turf'
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useMemo, useRef } from 'react'
import { useDrawingState } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { PLAN_STRATA_COLORS } from '@/map/plants/strataColors'
import { hedgeBand, hedgeSizeAtMoment } from '@/map/time/hedges'
import { inMoment, isFuture } from '@/map/time/moment'
import { merged, useUnion } from '@/map/time/ShadeOverlay'
import { hedgeGrowth } from '@/relief/hedges'

const SOURCE = 'time-hedges'
const FILL = `${SOURCE}-fill`
const LINE = `${SOURCE}-line`

type Bands = FeatureCollection<Polygon | MultiPolygon>

function install(map: MapLibreMap, data: Bands) {
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined
  if (source) {
    source.setData(data)
    return
  }
  // Under the plants' crowns and the drawn lines: the hedge's own line stays on top of its foliage.
  const before = ['plant-crowns-reach', 'plant-crowns-fill', 'features-line'].find((id) => map.getLayer(id))
  map.addSource(SOURCE, { type: 'geojson', data })
  map.addLayer({ id: FILL, type: 'fill', source: SOURCE, paint: { 'fill-color': PLAN_STRATA_COLORS.sub_canopy, 'fill-opacity': 0.38 } }, before)
  map.addLayer({ id: LINE, type: 'line', source: SOURCE, paint: { 'line-color': PLAN_STRATA_COLORS.canopy, 'line-opacity': 0.45, 'line-width': 1 } }, before)
}

function safeInstall(map: MapLibreMap, data: Bands) {
  try {
    install(map, data)
  } catch {
    // A style being swapped refuses sources until it loaded: its `styledata` brings us back.
  }
}

/**
 * The hedges growing on the time strip (map/time): at year 5, 15 or 30,
 * each hedge, windbreak and hedge bank covers the band of foliage it has
 * then, from a row of young whips to the width it is kept at (the 3D view's
 * growth, relief/hedges.ts). Nothing today or on arrival: the drawn line
 * says it there.
 */
export default function HedgesOverlay() {
  const editor = useEditor()
  const map = editor.instance
  const hidden = useDrawingState((s) => s.hiddenLayers)
  const { features, moment, timeline, mode } = editor
  const future = isFuture(moment)
  const union = useUnion(future)

  const bands = useMemo<Bands>(() => {
    if (!future) return featureCollection([])
    const rings: [number, number][][] = []
    for (const feature of features) {
      if (feature.geometry.type !== 'LineString') continue
      const growth = hedgeGrowth(feature.properties.kind, feature.properties)
      if (!growth || feature.properties.status === 'rejected' || hidden.includes(feature.properties.layer)) continue
      if (!inMoment(feature.properties, moment, timeline.arrival, mode)) continue
      const size = hedgeSizeAtMoment(feature.properties, growth, moment, timeline)
      if (size) rings.push(...hedgeBand(feature.geometry.coordinates as [number, number][], size.width))
    }
    return merged(rings, union)
  }, [future, features, moment, timeline, mode, hidden, union])

  const latest = useRef(bands)
  latest.current = bands
  useEffect(() => {
    const apply = () => {
      if (!map.getSource(SOURCE)) safeInstall(map, latest.current)
    }
    safeInstall(map, latest.current)
    map.on('styledata', apply)
    return () => {
      map.off('styledata', apply)
    }
  }, [map])
  useEffect(() => safeInstall(map, bands), [map, bands])
  useEffect(() => () => {
    try {
      for (const id of [LINE, FILL]) if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(SOURCE)) map.removeSource(SOURCE)
    } catch {
      // The map is already gone.
    }
  }, [map])

  return null
}
