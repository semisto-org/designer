import { PLANT_SHEET_SHOWN } from '@/map/tracing/sheets'
import { clickClaimers } from '@/map/featurePick'
import { circle } from '@turf/turf'
import type { Feature, FeatureCollection, Point, Polygon } from 'geojson'
import { MapPin, X } from 'lucide-react'
import type { FilterSpecification, GeoJSONSource, MapLayerMouseEvent, Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useMemo, useRef } from 'react'
import { t } from '@/lib/i18n'
import { strataKey } from '@/map/drawing/hidden'
import { drawingStore, useDrawingState } from '@/map/drawing/store'
import { setBaseFilter } from '@/map/drawing/style'
import { useEditor, type Editor } from '@/map/editor/EditorContext'
import { ensureLabelBackground, markerLabel } from '@/map/layers/labels'
import { espalierBand } from '@/map/plants/espalier'
import { espalierBearing, graftProperty, keptProperty, isPatch, isPlant, numberProperty, trainedCrown, TRAINABLE_STRATA, trainingProperty } from '@/map/plants/properties'
import { scheduleReload, setPlacing, usePlanting } from '@/map/plants/store'
import { FEATURES_SOURCE, featureLabelFilter } from '@/map/layers/features'
import { mustRaise, stackFeatureLayers } from '@/map/layers/stack'
import { plantLabelRank, plantLabelText, plantLabelZoom, type PlantLabelStyle } from '@/map/plants/labelRank'
import { plantLabelStyleStore, usePlantLabelStyle } from '@/map/plants/labelStyle'
import { drawsCrown, plantIsSupport, plantStrata, speciesStrata, STRATA_COLORS } from '@/map/plants/strata'
import { ensureSupportHatch, SUPPORT_HATCH } from '@/map/plants/supportHatch'
import { crownOrder, darken, inkOn, PLAN_COLORS, PLAN_STRATA_COLORS } from '@/map/plants/strataColors'
import { applyPlantsVisibility } from '@/map/plants/visibility'
import { CLUSTER_LAYER, clusterBounds, LEADERS_SOURCE, spreadPlantNumbers } from '@/map/plants/numberSpread'
import { setPlantLabels } from '@/map/plants/labelIndex'
import { DESIGN_MODE_STATE, GROUND_IN_PROJECT_OPACITY, IN_DRAWN_VIEW, IN_PLAN_LOOK, isPlannedPlant, PLANNED_OPACITY } from '@/map/scenario'
import { inMoment } from '@/map/time/moment'
import { ScaleSection } from '@/map/plants/ScaleSection'
import { growthKey } from '@/map/time/growth'
import { growingPlant, sizeAtMoment } from '@/map/time/plants'
import type { PlantingState, Strata } from '@/types/plants'
import { ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'

const CROWNS = 'plant-crowns'
const LABELS = 'plant-labels'
const NUMBERS = 'plant-numbers'
/** Numbers show from the zoom where plant names do: below it, the dots alone. */
const NUMBERS_FROM_ZOOM = 17
/** Each tree's trunk, a dot at the foot of its crown in the « rendu présentation ». */
const TRUNKS = 'plant-trunks'

// `reach`: the hatched disc of a support plant, the ground it feeds (not a crown).
// `order`: drawing order within each crown layer (see crownOrder).
type CrownProps = { featureId: number; color: string; planColor: string; planEdge: string; planOpacity: number; planRim: boolean; planted: boolean; selected: boolean; support: boolean; order: number; reach?: boolean }
// `featureId` makes crowns and names select their plant (see map/featurePick).
type LabelProps = { featureId: number; label: string; planted: boolean; minZoom: number; rank: number }
// A plant's number written inside its point (« Numéro » mode).
type NumberProps = { featureId: number; number: string; color: string; ink: string; planted: boolean; selected: boolean }
/** Each plant's strata colour, for its point in the features source, and whether a crown stands for it. */
type PointColors = Map<number, { color: string; crowned: boolean }>

const PLANTED = ['get', 'planted'] as unknown as boolean
// Plants in the ground fade behind the project while the editor shows « Projet » (map/time/mode).
const GROUND_FADE = ['case', ['==', ['global-state', DESIGN_MODE_STATE], 'project'], GROUND_IN_PROJECT_OPACITY, 1] as unknown as number
const NOT_REACH = ['!', ['to-boolean', ['get', 'reach']]] as never
// « Rendu présentation » (map/presentation/render) and « vue dessinée »
// (map/drawn): crowns as soft washes.
const RENDER = IN_PLAN_LOOK as unknown as boolean
// In the drawn view, a plant already in the ground is part of the base
// plan: a grey wash under the project's colours, as a designer draws what is there.
const DRAWN_GROUND = ['all', IN_DRAWN_VIEW, PLANTED] as unknown as boolean
const SELECTED = ['get', 'selected'] as unknown as boolean

/** A crown's wash and rim in the « rendu présentation ». */
function planColors(strata: Strata) {
  const planColor = PLAN_STRATA_COLORS[strata]
  return { planColor, planEdge: darken(planColor, 0.3), planOpacity: PLAN_OPACITY[strata] ?? 0.85, planRim: strata === 'canopy' }
}

/** Tall crowns are lighter washes, so what grows under them still shows through. */
const PLAN_OPACITY: Partial<Record<Strata, number>> = { canopy: 0.62, sub_canopy: 0.72 }

/** Strata whose plants are trees: a trunk dot at their foot on the plan. */
const TREE_STRATA: ReadonlySet<Strata> = new Set(['canopy', 'sub_canopy'])

/**
 * The ground a support plant feeds (m, radius): its cuttings are dropped and
 * its roots shed nitrogen around it, further than its crown when it is cut
 * back every year.
 */
const SUPPORT_REACH_M = 2

/**
 * Crowns as real-size circles (metres), at the moment of the time strip:
 * each plant's spread at its age then, from its species' adult size and
 * years to maturity (the 3D view's growth model, map/time); the adult crown
 * while that is unknown. What the moment leaves out (the plan on arrival,
 * drafts until the future, a support plant that gave way) has no crown,
 * and plants of a hidden strata are left out altogether.
 */
function crownsOf(editor: Editor, data: PlantingState | null, labelStyle: PlantLabelStyle, hiddenStrata: string[]) {
  const crowns: Feature<Polygon, CrownProps>[] = []
  const labels: Feature<Point, LabelProps>[] = []
  const points: PointColors = new Map()
  const numbers: Feature<Point, NumberProps>[] = []
  const trunks: Feature<Point>[] = []
  for (const feature of editor.features) {
    if (!isPlant(feature) || feature.geometry.type !== 'Point' || feature.properties.status === 'rejected') continue
    if (!inMoment(feature.properties, editor.moment, editor.timeline.arrival, editor.mode)) continue
    const strata = plantStrata(feature, data)
    // « Calques » or the legend hid this strata: no crown, name or number.
    if (data && hiddenStrata.includes(strataKey(strata))) continue
    const species = data?.species[String(numberProperty(feature, 'species_id'))]
    const variety = species ? data?.varieties[String(numberProperty(feature, 'variety_id'))] : undefined
    // Its number, then the name the person gave it (else its species and
    // variety), or the short latin code when the viewer asked for it.
    const label = plantLabelText({
      number: numberProperty(feature, 'number'),
      ownName: feature.properties.name,
      speciesName: species ? (species.commonName ?? species.latinName) : null,
      varietyName: variety?.name,
      latinName: variety?.latinName ?? species?.latinName,
    }, labelStyle)
    if (label) {
      // A climber has no crown on the plan: named like a small plant.
      const crownM = drawsCrown(strata) ? species?.crownM : null
      labels.push({
        type: 'Feature',
        geometry: feature.geometry,
        properties: {
          featureId: feature.properties.id,
          planted: !isPlannedPlant(feature.properties),
          label,
          minZoom: plantLabelZoom(crownM),
          rank: plantLabelRank(crownM),
        },
      })
    }
    const number = numberProperty(feature, 'number')
    if (number != null && number > 0) {
      const color = strata ? STRATA_COLORS[strata] : '#3d7d42'
      numbers.push({
        type: 'Feature',
        geometry: feature.geometry,
        properties: {
          featureId: feature.properties.id,
          number: String(number),
          color,
          ink: inkOn(color),
          planted: !isPlannedPlant(feature.properties),
          selected: editor.selectedId === feature.properties.id || editor.selection.includes(feature.properties.id),
        },
      })
    }
    if (!strata || !species) continue
    points.set(feature.properties.id, { color: STRATA_COLORS[strata], crowned: false })
    if (!drawsCrown(strata)) continue
    // It grows as its species does; only its strata (colour, layer) follows its training.
    const grows = speciesStrata(feature, data) ?? strata
    const size = sizeAtMoment(feature, growingPlant(feature, data, grows), editor.moment, editor.timeline)
    if (size === null) continue
    points.set(feature.properties.id, { color: STRATA_COLORS[strata], crowned: true })
    const crownM = size ? size.spread : trainedCrown(species.crownM, trainingProperty(feature), grows, graftProperty(feature, grows), keptProperty(feature))
    const radiusM = Math.max(crownM / 2, 0.15)
    // An espalier is a thin band along its wires, as one draws it on a plan.
    const polygon = TRAINABLE_STRATA.includes(grows) && trainingProperty(feature) === 'espalier'
      ? espalierBand(feature.geometry.coordinates as [number, number], crownM, espalierBearing(feature))
      : circle(feature.geometry.coordinates, radiusM / 1000, { steps: 40, units: 'kilometers' })
    const support = plantIsSupport(feature, data)
    const order = crownOrder(strata, radiusM)
    if (TREE_STRATA.has(strata)) trunks.push({ type: 'Feature', geometry: feature.geometry, properties: { order } })
    if (support) {
      const reach = circle(feature.geometry.coordinates, Math.max(radiusM, SUPPORT_REACH_M) / 1000, { steps: 40, units: 'kilometers' })
      crowns.push({
        ...reach,
        properties: { featureId: feature.properties.id, color: STRATA_COLORS[strata], ...planColors(strata), planted: !isPlannedPlant(feature.properties), selected: false, support, order, reach: true },
      })
    }
    crowns.push({
      ...polygon,
      properties: {
        featureId: feature.properties.id,
        color: STRATA_COLORS[strata],
        ...planColors(strata),
        planted: !isPlannedPlant(feature.properties),
        selected: editor.selectedId === feature.properties.id || editor.selection.includes(feature.properties.id),
        support,
        order,
      },
    })
  }
  return {
    crowns: { type: 'FeatureCollection', features: crowns } as FeatureCollection<Polygon, CrownProps>,
    labels: { type: 'FeatureCollection', features: labels } as FeatureCollection<Point, LabelProps>,
    numbers: { type: 'FeatureCollection', features: numbers } as FeatureCollection<Point, NumberProps>,
    trunks: { type: 'FeatureCollection', features: trunks } as FeatureCollection<Point>,
    points,
  }
}

// Names of planned plants fade with their crowns. Big crowns are named
// first (from zoom 17) and win collisions; small plants follow as one zooms in.
const plantLabel = (() => {
  const { layout, paint } = markerLabel(['get', 'label'], { 'symbol-sort-key': ['get', 'rank'], 'text-padding': 6 })
  const opacity = ['case', PLANTED, ['*', 1, GROUND_FADE], PLANNED_OPACITY] as never
  return { layout, paint: { ...paint, 'text-opacity': opacity, 'icon-opacity': opacity } }
})()

function install(map: MapLibreMap, data: ReturnType<typeof crownsOf>) {
  ensureLabelBackground(map)
  ensureSupportHatch(map)
  colorPoints(map, data.points)
  // Plants are named here, by crown size: not a second time by the features layer.
  setBaseFilter(map, 'features-label', featureLabelFilter({ withPlants: false }))
  const crowns = map.getSource(CROWNS) as GeoJSONSource | undefined
  if (crowns) {
    crowns.setData(data.crowns)
    ;(map.getSource(LABELS) as GeoJSONSource | undefined)?.setData(data.labels)
    spreadPlantNumbers(map, data.numbers)
    ;(map.getSource(TRUNKS) as GeoJSONSource | undefined)?.setData(data.trunks)
    raiseNumbers(map)
    stackFeatureLayers(map)
    return
  }
  // Added under the feature lines; stackFeatureLayers then lifts them over
  // every surface and line (zones, beds, paths), under the points and names.
  const before = map.getLayer('features-line') ? 'features-line' : undefined
  map.addSource(CROWNS, { type: 'geojson', data: data.crowns })
  map.addSource(LABELS, { type: 'geojson', data: data.labels })
  map.addSource(NUMBERS, { type: 'geojson', data: data.numbers })
  map.addSource(LEADERS_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  map.addSource(TRUNKS, { type: 'geojson', data: data.trunks })
  // Every crown wears its strata colour over a white ring, readable on aerial
  // photos as on plans. Planted: solid crown. Planned: faint fill and a
  // dashed outline at 75 % opacity.
  // « Rendu présentation »: each crown casts a soft shadow to the north, where
  // the sun sends it in Europe, as a designer's plan gives its trees volume.
  map.addLayer({
    id: `${CROWNS}-shadow`,
    type: 'fill',
    source: CROWNS,
    layout: { 'fill-sort-key': ['get', 'order'] },
    filter: NOT_REACH,
    paint: {
      'fill-color': PLAN_COLORS.shadow,
      'fill-opacity': ['case', RENDER, 0.18, 0],
      'fill-translate': ['interpolate', ['exponential', 2], ['zoom'], 16, ['literal', [-0.3, -0.9]], 20, ['literal', [-3, -9]], 22, ['literal', [-12, -36]]],
      'fill-translate-anchor': 'map',
    },
  }, before)
  map.addLayer({
    id: `${CROWNS}-fill`,
    type: 'fill',
    source: CROWNS,
    layout: { 'fill-sort-key': ['get', 'order'] },
    filter: NOT_REACH,
    paint: {
      'fill-color': ['case', DRAWN_GROUND, PLAN_COLORS.existingCrown, RENDER, ['get', 'planColor'], ['get', 'color']],
      'fill-opacity': ['case', DRAWN_GROUND, 0.4, RENDER, ['get', 'planOpacity'], PLANTED, ['*', 0.45, GROUND_FADE], 0.15],
    },
  }, before)
  // Support plants: the ground they feed is hatched in their strata colour,
  // as a planting plan marks what is there for a while: they build the
  // soil around the fruit trees, then give way.
  map.addLayer({
    id: `${CROWNS}-reach`,
    type: 'fill',
    source: CROWNS,
    layout: { 'fill-sort-key': ['get', 'order'] },
    filter: ['to-boolean', ['get', 'reach']],
    paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', PLANTED, ['*', 0.3, GROUND_FADE], 0.12] },
  }, before)
  map.addLayer({
    id: `${CROWNS}-support`,
    type: 'fill',
    source: CROWNS,
    layout: { 'fill-sort-key': ['get', 'order'] },
    filter: ['to-boolean', ['get', 'reach']],
    paint: { 'fill-pattern': SUPPORT_HATCH, 'fill-opacity': ['case', PLANTED, ['*', 0.9, GROUND_FADE], 0.5] },
  }, before)
  map.addLayer({
    id: `${CROWNS}-reach-line`,
    type: 'line',
    source: CROWNS,
    layout: { 'line-sort-key': ['get', 'order'] },
    filter: ['to-boolean', ['get', 'reach']],
    // design-lint-ok: MapLibre paint takes colour values, not theme classes
    paint: { 'line-color': '#ffffff', 'line-width': 1.5, 'line-opacity': ['case', PLANTED, ['*', 0.9, GROUND_FADE], 0.5], 'line-dasharray': ['literal', [2, 2]] },
  }, before)
  map.addLayer({
    id: `${CROWNS}-casing`,
    type: 'line',
    source: CROWNS,
    layout: { 'line-sort-key': ['get', 'order'] },
    filter: NOT_REACH,
    paint: {
      'line-color': '#ffffff',
      'line-width': ['case', ['get', 'selected'], 5.5, 4],
      'line-opacity': ['case', RENDER, 0, PLANTED, ['*', 0.7, GROUND_FADE], 0.45],
    },
  }, before)
  map.addLayer({
    id: `${CROWNS}-line`,
    type: 'line',
    source: CROWNS,
    layout: { 'line-sort-key': ['get', 'order'] },
    filter: NOT_REACH,
    paint: {
      'line-color': ['case', DRAWN_GROUND, PLAN_COLORS.existingEdge, RENDER, ['get', 'planEdge'], ['get', 'color']],
      // On the plan only the canopy keeps a soft rim; lower crowns are washes.
      'line-width': ['case', SELECTED, 3, DRAWN_GROUND, 1, RENDER, ['case', ['get', 'planRim'], 1.6, 0], 2],
      'line-blur': ['case', RENDER, 0.6, 0],
      'line-opacity': ['case', ['all', RENDER, SELECTED], 1, DRAWN_GROUND, 0.8, RENDER, ['case', ['get', 'planRim'], 0.85, 0], PLANTED, ['*', 0.95, GROUND_FADE], PLANNED_OPACITY],
      'line-dasharray': ['case', ['any', PLANTED, RENDER], ['literal', [1, 0]], ['literal', [2, 1.5]]] as never,
    },
  }, before)
  // « Rendu présentation »: a dark dot at each tree's foot, as on a planting
  // plan, so a wash of colour reads as a tree standing in its place.
  map.addLayer({
    id: TRUNKS,
    type: 'circle',
    source: TRUNKS,
    paint: {
      'circle-color': PLAN_COLORS.trunk,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 17, 1.2, 20, 2.5, 22, 4],
      'circle-opacity': ['case', RENDER, 0.85, 0],
    },
  }, before)
  // Under the other names (zones, pond, buildings), which MapLibre places first.
  map.addLayer({
    id: `${LABELS}-text`,
    type: 'symbol',
    source: LABELS,
    minzoom: 17,
    filter: ['>=', ['zoom'], ['get', 'minZoom']],
    ...plantLabel,
  }, map.getLayer('features-label') ? 'features-label' : undefined)
  // « Numéro »: the number inside a pastille in the strata colour, over the
  // plant's point, as on a hand-drawn planting plan (hidden otherwise), from
  // the zoom where plant names show. Two or three touching pastilles step
  // aside by one pastille, a short line in the strata colour back to the
  // plant; more become one pill, « 125–133 », that opens on a click or as
  // one zooms in (map/plants/numberLayout).
  const single = ['all', ['!', ['to-boolean', ['get', 'cluster']]], ['!', ['to-boolean', ['get', 'clustered']]]] as FilterSpecification
  map.addLayer({
    id: `${NUMBERS}-leader`,
    type: 'line',
    source: LEADERS_SOURCE,
    minzoom: NUMBERS_FROM_ZOOM,
    layout: { visibility: 'none', 'line-cap': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': ['interpolate', ['linear'], ['zoom'], 15, 1, 20, 1.6],
      'line-opacity': ['case', PLANTED, ['*', 0.9, GROUND_FADE], 0.75],
    },
  })
  map.addLayer({
    id: `${NUMBERS}-disc`,
    type: 'circle',
    source: NUMBERS,
    minzoom: NUMBERS_FROM_ZOOM,
    filter: single,
    layout: { visibility: 'none' },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 6, 17, 9, 20, 13],
      'circle-color': ['case', PLANTED, ['get', 'color'], '#ffffff'],
      'circle-stroke-color': ['case', PLANTED, '#ffffff', ['get', 'color']],
      'circle-stroke-width': ['case', ['get', 'selected'], 3, PLANTED, 1.5, 2.5],
      'circle-opacity': ['case', PLANTED, ['*', 1, GROUND_FADE], 0.9],
    },
  })
  map.addLayer({
    id: `${NUMBERS}-text`,
    type: 'symbol',
    source: NUMBERS,
    minzoom: NUMBERS_FROM_ZOOM,
    filter: single,
    layout: {
      visibility: 'none',
      'text-field': ['get', 'number'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 16, 8, 17, 10, 20, 13],
      'text-font': ['Noto Sans Regular'],
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': ['case', PLANTED, ['get', 'ink'], '#1b1712'] },
  })
  map.addLayer({
    id: CLUSTER_LAYER,
    type: 'symbol',
    source: NUMBERS,
    minzoom: NUMBERS_FROM_ZOOM,
    filter: ['to-boolean', ['get', 'cluster']],
    layout: {
      visibility: 'none',
      'text-field': ['get', 'number'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 16, 9, 17, 11, 20, 13],
      'text-font': ['Noto Sans Regular'],
      'icon-image': ['get', 'pill'],
      'icon-text-fit': 'both',
      'icon-text-fit-padding': [2, 6, 2, 6],
      'icon-allow-overlap': true,
      'text-allow-overlap': true,
      'icon-ignore-placement': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': ['get', 'ink'] },
  })
  // The tracing sheets (map/tracing): a planned plant waits for the planting sheet.
  for (const id of map.getLayersOrder()) {
    const source = map.getLayer(id)?.source
    if (source !== CROWNS && source !== LABELS && source !== NUMBERS && source !== LEADERS_SOURCE && source !== TRUNKS) continue
    const own = map.getFilter(id)
    map.setFilter(id, (own ? ['all', own, PLANT_SHEET_SHOWN] : PLANT_SHEET_SHOWN) as FilterSpecification)
  }
  raiseNumbers(map)
  spreadPlantNumbers(map, data.numbers)
  // Over the zones and surfaces, whichever was added first.
  stackFeatureLayers(map)
}

/**
 * The pastilles cover the plant's point, which the features layers may have
 * drawn later. Moves them only when one of those layers sits above them: a
 * move marks the style changed, and a move on every `styledata` would make
 * the next one, keeping the map busy for as long as it is open.
 */
function raiseNumbers(map: MapLibreMap) {
  const ids = [`${NUMBERS}-leader`, `${NUMBERS}-disc`, `${NUMBERS}-text`, CLUSTER_LAYER]
  if (!mustRaise(map.getLayersOrder(), ids)) return
  for (const id of ids) map.moveLayer(id)
}

/**
 * Gives each plant's point (in the features source) its strata colour,
 * read by the `features-point` layer. Plants without one keep the colour
 * of the plants layer.
 */
function colorPoints(map: MapLibreMap, colors: PointColors) {
  if (!map.getSource(FEATURES_SOURCE)) return
  for (const [id, { color, crowned }] of colors) map.setFeatureState({ source: FEATURES_SOURCE, id }, { strataColor: color, crowned })
}

// A style being swapped (basemap change) refuses sources until it loaded;
// its `styledata` event brings us back.
function safeInstall(map: MapLibreMap, data: ReturnType<typeof crownsOf>) {
  try {
    install(map, data)
    applyPlantsVisibility(map, drawingStore.get().hiddenLayers, plantLabelStyleStore.get(), drawingStore.get().labelsHidden, drawingStore.get().crownsHidden)
  } catch {
    /* style not ready yet */
  }
}

/**
 * The « plants » layer on the map: crowns at adult spread with labels,
 * the click-to-place loop from the palette, and
 * the planting refresh when plants or patches change.
 */
export default function PlantsOverlay() {
  const editor = useEditor()
  const mapId = editor.map.id
  const { data, placing } = usePlanting(mapId)
  const hidden = useDrawingState((s) => s.hiddenLayers)
  const hiddenStrata = useDrawingState((s) => s.hiddenStrata)
  const labelsHidden = useDrawingState((s) => s.labelsHidden)
  const crownsHidden = useDrawingState((s) => s.crownsHidden)
  const editorRef = useRef(editor)
  editorRef.current = editor
  const map = editor.instance

  const labelStyle = usePlantLabelStyle()
  const layers = useMemo(() => crownsOf(editor, data, labelStyle, hiddenStrata), [editor.features, editor.selectedId, editor.selection, data, editor.moment, editor.timeline, editor.mode, labelStyle, hiddenStrata]) // eslint-disable-line react-hooks/exhaustive-deps

  // Install the crowns, and again after a basemap style change.
  const latest = useRef(layers)
  latest.current = layers
  useEffect(() => {
    // Only when a new style dropped our sources: `styledata` also follows
    // every change made to the current style, our own included, and
    // reinstalling then would send all the crowns to the worker again.
    // Layers added since may still cover the plants: put the order back,
    // which moves nothing when it already is right.
    const apply = () => {
      if (!map.getSource(CROWNS)) return safeInstall(map, latest.current)
      raiseNumbers(map)
      stackFeatureLayers(map)
    }
    // The features source comes back after a style change: colour its points again.
    const onSource = (e: { sourceId?: string; sourceDataType?: string }) => {
      if (e.sourceId === FEATURES_SOURCE && e.sourceDataType === 'metadata') colorPoints(map, latest.current.points)
    }
    // The pastilles are laid out in screen pixels: again when the zoom or the view's angle changes.
    let view = ''
    const onMove = () => {
      const next = `${map.getZoom().toFixed(2)}:${map.getBearing().toFixed(1)}:${map.getPitch().toFixed(1)}`
      if (next === view) return
      view = next
      if (map.getSource(NUMBERS)) spreadPlantNumbers(map, latest.current.numbers)
    }
    // A cluster pill opens on a click: the map zooms onto the plants it holds.
    const onCluster = (e: MapLayerMouseEvent) => {
      const bounds = clusterBounds(e.features?.[0]?.properties)
      if (!bounds) return
      e.preventDefault()
      map.fitBounds(bounds, { padding: 80, maxZoom: Math.max(map.getZoom() + 2, 21), duration: 500 })
    }
    // The editor then selects nothing under the pill.
    const claims = (point: { x: number; y: number }) => !!map.getLayer(CLUSTER_LAYER) && map.queryRenderedFeatures([point.x, point.y], { layers: [CLUSTER_LAYER] }).length > 0
    clickClaimers.add(claims)
    const onEnter = () => { map.getCanvas().style.cursor = 'zoom-in' }
    const onLeave = () => { map.getCanvas().style.cursor = '' }
    safeInstall(map, latest.current)
    map.on('styledata', apply)
    map.on('sourcedata', onSource)
    map.on('moveend', onMove)
    map.on('click', CLUSTER_LAYER, onCluster)
    map.on('mouseenter', CLUSTER_LAYER, onEnter)
    map.on('mouseleave', CLUSTER_LAYER, onLeave)
    return () => {
      map.off('styledata', apply)
      map.off('sourcedata', onSource)
      map.off('moveend', onMove)
      map.off('click', CLUSTER_LAYER, onCluster)
      map.off('mouseenter', CLUSTER_LAYER, onEnter)
      map.off('mouseleave', CLUSTER_LAYER, onLeave)
      clickClaimers.delete(claims)
    }
  }, [map])
  useEffect(() => safeInstall(map, layers), [map, layers])
  // « Calques »: hiding the plants layer hides the crowns and their names too.
  useEffect(() => applyPlantsVisibility(map, hidden, labelStyle, labelsHidden, crownsHidden), [map, hidden, labelStyle, labelsHidden, crownsHidden])
  // The names, for the hover label when they are hidden from the map.
  useEffect(() => setPlantLabels(layers.labels.features.map((f) => [f.properties.featureId, f.properties.label])), [layers])

  // Planting quantities follow plants and patches: reload when they change.
  const signature = editor.features
    .filter((f) => isPlant(f) || isPatch(f))
    .map((f) => `${f.properties.id}:${f.properties.lockVersion}:${f.properties.status}`)
    .join('|')
  const previous = useRef<string | null>(null)
  useEffect(() => {
    if (previous.current !== null && previous.current !== signature) scheduleReload(mapId)
    previous.current = signature
  }, [signature, mapId])

  // Click-to-place loop: one plant per click until Escape or « Terminer ».
  // New plants are planned ones: « Existant » would hide them, « Projet » shows the plan (from arrival, today).
  useEffect(() => {
    if (!placing || !editorRef.current.canEdit) return
    if (editorRef.current.mode === 'existing') editorRef.current.setMode('project')
    // A distinct cursor while placing (application.css, .placing-plant).
    const container = editorRef.current.instance.getContainer()
    container.classList.add('placing-plant')
    let stopped = false
    void (async () => {
      while (!stopped) {
        const geometry = await editorRef.current.draw('point')
        if (!geometry || stopped) break
        try {
          await editorRef.current.createFeature({
            layer: 'plants', kind: 'plant', geometry,
            properties: { species_id: placing.speciesId, ...(placing.varietyId ? { variety_id: placing.varietyId } : {}) },
          })
        } catch (e) {
          editorRef.current.notify(e instanceof Error ? e.message : String(e), 'error')
          break
        }
      }
      if (!stopped) setPlacing(null)
    })()
    return () => {
      stopped = true
      container.classList.remove('placing-plant')
      editorRef.current.cancelDraw()
    }
  }, [placing])

  if (!placing) return null
  const adult = data?.growth?.[growthKey(placing.speciesId, placing.varietyId)]
    ?? (placing.species.heightMaxM != null ? { heightM: placing.species.heightMaxM, spreadM: placing.species.crownM, maturityYears: 15, indicative: true } : null)
  return (
    <ZoneCard id="plant-placing" zone="top" priority={PRIORITY.activeTool} passThrough className="flex flex-col items-center gap-2">
      <div className="pointer-events-auto flex max-w-md items-center gap-2 rounded-xl bg-leaf-700 px-3 py-2 text-sm text-white shadow-lg">
        <MapPin className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1">{t('palette.placing', { name: placing.name })}</span>
        <button
          type="button"
          onClick={() => { setPlacing(null); editor.cancelDraw() }}
          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white/15 px-2 py-1 text-xs hover:bg-white/25"
        >
          <X className="h-3.5 w-3.5" />{t('palette.stop_placing')}
        </button>
      </div>
      {adult && (
        <ScaleSection
          name={placing.name}
          plant={{ strata: placing.effectiveStrata, plantType: placing.species.plantType, growth: adult, training: 'free', graft: null, supportUntil: null }}
        />
      )}
    </ZoneCard>
  )
}
