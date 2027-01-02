import { featureCollection, polygon } from '@turf/turf'
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { strataKey } from '@/map/drawing/hidden'
import { useDrawingState } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { isPlant } from '@/map/plants/properties'
import { usePlanting } from '@/map/plants/store'
import { plantStrata, speciesStrata } from '@/map/plants/strata'
import { useStudio } from '@/map/studio/store'
import { heldSun, LOWEST_SUN } from '@/map/studio/sun'
import { shadowCasters } from '@/map/time/casters'
import { crownShadow, leafyOn } from '@/map/time/growth'
import { inMoment } from '@/map/time/moment'
import { growingPlant, sizeAtMoment } from '@/map/time/plants'
import { hedgeShadow, hedgeSizeAtMoment } from '@/map/time/hedges'
import { hedgeGrowth } from '@/relief/hedges'

const SOURCE = 'time-shade'
const FILL = `${SOURCE}-fill`
const LINE = `${SOURCE}-line`
// design-lint-ok: MapLibre paint takes colour values (prune-700, the notebook's ink wash)
const SHADE_COLOR = '#4a4668'
/** Past this many shadows, they are drawn one by one instead of merged (merging costs more than it shows). */
const MERGE_LIMIT = 400

type Shadows = FeatureCollection<Polygon | MultiPolygon>

type Union = typeof import('@turf/union').union

// Merging shapes takes polyclip and its big-number maths, about 80 KB the
// editor does not need until a season's shade is first shown.
let union: Union | null = null
let unionLoading: Promise<void> | null = null

export function useUnion(wanted: boolean): Union | null {
  const [, setLoaded] = useState(union != null)
  useEffect(() => {
    if (!wanted || union) return
    let live = true
    unionLoading ??= import('@turf/union').then((m) => { union = m.union }).catch(() => { unionLoading = null })
    void unionLoading.then(() => { if (live) setLoaded(true) })
    return () => { live = false }
  }, [wanted])
  return union
}

/**
 * One wash of shade: overlapping shadows merged, so where two trees shade the
 * same ground it is not darker. Until `union` arrives, drawn one by one.
 * `bare`: the shadows of trees without their leaves, a much lighter wash.
 */
export function merged(rings: [number, number][][], union: Union | null, bare = false): Shadows {
  const polygons = rings.map((ring) => polygon([ring], { bare }))
  if (!union || polygons.length < 2 || polygons.length > MERGE_LIMIT) return featureCollection(polygons)
  try {
    const one = union(featureCollection(polygons))
    if (one) one.properties = { bare }
    return featureCollection(one ? [one as Feature<Polygon | MultiPolygon>] : polygons)
  } catch {
    return featureCollection(polygons)
  }
}

function install(map: MapLibreMap, data: Shadows) {
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined
  if (source) {
    source.setData(data)
    return
  }
  // Under the crowns (and every other feature), over the base map and the region's layers.
  const before = ['plant-crowns-reach', 'plant-crowns-fill', 'features-fill', 'features-line'].find((id) => map.getLayer(id))
  map.addSource(SOURCE, { type: 'geojson', data })
  map.addLayer({ id: FILL, type: 'fill', source: SOURCE, paint: { 'fill-color': SHADE_COLOR, 'fill-opacity': ['case', ['get', 'bare'], 0.07, 0.28] } }, before)
  map.addLayer({ id: LINE, type: 'line', source: SOURCE, paint: { 'line-color': SHADE_COLOR, 'line-opacity': ['case', ['get', 'bare'], 0.25, 0.45], 'line-width': 1, 'line-dasharray': ['literal', [3, 2]] } }, before)
}

function safeInstall(map: MapLibreMap, data: Shadows) {
  try {
    install(map, data)
  } catch {
    // A style being swapped refuses sources until it loaded: its `styledata` brings us back.
  }
}

