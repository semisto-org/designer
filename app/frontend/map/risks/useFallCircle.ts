import type { GeoJSONSource } from 'maplibre-gl'
import { featureCollection } from '@turf/turf'
import { useEffect, useMemo } from 'react'
import { useEditor } from '@/map/editor/EditorContext'
import { isPlant } from '@/map/plants/properties'
import { usePlanting } from '@/map/plants/store'
import { speciesStrata } from '@/map/plants/strata'
import { PERIMETER_COLORS } from '@/map/risks/colors'
import { FALL_MIN_HEIGHT_M, FALL_STRATA, fallCircle } from '@/map/risks/perimeters'
import { plantSizeAt } from '@/map/time/growth'
import { growingPlant, sizeAtMoment } from '@/map/time/plants'
import type { MapFeature } from '@/types'

const SOURCE = 'risk-selected-fall'

/** Today's and the adult height of a tree, for its fall circles (C19). */
function fallHeights(feature: MapFeature, data: ReturnType<typeof usePlanting>['data'], timeline: ReturnType<typeof useEditor>['timeline']) {
  if (feature.geometry.type !== 'Point') return null
  if (feature.properties.kind === 'existing_tree') {
    const height = Number(feature.properties.height_m)
    return Number.isFinite(height) && height > 0 ? { today: height, adult: null } : null
  }
  if (!isPlant(feature)) return null
  // How high it grows and falls: its species' strata, as on the server.
  const strata = speciesStrata(feature, data)
  if (!strata || !FALL_STRATA.includes(strata)) return null
  const plant = growingPlant(feature, data, strata)
  const adult = plant && plantSizeAt(plant, 'adult')
  if (!plant || !adult || adult.height < FALL_MIN_HEIGHT_M) return null
  const today = sizeAtMoment(feature, plant, 'today', timeline)
  return { today: today?.height ?? null, adult: adult.height }
}

/**
 * The ground a tree would reach if it fell, today and once adult (null when
 * it is no tall tree), drawn on the map while its sheet is open.
 */
export function useFallCircle(feature: MapFeature) {
  const editor = useEditor()
  const map = editor.instance
  const { data: planting } = usePlanting(editor.map.id)
  const heights = useMemo(() => fallHeights(feature, planting, editor.timeline), [feature, planting, editor.timeline])

  useEffect(() => {
    // No map in the 3D view: its models show the tree.
    if (!map || !heights || feature.geometry.type !== 'Point') return
    const center = feature.geometry.coordinates as [number, number]
    const rings = [heights.today, heights.adult].filter((h): h is number => h != null && h > 0).map((h) => fallCircle(center, h, feature.properties.id))
    const data = featureCollection(rings)
    try {
      const source = map.getSource(SOURCE) as GeoJSONSource | undefined
      if (source) source.setData(data)
      else {
        map.addSource(SOURCE, { type: 'geojson', data })
        map.addLayer({ id: `${SOURCE}-line`, type: 'line', source: SOURCE, paint: { 'line-color': PERIMETER_COLORS.fall, 'line-width': 1.6, 'line-dasharray': ['literal', [2, 2]] } })
      }
    } catch {
      // The style is being swapped: the circles come back with the next selection.
    }
    return () => {
      try {
        if (map.getLayer(`${SOURCE}-line`)) map.removeLayer(`${SOURCE}-line`)
        if (map.getSource(SOURCE)) map.removeSource(SOURCE)
      } catch {
        // Already gone with the style.
      }
    }
  }, [map, feature.properties.id, feature.geometry, heights])

  return heights
}
