import type { GeoJSONSource } from 'maplibre-gl'
import { featureCollection } from '@turf/turf'
import { ShieldAlert } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { formatLength, t } from '@/lib/i18n'
import { useDrawingState } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { isPlant } from '@/map/plants/properties'
import { usePlanting } from '@/map/plants/store'
import { speciesStrata } from '@/map/plants/strata'
import { PERIMETER_COLORS } from '@/map/risks/colors'
import { FALL_MIN_HEIGHT_M, FALL_STRATA, fallCircle, overheadLine } from '@/map/risks/perimeters'
import { RiskCard } from '@/map/risks/RisksPanel'
import { risksActions, risksOf, useRisks } from '@/map/risks/store'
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
 * The risks that name this element (« Risques extrêmes »), and for a tree
 * the ground it would reach if it fell, today and once adult, drawn on the
 * map while it is selected; for an overhead line, its strip kept clear.
 */
export default function RiskSection({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const map = editor.instance
  const risks = useRisks()
  const { data: planting } = usePlanting(editor.map.id)
  const hidden = useDrawingState((s) => s.hiddenLayers)
  const networks = editor.canEdit && !hidden.includes('networks')

  useEffect(() => { void risksActions.load(editor.map.id, networks) }, [editor.map.id, networks])

  const items = risksOf(risks.data, feature.properties.id)
  const heights = useMemo(() => fallHeights(feature, planting, editor.timeline), [feature, planting, editor.timeline])
  const line = overheadLine(feature.properties)

  useEffect(() => {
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

  if (!heights && !line && items.length === 0) return null
  const metres = formatLength

  return (
    <section className="space-y-2" aria-labelledby={`risk-section-${feature.properties.id}`}>
      <h3 id={`risk-section-${feature.properties.id}`} className="flex items-center gap-2 text-sm font-semibold text-loam-900">
        <ShieldAlert className="h-4 w-4 text-humus-600" aria-hidden />{t('risks.section.title')}
      </h3>
      {heights && (
        <p className="text-sm text-loam-700">
          {heights.adult != null
            ? t('risks.section.fall_growing', { today: heights.today != null ? metres(heights.today) : t('risks.section.not_planted'), adult: metres(heights.adult) })
            : t('risks.section.fall', { value: metres(heights.today!) })}
        </p>
      )}
      {line && <p className="text-sm text-loam-700">{t('risks.section.corridor', { height: metres(line.heightM), clearance: metres(line.clearanceM) })}</p>}
      {items.length > 0 && (
        <ul className="space-y-2">
          {items.map((item) => <RiskCard key={item.key} item={item} />)}
        </ul>
      )}
    </section>
  )
}