/**
 * The noon shade of the time strip (map/time): under each crown, the shadow
 * it casts at solar noon on 21 June or 21 December, at the size the plant
 * has at the moment shown. In December a deciduous tree has lost its
 * leaves: only a light wash for its branches, so the ground it leaves to
 * the winter sun reads as such. Nothing while no season is picked. In the
 * studio, the sun one holds (map/studio/Sky) throws them at any hour.
 */
export default function ShadeOverlay() {
  const editor = useEditor()
  const map = editor.instance
  const { data } = usePlanting(editor.map.id)
  const hidden = useDrawingState((s) => s.hiddenLayers)
  const hiddenStrata = useDrawingState((s) => s.hiddenStrata)
  const { features, moment, timeline, shade, mode } = editor
  // Dragging the sun redraws the shadows a breath behind it, never the other way round.
  const held = useDeferredValue(useStudio((s) => (s.on ? s.sun : null)))
  const union = useUnion(shade != null || held != null)

  const shadows = useMemo<Shadows>(() => {
    if (held) {
      const centre = map.getCenter().toArray()
      const sun = heldSun(held.season, held.minutes, Number(timeline.today.slice(0, 4)), centre)
      if (sun.altitude < LOWEST_SUN) return featureCollection([])
      const casters = shadowCasters({ features, moment, timeline, mode }, data, hidden, hiddenStrata)
      const season = held.season === 'december' ? 'december' : 'june'
      const under = (leafy: boolean) => casters.filter((c) => c.leafy(season) === leafy).flatMap((c) => c.shadow(sun))
      return featureCollection([...merged(under(false), union, true).features, ...merged(under(true), union).features])
    }
    if (!shade) return featureCollection([])
    const rings: [number, number][][] = []
    const bare: [number, number][][] = []
    // The hedges cast their shade too, at the height they have then; bare in December, as a deciduous shrub.
    for (const feature of features) {
      if (feature.geometry.type !== 'LineString') continue
      const growth = hedgeGrowth(feature.properties.kind, feature.properties)
      if (!growth || feature.properties.status === 'rejected' || hidden.includes(feature.properties.layer)) continue
      if (!inMoment(feature.properties, moment, timeline.arrival, mode)) continue
      const size = hedgeSizeAtMoment(feature.properties, growth, moment, timeline)
      if (!size) continue
      const line = feature.geometry.coordinates as [number, number][]
      const leafy = leafyOn({ strata: growth.strata, plantType: null, foliage: null }, shade, line[0]?.[1] ?? 50)
      ;(leafy ? rings : bare).push(...hedgeShadow(line, size, shade))
    }
    for (const feature of features) {
      if (hidden.includes('plants')) break
      if (!isPlant(feature) || feature.geometry.type !== 'Point' || feature.properties.status === 'rejected') continue
      if (!inMoment(feature.properties, moment, timeline.arrival, mode)) continue
      const strata = plantStrata(feature, data)
      if (!strata || hiddenStrata.includes(strataKey(strata))) continue
      const plant = growingPlant(feature, data, speciesStrata(feature, data))
      const size = sizeAtMoment(feature, plant, moment, timeline)
      if (!plant || !size) continue
      const ring = crownShadow(feature.geometry.coordinates as [number, number], plant, size, shade)
      if (ring) (leafyOn(plant, shade, feature.geometry.coordinates[1]) ? rings : bare).push(ring)
    }
    return featureCollection([...merged(bare, union, true).features, ...merged(rings, union).features])
  }, [held, map, features, moment, timeline, shade, mode, data, hidden, hiddenStrata, union])

  const latest = useRef(shadows)
  latest.current = shadows
  useEffect(() => {
    // Only when a new style dropped the source: `styledata` also follows
    // every change made to the current style (see PlantsOverlay).
    const apply = () => {
      if (!map.getSource(SOURCE)) safeInstall(map, latest.current)
    }
    safeInstall(map, latest.current)
    map.on('styledata', apply)
    return () => {
      map.off('styledata', apply)
    }
  }, [map])
  useEffect(() => safeInstall(map, shadows), [map, shadows])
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
