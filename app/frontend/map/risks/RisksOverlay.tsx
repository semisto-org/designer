import { featureCollection } from '@turf/turf'
import type { GeoJSONSource, Map as MapLibreMap, MapGeoJSONFeature, MapMouseEvent } from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useDrawingState } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { isPlant } from '@/map/plants/properties'
import { usePlanting } from '@/map/plants/store'
import { speciesStrata } from '@/map/plants/strata'
import { HALO, PERIMETER_COLORS, RISK_SEVERITY_COLORS } from '@/map/risks/colors'
import type { Perimeters } from '@/map/risks/perimeters'
import { RISK_ICONS, risksActions, useRisks } from '@/map/risks/store'
import { inMoment } from '@/map/time/moment'
import { growingPlant, sizeAtMoment } from '@/map/time/plants'
import type { MapFeature } from '@/types'

const CORRIDORS = 'risk-corridors'
const PERIMETERS = 'risk-perimeters'
const PICTOS = 'risk-pictos'
const PICTO_CIRCLE = `${PICTOS}-circle`
const PICTO_ICON = `${PICTOS}-icon`
const RELOAD_AFTER_MS = 1500

type Pictos = GeoJSON.FeatureCollection<GeoJSON.Point, { key: string; severity: string; icon: string }>

function fillAndLine(map: MapLibreMap, id: string, data: Perimeters, dashed: boolean) {
  const source = map.getSource(id) as GeoJSONSource | undefined
  if (source) {
    source.setData(data)
    return
  }
  const before = ['plant-crowns-reach', 'plant-crowns-fill', 'features-fill', 'features-line'].find((layer) => map.getLayer(layer))
  const color = ['match', ['get', 'kind'], 'corridor', PERIMETER_COLORS.corridor, 'fire', PERIMETER_COLORS.fire, PERIMETER_COLORS.fall]
  map.addSource(id, { type: 'geojson', data })
  map.addLayer({ id: `${id}-fill`, type: 'fill', source: id, paint: { 'fill-color': color as never, 'fill-opacity': 0.12 } }, before)
  map.addLayer({
    id: `${id}-line`, type: 'line', source: id,
    paint: { 'line-color': color as never, 'line-opacity': 0.75, 'line-width': 1.4, ...(dashed ? { 'line-dasharray': ['literal', [3, 2]] } : {}) },
  }, before)
}

function pictos(map: MapLibreMap, data: Pictos) {
  const source = map.getSource(PICTOS) as GeoJSONSource | undefined
  if (source) {
    source.setData(data)
    return
  }
  map.addSource(PICTOS, { type: 'geojson', data })
  map.addLayer({
    id: PICTO_CIRCLE, type: 'circle', source: PICTOS,
    paint: {
      'circle-radius': 13,
      'circle-color': ['match', ['get', 'severity'], 'high', RISK_SEVERITY_COLORS.high, RISK_SEVERITY_COLORS.watch] as never,
      'circle-stroke-color': HALO, 'circle-stroke-width': 2,
    },
  })
  map.addLayer({
    id: PICTO_ICON, type: 'symbol', source: PICTOS,
    layout: { 'icon-image': ['concat', 'drawing-icon-', ['get', 'icon']], 'icon-size': 0.7, 'icon-allow-overlap': true },
  })
}

function safely(fn: () => void) {
  try {
    fn()
  } catch {
    // A style being swapped refuses sources until it loaded: its `styledata` brings us back.
  }
}

function remove(map: MapLibreMap) {
  safely(() => {
    for (const id of [PICTO_ICON, PICTO_CIRCLE, `${PERIMETERS}-line`, `${PERIMETERS}-fill`, `${CORRIDORS}-line`, `${CORRIDORS}-fill`]) if (map.getLayer(id)) map.removeLayer(id)
    for (const id of [PICTOS, PERIMETERS, CORRIDORS]) if (map.getSource(id)) map.removeSource(id)
  })
}

type Shapes = typeof import('@/map/risks/perimeters')

/** A tree's height at the moment shown, for its fall circle; null when it does not count. */
function treeHeightAt(shapes: Shapes, feature: MapFeature, editor: Pick<ReturnType<typeof useEditor>, 'moment' | 'timeline'>, data: ReturnType<typeof usePlanting>['data']): number | null {
  if (feature.properties.kind === 'existing_tree') {
    const height = Number(feature.properties.height_m)
    return Number.isFinite(height) && height >= shapes.FALL_MIN_HEIGHT_M ? height : null
  }
  if (!isPlant(feature)) return null
  // How high it grows and falls: its species' strata, as on the server.
  const strata = speciesStrata(feature, data)
  if (!strata || !shapes.FALL_STRATA.includes(strata)) return null
  const size = sizeAtMoment(feature, growingPlant(feature, data, strata), editor.moment, editor.timeline)
  return size && size.height >= shapes.FALL_MIN_HEIGHT_M ? size.height : null
}

/**
 * Always mounted in the editor (C18, C19, R05):
 * - the strip kept clear under each overhead power line, with the networks layer;
 * - the « Périmètres de sécurité » when asked (« Risques extrêmes » panel):
 *   the circle each tree would reach if it fell, at its height on the time
 *   strip's moment, and the band around each zone at fire risk;
 * - a pictogram per risk still to look at while the panel is open or asked to stay; a click
 *   opens the panel on it.
 * The risks are read again a moment after the drawing changes.
 */
export default function RisksOverlay() {
  const editor = useEditor()
  const map = editor.instance
  const { data: planting } = usePlanting(editor.map.id)
  const hidden = useDrawingState((s) => s.hiddenLayers)
  const risks = useRisks()
  const { features, moment, timeline, mode } = editor
  const networks = editor.canEdit && !hidden.includes('networks')
  const wanted = editor.activePanel === 'risks' || risks.showOnMap
  const visible = (feature: MapFeature) => feature.properties.status !== 'rejected' && inMoment(feature.properties, moment, timeline.arrival, mode)

  // Buffers and circles (turf) load only once a strip or a perimeter is to be drawn.
  const overhead = networks && features.some((f) => f.properties.kind === 'electric_line' && f.properties.buried === false)
  const [shapes, setShapes] = useState<Shapes | null>(null)
  useEffect(() => {
    if ((overhead || risks.perimeters) && !shapes) void import('@/map/risks/perimeters').then((module) => setShapes(() => module))
  }, [overhead, risks.perimeters, shapes])

  useEffect(() => {
    if (wanted) void risksActions.load(editor.map.id, networks)
  }, [wanted, editor.map.id, networks])

  // The drawing changed: read the risks again once it settles.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (!wanted) return
    const timer = window.setTimeout(() => void risksActions.load(editor.map.id, networks, true), RELOAD_AFTER_MS)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [features])

  const corridors = useMemo<Perimeters>(
    () => (overhead && shapes ? shapes.corridorBands(features.filter(visible)) : featureCollection([])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [features, overhead, shapes, moment, timeline, mode],
  )

  const perimeters = useMemo<Perimeters>(() => {
    if (!risks.perimeters || !shapes) return featureCollection([])
    const shown = features.filter(visible)
    const falls = shown.flatMap((feature) => {
      if (feature.geometry.type !== 'Point' || hidden.includes(feature.properties.layer)) return []
      const height = treeHeightAt(shapes, feature, editor, planting)
      return height ? [shapes.fallCircle(feature.geometry.coordinates as [number, number], height, feature.properties.id)] : []
    })
    return featureCollection([...shapes.fireBands(shown).features, ...falls]) as Perimeters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [features, risks.perimeters, shapes, moment, timeline, mode, planting, hidden])

  const points = useMemo<Pictos>(() => featureCollection(
    wanted && risks.data
      ? risks.data.items.filter((item) => item.point && !item.seen).map((item) => ({
        type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: item.point! },
        properties: { key: item.key, severity: item.severity, icon: RISK_ICONS[item.kind] },
      }))
      : [],
  ), [wanted, risks.data])

  const latest = useRef({ corridors, perimeters, points })
  latest.current = { corridors, perimeters, points }
  useEffect(() => {
    const apply = () => safely(() => {
      fillAndLine(map, CORRIDORS, latest.current.corridors, true)
      fillAndLine(map, PERIMETERS, latest.current.perimeters, true)
      pictos(map, latest.current.points)
    })
    apply()
    // Only what a base map change dropped: sending the same data again at
    // every `styledata` redraws the map, which can bring the next one.
    const reinstall = () => { if (![CORRIDORS, PERIMETERS, PICTOS].every((id) => map.getSource(id))) apply() }
    map.on('styledata', reinstall)
    return () => { map.off('styledata', reinstall) }
  }, [map, corridors, perimeters, points])
  useEffect(() => () => remove(map), [map])

  useEffect(() => {
    const onClick = (event: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
      if (editor.drawing) return
      const key = event.features?.[0]?.properties?.key
      if (typeof key !== 'string') return
      risksActions.focus(key)
      editor.openPanel('risks')
    }
    const pointer = () => { map.getCanvas().style.cursor = 'pointer' }
    const reset = () => { map.getCanvas().style.cursor = '' }
    map.on('click', PICTO_CIRCLE, onClick)
    map.on('mouseenter', PICTO_CIRCLE, pointer)
    map.on('mouseleave', PICTO_CIRCLE, reset)
    return () => {
      map.off('click', PICTO_CIRCLE, onClick)
      map.off('mouseenter', PICTO_CIRCLE, pointer)
      map.off('mouseleave', PICTO_CIRCLE, reset)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, editor.drawing])

  return null
}
