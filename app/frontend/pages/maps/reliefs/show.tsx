import { Head, Link, router } from '@inertiajs/react'
import clsx from 'clsx'
import {
  ArrowLeft, Camera, FileText, Plus, PersonStanding, Sprout, CloudRain, Crosshair, Download, Eye, Loader2, Menu, Moon, MoonStar, Pause, Play, RotateCcw, Sun, SunMedium, X,
} from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { HelpButton } from '@/components/help/HelpButton'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Select } from '@/components/ui/Field'
import { Flash } from '@/components/ui/Flash'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { LAYER_COLORS } from '@/map/layers/features'
import { CANOPY_MAX, CANOPY_RAMP, FROST_RAMP, HYPSOMETRY, SUN_RAMP, WETNESS_RAMP } from '@/relief/colors'
import {
  ReliefController, type BaseLayer, type DesignSummary, type LoadingStep, type NivaInfo, type NivaKey, type ProbeInfo,
  type RainSettings, type RainStats, type SunDate, type SunInfo, type SunMode,
  type BuildingPick, type BuildingsInfo, type PlantInfo, type RoadsInfo, type TracedWork, type WalkMode,
} from '@/relief/controller'
import { credits } from '@/relief/credits'
import { NIGHT_LENGTH, nightClock } from '@/relief/coldAir'
import { Compass } from '@/relief/Compass'
import { NivaDashboard, NivaPad, NivaSection, type NivaSettings } from '@/relief/NivaControls'
import { GrowthBar, GrowthSection, PlantCard, WalkPad, plantSizes, useGrowthYear, useSeason } from '@/relief/GrowthControls'
import { RoofCard } from '@/relief/RoofCard'
import { PlantingCard, checksText, type LastPlanted, type PlantTool } from '@/relief/PlantingCard'
import { growthKey } from '@/map/time/growth'
import { scheduleReload, usePlanting } from '@/map/plants/store'
import { confirmAction } from '@/components/ui/confirm'
import { ApiError } from '@/lib/api'
import type { PaletteItem, PlantingState } from '@/types/plants'
import { WaterToolCard, WaterToolPicker, type CatchmentInfo, type TracedResult } from '@/relief/WaterToolCard'
import type { WaterSketch, WaterToolKind } from '@/relief/waterTool'
import { PresentationTimeControl } from '@/relief/PresentationTimeControl'
import { GROWTH_YEARS, calendarYear, plantForm, seasonOfMonth, yearsBetween, type GrowingPlantsData, type ScenePlant } from '@/relief/growth'
import type { WalkKey } from '@/relief/scene'
import { featuresOf, grownIn, hasProject, type SceneView } from '@/relief/scenario'
import { useFlyKeys } from '@/relief/useFlyKeys'
import { STRATA_COLORS } from '@/map/plants/strataColors'
import {
  formatClock, formatDepth, formatDuration, formatHours, formatMinutes, formatNumber, formatSurface, formatVolume,
} from '@/relief/format'
import type { OverlayFeature, OverlayOptions } from '@/relief/overlay'
import { aerialViewLabel } from '@/drone/format'
import { aerialStore } from '@/drone/store'
import type { DroneStatus } from '@/relief/droneGround'
import type { AerialView } from '@/types/drone'
import { ChoiceGroup, GradientLegend, SectionTitle, Slider, Toggle } from '@/relief/ui'
import { FIGURE_KINDS, type FigureKind } from '@/relief/figures'
import type { EntitlementsData, MapData, MapFeature } from '@/types'
import type { LandcoverClassData, ReliefOverview, SoilModel, TerrainGridData } from '@/types/relief'
import { cameraFlash } from '@/map/presentation/flash'
import { PresentationBar } from '@/map/presentation/PresentationBar'
import { markApplied, presentationStore, requestStep, saveSteps, usePresentation } from '@/map/presentation/store'
import type { ReliefView } from '@/map/presentation/types'
import { useWind } from '@/components/wind/useWind'
import { localeTag } from '@/lib/locale'
import { modeForStage, type DesignMode } from '@/map/time/mode'
import type { StudioHandle, StudioRequest } from '@/relief/elements/ElementStudio'
import { surfaceToOpen } from '@/relief/elements/surfaces'
import { keepViewForReload, readReloadView } from '@/lib/reloadView'

// The element library and the sheets weigh as much as the editor: fetched on the first use.
const ElementStudio = lazy(() => import('@/relief/elements/ElementStudio'))

type Props = {
  map: MapData
  terrain: TerrainGridData | null
  overview: ReliefOverview
  features: MapFeature[]
  growingPlants: GrowingPlantsData
  timezone: string
  location: [number, number] | null
  landcoverClasses: Record<string, LandcoverClassData>
  soilModel: SoilModel
  buildingsUrl: string | null
  roadsUrl: string | null
  mapEntitlements: EntitlementsData
  canEdit: boolean
  /** The map's drone views, newest first. */
  aerialViews: AerialView[]
}

/** The map's terrain in 3D: relief, rain and runoff, sun and shade. */
export default function ReliefShow(props: Props) {
  return (
    <>
      <Head title={`${t('relief.page.title')} · ${props.map.name}`} />
      <Flash />
      {props.terrain ? <ReliefViewer {...props} terrain={props.terrain} /> : <ReliefEmpty {...props} />}
    </>
  )
}

// ---- Before the terrain is there ---------------------------------------------

function ReliefEmpty({ map, overview, canEdit }: Props) {
  const terrain = overview.terrain
  const running = terrain?.status === 'pending' || terrain?.status === 'running'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // While the import runs, check every few seconds.
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => router.reload({ only: ['terrain', 'overview'] }), 4000)
    return () => clearInterval(timer)
  }, [running])

  async function startImport() {
    setBusy(true)
    setError(null)
    try {
      await api(`/maps/${map.id}/terrain`, { method: 'POST' })
      router.reload({ only: ['terrain', 'overview'] })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  let message: ReactNode
  let action: ReactNode = null
  if (!overview.available) {
    message = t('relief.page.empty.unavailable', { region: map.region.name })
  } else if (!overview.hasBoundary) {
    message = t('relief.page.empty.no_boundary')
  } else if (running) {
    message = (
      <>
        <span className="flex items-center justify-center gap-2 font-medium text-loam-800">
          <Loader2 className="h-4 w-4 animate-spin" />
          {terrain?.status === 'pending' ? t('relief.page.empty.pending') : t('relief.page.empty.running', { progress: terrain?.progress ?? 0 })}
        </span>
        <span className="mt-1 block">{t('relief.page.empty.running_hint')}</span>
      </>
    )
  } else {
    const failed = terrain?.status === 'failed'
    message = (
      <>
        {failed && <span className="block font-medium text-clay-700">{t('relief.page.empty.failed')} {terrain?.error}</span>}
        <span className="block">{t('relief.page.empty.not_imported', { provider: overview.providerLabel ?? '' })}</span>
        {!canEdit && <span className="mt-1 block">{t('relief.page.empty.viewer')}</span>}
      </>
    )
    if (canEdit && !('error' in (overview.grid ?? {}))) {
      action = (
        <Button onClick={startImport} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {failed ? t('relief.panel_ui.retry') : t('relief.panel_ui.import')}
        </Button>
      )
    } else if (overview.grid && 'error' in overview.grid) {
      message = <span className="block">{overview.grid.error}</span>
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-loam-100 px-4 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-dashed border-loam-300 bg-white/80 p-8 text-center shadow-sm">
        <h1 className="text-xl text-loam-900">{t('relief.page.empty.title')}</h1>
        <p className="mt-1 text-sm text-loam-500">{map.name}</p>
        <div className="mt-4 text-sm text-loam-600">{message}</div>
        {error && <p className="mt-3 text-sm text-clay-700">{error}</p>}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {action}
          <Link href={`/maps/${map.id}`} className="text-sm font-medium text-prune-700 hover:underline">
            {t('relief.page.back')}
          </Link>
        </div>
      </div>
    </div>
  )
}

// ---- The 3D viewer -------------------------------------------------------------

type Tab = 'view' | 'rain' | 'sun' | 'night'

/** What Relief::GrowingPlants draws: a change to one of these asks the server for the plants again. */
const GROWING_KINDS = new Set(['plant', 'patch', 'existing_tree', 'existing_hedge', 'hedge', 'windbreak', 'hedge_bank'])

/** The night slider moves by 10 minutes. */
const NIGHT_STEPS = NIGHT_LENGTH / 10

type ViewState = {
  base: BaseLayer
  droneViewId: number | null
  exaggeration: number
  contour: number
  axes: boolean
  hollows: boolean
  features: boolean
  particles: boolean
  surfaceOn: boolean
  buildingsOn: boolean
  roadsOn: boolean
  xray: boolean
}

const INTENSITIES = [
  { value: 10, key: 'light' }, { value: 30, key: 'heavy' }, { value: 60, key: 'storm' },
] as const
const DURATIONS = [15, 30, 60, 120]
const SPEEDS = [{ value: 1, key: 'slow' }, { value: 4, key: 'normal' }, { value: 16, key: 'fast' }] as const
const CONTOURS = [0, 1, 2.5, 5]

function isCompact() {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches
}

function ReliefViewer({ map, terrain, features, growingPlants, timezone, location, landcoverClasses, soilModel, buildingsUrl, roadsUrl, mapEntitlements, canEdit, aerialViews }: Props & { terrain: TerrainGridData }) {
  const container = useRef<HTMLDivElement>(null)
  const controller = useRef<ReliefController | null>(null)
  const [loading, setLoading] = useState<LoadingStep | 'failed' | 'webgl'>('download')
  const [ready, setReady] = useState(false)
  const [panelOpen, setPanelOpen] = useState(() => !isCompact())
  const [tab, setTab] = useState<Tab>('view')
  const [view, setView] = useState<ViewState | null>(null)
  const [rain, setRainState] = useState<RainSettings>({ intensity: 30, duration: 60, soilState: 'normal', speed: 4, dig: true })
  const [playing, setPlaying] = useState(false)
  const [stats, setStats] = useState<RainStats | null>(null)
  const [designs, setDesigns] = useState<DesignSummary[]>([])
  const [designCount, setDesignCount] = useState(0)
  const [sun, setSunState] = useState<{ mode: SunMode; date: SunDate; minutes: number }>({ mode: 'off', date: 'summer', minutes: 14 * 60 })
  const [sunInfo, setSunInfo] = useState<SunInfo>({ mode: 'off' })
  const [dayRunning, setDayRunning] = useState(false)
  const [coldNight, setColdNight] = useState(0.6)
  const [coldPeak, setColdPeak] = useState(0)
  const [nightRunning, setNightRunning] = useState(false)
  const [probe, setProbe] = useState<ProbeInfo | null>(null)
  const [zRange, setZRange] = useState<[number, number]>([terrain.zMin, terrain.zMax])
  const [niva, setNiva] = useState<NivaInfo>({ mode: 'off' })
  const [buildings, setBuildings] = useState<BuildingsInfo | null>(null)
  const [roads, setRoads] = useState<RoadsInfo | null>(null)
  const [droneStatus, setDroneStatus] = useState<DroneStatus>('loading')
  const [nivaSettings, setNivaSettings] = useState<NivaSettings>({ lights: { low: false, bar: false }, night: false, camera: 'chase' })
  const [walk, setWalk] = useState<WalkMode>('off')
  const [plantCount, setPlantCount] = useState(0)
  const [plantsView, setPlantsView] = useState(() => ({ on: true, strataColors: false, dots: readChoice(PLANT_DOTS_KEY), detail: readChoice(PLANT_DETAIL_KEY) }))
  const [plantInfo, setPlantInfo] = useState<PlantInfo | null>(null)
  // The building clicked (its roof card), and the map's features as edited here.
  const [roofPick, setRoofPick] = useState<BuildingPick | null>(null)
  const [elements, setElements] = useState<MapFeature[]>(features)
  const featureList = useRef<MapFeature[]>(features)
  const keepElements = useCallback((list: MapFeature[]) => {
    featureList.current = list
    setElements(list)
  }, [])
  // The land today or the project: the 3D shows one at a time, as the plan does.
  const projectOn = useMemo(() => hasProject(elements as unknown as OverlayFeature[]), [elements])
  const [sceneView, setSceneView] = useState<SceneView>(() => (
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('variante') === 'existant' ? 'existing' : 'project'
  ))
  const sceneViewRef = useRef(sceneView)
  sceneViewRef.current = sceneView
  /** The elements the 3D shows in the view chosen (all of them while nothing is in project). */
  const shownOf = useCallback((list: readonly MapFeature[]): OverlayFeature[] => {
    const all = list as unknown as OverlayFeature[]
    return hasProject(all) ? featuresOf(all, sceneViewRef.current) : [...all]
  }, [])
  // « Tracer l'eau »: the tool in hand, the sketch under the cursor, the work just traced.
  const [waterKind, setWaterKind] = useState<WaterToolKind | null>(null)
  const [waterSketch, setWaterSketch] = useState<WaterSketch | null>(null)
  const [waterSaving, setWaterSaving] = useState(false)
  const [waterResult, setWaterResult] = useState<TracedResult | null>(null)
  const hoverFrame = useRef(0)
  const plantToday = useMemo(
    () => Math.min(GROWTH_YEARS, Math.max(0, yearsBetween(growingPlants.origin, growingPlants.today))),
    [growingPlants.origin, growingPlants.today],
  )
  const growth = useGrowthYear(Math.round(plantToday), (year) => controller.current?.setPlantYear(year))
  const season = useSeason(growth, (month) => controller.current?.setPlantMonth(month))
  const pointer = useRef<[number, number] | null>(null)
  const touch = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches, [])

  // ---- Planting in 3D: a plant of the palette (or one of the map's) carried to its place.
  const [plantTool, setPlantTool] = useState<PlantTool | null>(null)
  // « Silhouettes pour l'échelle »: the figure chosen, and whether clicks set it down.
  const [figure, setFigure] = useState<FigureKind>('adult')
  const [figurePlacing, setFigurePlacing] = useState(false)
  const figureRef = useRef<{ kind: FigureKind; placing: boolean }>({ kind: 'adult', placing: false })
  figureRef.current = { kind: figure, placing: figurePlacing }
  const [lastPlanted, setLastPlanted] = useState<LastPlanted | null>(null)
  const [stationReady, setStationReady] = useState(false)
  const plantToolRef = useRef(plantTool)
  plantToolRef.current = plantTool
  const saving = useRef(false)
  const touchPreview = useRef<[number, number] | null>(null)

  // The plants after a write come back with the page's props: the 3D follows.
  useEffect(() => {
    controller.current?.setGrowingPlants(grownIn(growingPlants, shownOf(featureList.current)))
  }, [growingPlants, shownOf])
  useEffect(() => { keepElements(features) }, [features, keepElements])

  // ---- Any element of the library, drawn and set here (relief/elements).
  const [studioRequest, setStudioRequest] = useState<StudioRequest>(null)
  // Once opened it stays: « Annuler » remembers what was done in this view.
  const [studioOn, setStudioOn] = useState(false)
  const [studioBusy, setStudioBusy] = useState(false)
  const studio = useRef<StudioHandle | null>(null)
  const reshaping = useRef(false)
  // What one draws while nothing is « En projet » yet: as on the map, the step of the journey says.
  const [drawMode, setDrawMode] = useState<DesignMode>(() => modeForStage(map.stage))
  /** Surfaces around the point touched: their sheets are one click away on its card. */
  const [around, setAround] = useState<number[]>([])

  /** What the ground is like where a surface was clicked: one button away on its sheet. */
  const groundUnder = useRef<ProbeInfo | null>(null)

  const hasSheet = (id: number | null): id is number => id != null && featureList.current.some((f) => f.properties.id === id)

  function askStudio(request: StudioRequest) {
    setStudioRequest(request)
    if (!request) return
    setStudioOn(true)
    setProbe(null)
    setPlantInfo(null)
    setRoofPick(null)
    if (request.step === 'choose') putToolsDown()
    if (isCompact()) setPanelOpen(false)
  }

  /** Only one tool holds the pointer. */
  function putToolsDown() {
    if (plantToolRef.current) stopPlantTool()
    if (controller.current?.waterKind || waterResult) closeWater()
    setFigurePlacing(false)
    if (walk !== 'off') controller.current?.stopWalk()
    if (view && !view.features) updateView({ features: true })
  }

  /** The elements changed from their sheet: the 3D follows, plants and hedges with it. */
  function elementsChanged(list: MapFeature[], touched: MapFeature[]) {
    keepElements(list)
    controller.current?.setFeatures(shownOf(list))
    const c = controller.current
    if (c) setDesignCount(c.designs.length + c.strips.length + c.tanks.length)
    if (touched.some((f) => GROWING_KINDS.has(f.properties.kind))) reloadPlants()
  }

  function upsertElements(incoming: MapFeature[]) {
    const byId = new Map(featureList.current.map((f) => [f.properties.id, f]))
    incoming.forEach((f) => byId.set(f.properties.id, f))
    elementsChanged([...byId.values()].filter((f) => f.properties.status !== 'rejected'), incoming)
  }

  function removeElements(ids: number[]) {
    const gone = featureList.current.filter((f) => ids.includes(f.properties.id))
    elementsChanged(featureList.current.filter((f) => !ids.includes(f.properties.id)), gone)
  }

  function reloadPlants() {
    router.reload({ only: ['growingPlants', 'features'] })
    scheduleReload(map.id)
  }

  async function carry(plant: ScenePlant, needs: { exposures: string[]; soilMoisture: string[]; flowering?: number[] }) {
    const c = controller.current
    if (!c) return
    if (c.waterKind) closeWater()
    setPlantInfo(null)
    setRoofPick(null)
    setProbe(null)
    setStationReady(false)
    // A new plant is shown grown: fifteen years on, unless another year is chosen.
    if (Math.round(growth.target) === Math.round(plantToday)) growth.set(Math.min(GROWTH_YEARS, Math.round(plantToday) + 15))
    if (isCompact()) setPanelOpen(false)
    await c.startCarry(plant, needs)
    setStationReady(true)
  }

  function choosePlant(item: PaletteItem, data: PlantingState | null) {
    const species = item.species
    const size = data?.growth?.[growthKey(item.speciesId, item.varietyId)]
    const strata = item.effectiveStrata
    const form = plantForm(strata, species.plantType)
    const plant: ScenePlant = {
      x: 0, y: 0, form, strata,
      heightM: size?.heightM ?? species.heightMaxM ?? 3,
      spreadM: size?.spreadM ?? species.crownM ?? 2,
      maturityYears: size?.maturityYears ?? 10,
      training: 'free', start: Math.round(plantToday), plant: null, patch: null, seed: item.id * 7919,
      foliage: species.foliageType, flowering: [], fruiting: species.harvestMonths ?? [],
    }
    setPlantTool({ step: 'carry', mode: 'place', name: item.name, item, featureId: null, info: null })
    void carry(plant, { exposures: species.exposures ?? [], soilMoisture: species.soilMoisture ?? [] })
  }

  /** A plant of the map carried to another place; false when the 3D does not show it. */
  function movePlant(id: number): boolean {
    const found = controller.current?.plantOfFeature(id)
    if (!found) return false
    const data = growingPlants.plants.find((p) => p.id === id)
    const name = data?.ownName ?? data?.name ?? t(`plants.strata.${found.plant.strata}`)
    setStudioRequest(null)
    setPlantTool({ step: 'carry', mode: 'move', name, item: null, featureId: id, info: null })
    void carry(found.plant, found.needs)
    return true
  }

  function stopPlantTool() {
    controller.current?.stopCarry()
    setPlantTool(null)
    setLastPlanted(null)
  }

  // Escape puts the plant down without planting it.
  useEffect(() => {
    if (!plantTool) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') stopPlantTool() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [plantTool]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Hovering while carrying a plant: the ghost and its ring follow the pointer. */
  function hoverPlant(event: React.PointerEvent) {
    const tool = plantToolRef.current
    if (!tool || tool.step !== 'carry' || event.pointerType === 'touch') return
    const info = controller.current?.hoverCarry(event) ?? null
    if (info) setPlantTool({ ...tool, info })
  }

  /** A click while carrying: the plant goes there (a new one, or the moved one). */
  async function putDown(event: React.PointerEvent) {
    const tool = plantToolRef.current
    const c = controller.current
    if (!tool || tool.step !== 'carry' || !c || saving.current) return
    const info = c.hoverCarry(event)
    if (!info) return
    setPlantTool({ ...tool, info })
    // On a touch screen there is no hover: a first touch shows the spot, a second one there plants.
    if (event.pointerType === 'touch') {
      const seen = touchPreview.current
      touchPreview.current = [event.clientX, event.clientY]
      if (!seen || Math.hypot(event.clientX - seen[0], event.clientY - seen[1]) > 30) return
    }
    touchPreview.current = null
    const geometry = { type: 'Point', coordinates: [info.lng, info.lat] }
    saving.current = true
    try {
      if (tool.mode === 'place' && tool.item) {
        const item = tool.item
        const saved = await api<MapFeature>(`/maps/${map.id}/features`, {
          method: 'POST',
          body: { feature: { layer: 'plants', kind: 'plant', geometry, properties: { species_id: item.speciesId, ...(item.varietyId ? { variety_id: item.varietyId } : {}) } } },
        })
        setLastPlanted({ featureId: saved.properties.id, name: item.name, fit: info.fit })
        toast(t('relief.planting.placed', { name: item.name }), { tone: 'success' })
      } else if (tool.mode === 'move' && tool.featureId != null) {
        const feature = featureList.current.find((f) => f.properties.id === tool.featureId)
        const moved = await api<MapFeature>(`/maps/${map.id}/features/${tool.featureId}`, {
          method: 'PATCH',
          body: { feature: { geometry, ...(feature ? { lock_version: feature.properties.lockVersion } : {}) } },
        })
        setLastPlanted({ featureId: tool.featureId, name: tool.name, fit: info.fit })
        toast(t('relief.planting.moved', { name: tool.name }), { tone: 'success' })
        c.stopCarry()
        setPlantTool(null)
        // Its new place shows at once, under the ring of its sheet.
        upsertElements([moved])
        if (walk === 'off') askStudio({ step: 'sheet', id: tool.featureId })
        return
      }
      reloadPlants()
    } catch (error) {
      toast(t(error instanceof ApiError && error.status === 409 ? 'relief.planting.conflict' : 'relief.planting.failed'), { tone: 'error' })
    } finally {
      saving.current = false
    }
  }

  /** « À vérifier sur place »: a task of the project, tied to the plant, says what to look at and when. */
  async function addCheck(last: LastPlanted) {
    const notes = last.fit.notes.filter((n) => n.tone !== 'good').map((n) => t(`relief.planting.fit.${n.key}`).toLowerCase()).join(', ')
    try {
      await api(`/maps/${map.id}/tasks`, {
        method: 'POST',
        body: { task: {
          title: t('relief.planting.check.task_title', { name: last.name }),
          notes: t('relief.planting.check.task_notes', { notes, checks: checksText(last.fit.checks) }),
          feature_ids: [last.featureId],
        } },
      })
      toast(t('relief.planting.check.added'), { tone: 'success' })
      setLastPlanted(null)
    } catch {
      toast(t('relief.planting.failed'), { tone: 'error' })
    }
  }

  async function removePlant(info: PlantInfo) {
    if (info.featureId == null) return
    const name = info.ownName ?? info.name ?? t(`plants.strata.${info.strata}`)
    if (!(await confirmAction({ title: t('relief.planting.card.remove_title', { name }), body: t('relief.planting.card.remove_body'), tone: 'danger', confirmLabel: t('relief.planting.card.remove') }))) return
    const id = info.featureId
    try {
      await api(`/maps/${map.id}/features/${id}`, { method: 'DELETE' })
      setPlantInfo(null)
      reloadPlants()
      toast(t('relief.planting.card.removed', { name }), {
        action: { label: t('relief.planting.card.undo'), run: () => { void api(`/maps/${map.id}/features/${id}/restore`, { method: 'POST' }).then(reloadPlants) } },
      })
    } catch {
      toast(t('relief.planting.failed'), { tone: 'error' })
    }
  }

  async function reviewDraft(info: PlantInfo, accept: boolean) {
    if (info.featureId == null) return
    try {
      await api(`/maps/${map.id}/drafts/${info.featureId}/${accept ? 'accept' : 'reject'}`, { method: 'POST' })
      setPlantInfo(null)
      reloadPlants()
      toast(t(accept ? 'relief.planting.card.accepted' : 'relief.planting.card.rejected'), { tone: 'success' })
    } catch {
      toast(t('relief.planting.failed'), { tone: 'error' })
    }
  }

  useEffect(() => {
    if (!container.current) return
    // The 3D opens on the drone view the plan shows (« Couches »), a new one first.
    aerialStore.init(map.id, aerialViews)
    const instance = new ReliefController({
      container: container.current,
      terrain,
      features: shownOf(features),
      boundary: map.boundary,
      landcoverClasses,
      soil: soilModel,
      location,
      timezone,
      layerColors: LAYER_COLORS,
      buildingsUrl,
      roadsUrl,
      droneViews: aerialViews,
      droneViewId: aerialStore.get().viewId,
      onDrone: setDroneStatus,
      growingPlants: grownIn(growingPlants, shownOf(features)),
      strataColors: STRATA_COLORS,
      compact: isCompact(),
      onWalk: (mode) => {
        setWalk(mode)
        // At eye level the relief is shown unexaggerated (and back after).
        setView((current) => (current ? { ...current, exaggeration: instance.view.exaggeration } : current))
        if (mode !== 'off') setProbe(null)
      },
      onBuildings: setBuildings,
      onRoads: setRoads,
      onLoading: (step) => setLoading(step),
      onStats: setStats,
      onSun: setSunInfo,
      onDesigns: setDesigns,
      onNiva: (info) => {
        setNiva(info)
        // The headlights switch on by themselves at night.
        setNivaSettings((current) => ({ ...current, lights: { ...instance.nivaLights } }))
      },
    })
    controller.current = instance
    // script/element_pictures.mjs photographs the elements through it.
    if (import.meta.env.MODE === 'development') Object.assign(window, { __relief: instance })
    instance.plantsView.dots = plantsView.dots
    instance.plantsView.detail = plantsView.detail
    instance.load().then(() => {
      if (instance.disposed) return
      setView({ ...instance.view })
      setZRange(instance.zRange)
      setDesignCount(instance.designs.length + instance.strips.length + instance.tanks.length)
      setPlantCount(instance.plants.length)
      setReady(true)
    }).catch((error: unknown) => {
      if (instance.disposed) return
      console.error(error)
      setLoading(/webgl/i.test(String(error)) ? 'webgl' : 'failed')
    })
    return () => {
      instance.dispose()
      if (controller.current === instance) controller.current = null
    }
    // The page mounts once per terrain version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terrain.version])

  const compassHeading = useCallback(() => controller.current?.heading() ?? null, [])
  // The region's wind rose under the compass needle, turning with the view.
  const wind = useWind(map.id)
  const windPetals = wind?.available && wind.rose ? wind.rose.year.sectors.map((s) => ({ deg: s.deg, pct: s.pct })) : null
  const updateView = useCallback((patch: Partial<ViewState>) => {
    setView((current) => (current ? { ...current, ...patch } : current))
    const c = controller.current
    if (!c) return
    if (patch.droneViewId != null) void c.setDroneView(patch.droneViewId)
    else if (patch.base) void c.setBase(patch.base)
    if (patch.exaggeration !== undefined) c.setExaggeration(patch.exaggeration)
    if (patch.contour !== undefined) c.setContour(patch.contour)
    const overlay: Partial<OverlayOptions> = {}
    if (patch.axes !== undefined) overlay.axes = patch.axes
    if (patch.hollows !== undefined) overlay.hollows = patch.hollows
    if (patch.features !== undefined) overlay.features = patch.features
    if (Object.keys(overlay).length) c.setOverlay(overlay)
    if (patch.particles !== undefined) c.setParticles(patch.particles)
    if (patch.surfaceOn !== undefined) c.setSurface(patch.surfaceOn)
    if (patch.buildingsOn !== undefined) c.setBuildings(patch.buildingsOn)
    if (patch.roadsOn !== undefined) c.setRoads(patch.roadsOn)
    if (patch.xray !== undefined) c.setXray(patch.xray)
  }, [])

  /** The ground chosen by hand: a drone view or the photo is the plan's choice too (« Couches »). */
  const chooseGround = useCallback((base: BaseLayer, droneViewId?: number) => {
    if (base === 'drone' && droneViewId != null) {
      aerialStore.select(droneViewId)
      if (aerialStore.get().opacity < 0.3) aerialStore.setOpacity(1)
      updateView({ base, droneViewId })
      return
    }
    if (base === 'ortho') aerialStore.select(null)
    updateView({ base })
  }, [updateView])

  const updateRain = useCallback((patch: Partial<RainSettings>) => {
    setRainState((current) => ({ ...current, ...patch }))
    const c = controller.current
    if (!c) return
    if (patch.dig !== undefined) {
      setPlaying(false)
      void c.setDig(patch.dig).then(() => setStats(c.stats()))
      return
    }
    c.setRain(patch)
  }, [])

  function togglePlay() {
    const c = controller.current
    if (!c) return
    if (playing) c.pause()
    else c.play()
    setPlaying(c.playing)
  }

  function resetRain() {
    controller.current?.resetRain()
    setPlaying(false)
    setStats(controller.current?.stats() ?? null)
  }

  // ---- Sun: the hour slider coalesces to the latest value.
  const sunQueue = useRef<{ busy: boolean; pending: number | null }>({ busy: false, pending: null })
  const applyMinutes = useCallback(async (minutes: number) => {
    const queue = sunQueue.current
    queue.pending = minutes
    if (queue.busy) return
    queue.busy = true
    while (queue.pending != null) {
      const next = queue.pending
      queue.pending = null
      await controller.current?.setSun({ minutes: next })
    }
    queue.busy = false
  }, [])

  const sunWindow = useMemo(
    () => (ready && controller.current ? controller.current.sunWindow(sun.date) : { min: 300, max: 1320 }),
    [ready, sun.date],
  )

  function updateSun(patch: Partial<{ mode: SunMode; date: SunDate; minutes: number }>) {
    const next = { ...sun, ...patch }
    if (patch.date && controller.current) {
      const window = controller.current.sunWindow(patch.date)
      next.minutes = Math.min(window.max, Math.max(window.min, next.minutes))
      // The trees dress for the sun's day, so their shade and their leaves agree.
      season.setSeason(seasonOfMonth(controller.current.sunLeafMonth(patch.date)))
    }
    if (patch.mode && patch.mode !== 'instant') setDayRunning(false)
    setSunState(next)
    if (patch.minutes !== undefined && !patch.mode && !patch.date) void applyMinutes(next.minutes)
    else void controller.current?.setSun(next)
  }

  // ---- Cold air: shown while the night tab is open, under a clear moonlit sky.
  useEffect(() => {
    const c = controller.current
    if (!ready || !c) return
    c.setColdAir(tab === 'night', nivaSettings.night)
    if (tab === 'night') setColdPeak(c.coldPeak())
    else setNightRunning(false)
    // The Niva's night setting is only read when leaving the tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, ready])

  const updateColdNight = useCallback((night: number) => {
    setColdNight(night)
    controller.current?.setColdNight(night)
    setColdPeak(controller.current?.coldPeak() ?? 0)
  }, [])

  // "Let the night go by": 21:00 to dawn in about twenty seconds.
  useEffect(() => {
    if (!nightRunning) return
    const timer = setInterval(() => {
      setColdNight((current) => {
        const next = Math.round(current * NIGHT_STEPS + 1) / NIGHT_STEPS
        if (next > 1) {
          setNightRunning(false)
          return current
        }
        controller.current?.setColdNight(next)
        setColdPeak(controller.current?.coldPeak() ?? 0)
        return next
      })
    }, 330)
    return () => clearInterval(timer)
  }, [nightRunning])

  function toggleNight() {
    if (nightRunning) return setNightRunning(false)
    if (coldNight >= 1) updateColdNight(0)
    setNightRunning(true)
  }

  // "Let the day go by": the hour advances by 10 min steps.
  useEffect(() => {
    if (!dayRunning) return
    const timer = setInterval(() => {
      setSunState((current) => {
        const minutes = current.minutes + 10
        if (minutes > sunWindow.max) {
          setDayRunning(false)
          return current
        }
        void applyMinutes(minutes)
        return { ...current, minutes }
      })
    }, 140)
    return () => clearInterval(timer)
  }, [dayRunning, sunWindow.max, applyMinutes])

  function toggleDay() {
    if (dayRunning) return setDayRunning(false)
    if (sun.minutes >= sunWindow.max - 10) updateSun({ minutes: sunWindow.min })
    setDayRunning(true)
  }

  // ---- The Niva: arrows (or W A S D) drive, space brakes; H headlights,
  // L light bar, N night, C camera, Escape cancels placing.
  const nivaActive = niva.mode !== 'off'
  useEffect(() => {
    if (!nivaActive) return
    const keys: Record<string, NivaKey> = {
      ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'brake',
    }
    const onKey = (event: KeyboardEvent) => {
      const c = controller.current
      if (!c) return
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return
      const down = event.type === 'keydown'
      if (down && event.code === 'Escape' && c.nivaPlacing) return c.cancelPlacing()
      if (!c.niva) return
      const key = keys[event.code]
      if (key) {
        event.preventDefault()
        c.setNivaKey(key, down)
        return
      }
      if (!down || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.code === 'KeyH') updateNiva({ lights: { ...c.nivaLights, low: !c.nivaLights.low } })
      else if (event.code === 'KeyL') updateNiva({ lights: { ...c.nivaLights, bar: !c.nivaLights.bar } })
      else if (event.code === 'KeyN') updateNiva({ night: !c.scene?.night })
      else if (event.code === 'KeyC') updateNiva({ camera: c.scene?.cameraMode === 'chase' ? 'orbit' : 'chase' })
    }
    // A window losing focus must not leave the throttle pressed.
    const onBlur = () => controller.current?.resetNivaInput()
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      window.removeEventListener('blur', onBlur)
    }
    // updateNiva only reads the controller and the setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nivaActive])

  function updateNiva(patch: Partial<NivaSettings>) {
    const c = controller.current
    if (!c) return
    if (patch.night !== undefined) c.setNight(patch.night)
    if (patch.lights) {
      c.setNivaLight('low', patch.lights.low)
      c.setNivaLight('bar', patch.lights.bar)
    }
    if (patch.camera) c.setCameraMode(patch.camera)
    setNivaSettings((current) => ({ ...current, ...patch, lights: { ...c.nivaLights } }))
  }

  // ---- On foot: arrows (or W A S D, Z Q S D on a French keyboard) walk and
  // turn, Shift runs, Escape comes back to the overview.
  const walking = walk === 'walking'
  useEffect(() => {
    if (walk === 'off') return
    const keys: Record<string, WalkKey> = {
      ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ShiftLeft: 'run', ShiftRight: 'run',
    }
    const onKey = (event: KeyboardEvent) => {
      const c = controller.current
      if (!c) return
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return
      const down = event.type === 'keydown'
      if (down && event.code === 'Escape') {
        c.stopWalk()
        return
      }
      const key = keys[event.code]
      if (!key) return
      event.preventDefault()
      c.setWalkKey(key, down)
    }
    const onBlur = () => controller.current?.resetWalkKeys()
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      window.removeEventListener('blur', onBlur)
    }
  }, [walk])

  function toggleWalk() {
    controller.current?.toggleWalk()
    // On a phone the sheet would hide the terrain to touch.
    if (isCompact()) setPanelOpen(false)
  }

  function updatePlantsView(patch: Partial<typeof plantsView>) {
    setPlantsView((current) => ({ ...current, ...patch }))
    const c = controller.current
    if (patch.on !== undefined) {
      c?.setPlantsOn(patch.on)
      if (!patch.on) setPlantInfo(null)
    }
    if (patch.strataColors !== undefined) c?.setPlantStrataColors(patch.strataColors)
    if (patch.dots !== undefined) {
      c?.setPlantDots(patch.dots)
      writeChoice(PLANT_DOTS_KEY, patch.dots)
    }
    if (patch.detail !== undefined) {
      c?.setPlantDetail(patch.detail)
      writeChoice(PLANT_DETAIL_KEY, patch.detail)
    }
  }

  // ---- Probe: a click (not a drag) on the terrain; while placing the Niva, sets it down.
  async function onPointerUp(event: React.PointerEvent) {
    const start = pointer.current
    pointer.current = null
    if (reshaping.current) {
      reshaping.current = false
      studio.current?.up()
      return
    }
    if (!start || Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 5) return
    if (studio.current?.drawing()) {
      studio.current.click(event)
      return
    }
    // Tracing a work: the click is the tool's, before plants and buildings.
    if (controller.current?.waterKind && !waterSaving) {
      const answer = controller.current.waterClick(event)
      if (answer) setWaterSketch({ ...answer.sketch })
      if (answer?.work) void saveWork(answer.work)
      return
    }
    if (plantToolRef.current?.step === 'carry') {
      await putDown(event)
      return
    }
    if (figureRef.current.placing) {
      await placeFigure(event)
      return
    }
    if (controller.current?.nivaPlacing) {
      controller.current.placeNiva(event)
      setProbe(null)
      return
    }
    if (controller.current?.walkMode === 'placing') {
      controller.current.placeWalker(event)
      setProbe(null)
      setPlantInfo(null)
      return
    }
    // A plant first: it stands in front of the ground.
    const plant = controller.current?.plantAt(event) ?? null
    // Its whole sheet, to set it from here; walking or presenting, a small card is enough.
    if (plant && !walking && !presenting && hasSheet(plant.sheetId)) {
      const sizes = plantSizes(plant)
      askStudio({ step: 'sheet', id: plant.sheetId, now: `${sizes.now} ${sizes.adult}` })
      return
    }
    setPlantInfo(plant)
    if (plant) {
      setStudioRequest(null)
      setProbe(null)
      setRoofPick(null)
      return
    }
    // Then a building: its sheet when it is on the map, else the card that takes it over.
    const building = walking ? null : controller.current?.buildingAt(event) ?? null
    const drawnId = building?.featureId ?? building?.drawnId ?? null
    if (!presenting && hasSheet(drawnId)) {
      askStudio({ step: 'sheet', id: drawnId })
      return
    }
    setRoofPick(building)
    if (building) {
      setStudioRequest(null)
      setProbe(null)
      return
    }
    if (walking) return
    // Then an element drawn there. A surface opens too, and its sheet leads to
    // the ground's card; one that lies under everything waits on that card.
    const under = presenting ? null : controller.current?.elementsAt(event)
    if (under?.near.length) {
      askStudio({ step: 'sheet', id: under.near[0] })
      return
    }
    const surface = surfaceToOpen(under?.around ?? [], featureList.current)
    setAround(under?.around ?? [])
    groundUnder.current = null
    if (surface != null) askStudio({ step: 'sheet', id: surface, ground: true })
    else setStudioRequest(null)
    const info = await controller.current?.probe(event) ?? null
    if (surface != null) groundUnder.current = info
    else setProbe(info)
  }

  // ---- « Tracer l'eau »: a swale on the contour, a pond, a mound, dug live.
  function startWater(kind: WaterToolKind) {
    const c = controller.current
    if (!c) return
    setStudioRequest(null)
    if (plantToolRef.current) stopPlantTool()
    c.setWaterTool(kind)
    c.setHighlight(null)
    setWaterKind(kind)
    setWaterSketch(null)
    setWaterResult(null)
    setProbe(null)
    setPlantInfo(null)
    setRoofPick(null)
    if (walk !== 'off') c.stopWalk()
    // On a phone the sheet would hide the slope to touch.
    if (isCompact()) setPanelOpen(false)
  }

  function closeWater() {
    controller.current?.setWaterTool(null)
    controller.current?.setHighlight(null)
    setWaterKind(null)
    setWaterSketch(null)
    setWaterResult(null)
  }

  function onPointerDown(event: React.PointerEvent) {
    pointer.current = [event.clientX, event.clientY]
    if (studio.current?.drawing()) reshaping.current = studio.current.down(event)
  }

  function onPointerMove(event: React.PointerEvent) {
    const c = controller.current
    if (studio.current?.drawing()) {
      // A point held goes with the pointer; else the next one shows where a mouse is.
      if (reshaping.current || (!event.buttons && event.pointerType !== 'touch')) studio.current.move(event)
      return
    }
    if (!c?.waterKind) { hoverPlant(event); return }
    if (waterSaving || event.buttons) return
    const { clientX, clientY } = event
    cancelAnimationFrame(hoverFrame.current)
    hoverFrame.current = requestAnimationFrame(() => {
      const sketch = c.waterHover({ clientX, clientY })
      setWaterSketch(sketch ? { ...sketch } : null)
    })
  }

  const WORKS: Record<WaterToolKind, { layer: string; properties: Record<string, unknown> }> = {
    swale: { layer: 'water', properties: { width_m: 1, depth_m: 0.4, topsoil_to: 'berm', subsoil_to: 'berm' } },
    pond: { layer: 'water', properties: { depth_m: 1, purpose: 'wildlife' } },
    mound: { layer: 'structures', properties: { height_m: 0.8 } },
  }

  async function saveWork(work: TracedWork) {
    const c = controller.current
    if (!c) return
    setWaterSaving(true)
    const { layer, properties } = WORKS[work.kind]
    try {
      const saved = await api<MapFeature & { rainCheck?: { taskId: number; title: string } | null }>(`/maps/${map.id}/features`, {
        method: 'POST',
        body: {
          feature: {
            layer, kind: work.kind, geometry: work.geometry,
            properties: { ...properties, ...(work.level != null ? { contour_level_m: Math.round(work.level * 100) / 100 } : {}), traced_in: '3d' },
          },
        },
      })
      const { rainCheck = null, ...feature } = saved
      c.setWaterTool(null)
      setWaterKind(null)
      setWaterSketch(null)
      setWaterResult({ feature, kind: work.kind, catchment: work.kind === 'mound' ? null : 'loading', rainCheck })
      upsertElements([feature])
      setDesignCount((count) => count + 1)
      if (work.kind !== 'mound') {
        try {
          const catchment = await api<CatchmentInfo>(`/maps/${map.id}/relief/catchment?feature_id=${feature.properties.id}`)
          controller.current?.setHighlight(catchment.geometry)
          setWaterResult((current) => (current?.feature.properties.id === feature.properties.id ? { ...current, catchment } : current))
        } catch {
          setWaterResult((current) => (current?.feature.properties.id === feature.properties.id ? { ...current, catchment: 'failed' } : current))
        }
      }
    } catch {
      toast(t('relief.water_tool.failed'), { tone: 'error' })
      c.resetWaterTool()
      setWaterSketch(null)
    } finally {
      setWaterSaving(false)
    }
  }

  /** The work traced taken back: to the trash, as « Supprimer » on the map. */
  async function undoWork() {
    const result = waterResult
    if (!result) return
    const id = result.feature.properties.id
    try {
      await api(`/maps/${map.id}/features/${id}`, { method: 'DELETE' })
      keepElements(featureList.current.filter((f) => f.properties.id !== id))
      controller.current?.setFeatures(shownOf(featureList.current))
      setDesignCount((count) => Math.max(0, count - 1))
      startWater(result.kind)
    } catch {
      toast(t('relief.water_tool.undo_failed'), { tone: 'error' })
    }
  }

  /** Rain on the work just traced: the rain tab, and the shower starts (or pauses). */
  function rainOnWork() {
    setTab('rain')
    if (!rain.dig) updateRain({ dig: true })
    togglePlay()
  }

  useEffect(() => {
    if (!waterKind) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (controller.current?.waterPlacing) {
        controller.current.resetWaterTool()
        setWaterSketch(null)
      } else {
        closeWater()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [waterKind])

  /** A click while setting silhouettes down: one stands there, or the one clicked goes. */
  async function placeFigure(event: React.PointerEvent) {
    const c = controller.current
    if (!c || saving.current) return
    const hit = c.figureAt(event)
    const point = hit == null ? c.groundPoint(event) : null
    if (hit == null && !point) return
    saving.current = true
    try {
      if (hit != null) {
        await api(`/maps/${map.id}/features/${hit}`, { method: 'DELETE' })
        keepElements(featureList.current.filter((f) => f.properties.id !== hit))
      } else if (point) {
        const saved = await api<MapFeature>(`/maps/${map.id}/features`, {
          method: 'POST',
          body: { feature: { layer: 'notes', kind: 'scale_figure', geometry: { type: 'Point', coordinates: [point.lng, point.lat] }, properties: { figure: figureRef.current.kind } } },
        })
        keepElements([...featureList.current, saved])
      }
      c.setFeatures(shownOf(featureList.current))
    } catch {
      toast(t('relief.page.view.figures_failed'), { tone: 'error' })
    } finally {
      saving.current = false
    }
  }

  function toggleFigures() {
    if (figurePlacing) return setFigurePlacing(false)
    stopPlantTool()
    closeWater()
    // The silhouettes stand with the map's elements.
    if (view && !view.features) updateView({ features: true })
    setFigurePlacing(true)
  }

  useEffect(() => {
    if (!figurePlacing) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setFigurePlacing(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [figurePlacing])

  /** A neighbour was taken over: it is on the map now, with a sheet of its own. */
  function onTakenOver(feature: MapFeature) {
    upsertElements([feature])
    askStudio({ step: 'sheet', id: feature.properties.id })
  }

  // ---- « Présenter »: a step with a 3D view is shown here; the others,
  // and the end of a presentation, go back to the map.
  const presenting = usePresentation((s) => s.presenting && s.mapId === map.id)
  // Arrows slide over the terrain in the overview, Shift + arrows turn and come closer.
  useFlyKeys(controller, ready && !presenting && !nivaActive && walk === 'off')
  const presentationToken = usePresentation((s) => s.token)
  const presentationRestore = usePresentation((s) => s.restore)
  const presentationStep = usePresentation((s) => (s.mapId === map.id ? s.presentation?.steps.find((step) => step.id === s.currentId) ?? null : null))

  const shownDrone = view?.base === 'drone' ? aerialViews.find((v) => v.id === view.droneViewId) : null
  const droneCredit = shownDrone ? shownDrone.attribution || t('drone.attribution_default') : null

  // The land today or the project: its elements and plants take the place of the others.
  function chooseSceneView(next: SceneView) {
    setSceneView(next)
    sceneViewRef.current = next
    const c = controller.current
    if (!c || !ready) return
    const shown = shownOf(featureList.current)
    c.setFeatures(shown)
    c.setGrowingPlants(grownIn(growingPlants, shown))
    setPlantCount(c.plants.length)
    setPlantInfo(null)
    // A reload keeps what is being looked at.
    const query = new URLSearchParams(window.location.search)
    if (next === 'existing') query.set('variante', 'existant')
    else query.delete('variante')
    const search = query.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${search ? `?${search}` : ''}`)
  }

  function applyRelief(relief: ReliefView) {
    const c = controller.current
    if (!c) return
    if (projectOn && (relief.existing ? 'existing' : 'project') !== sceneViewRef.current) chooseSceneView(relief.existing ? 'existing' : 'project')
    const patch: Partial<ViewState> = {}
    if (relief.base === 'drone') {
      // A view removed since the step was captured: the newest, else the aerial photo.
      const drone = aerialViews.find((v) => v.id === relief.droneViewId) ?? aerialViews[0]
      Object.assign(patch, drone ? { base: 'drone', droneViewId: drone.id } : { base: terrain.files.texture ? 'ortho' : 'altitude' })
    } else if (relief.base) patch.base = relief.base as BaseLayer
    if (relief.exaggeration) patch.exaggeration = relief.exaggeration
    patch.xray = relief.xray === true
    if (Object.keys(patch).length) updateView(patch)
    setTab(relief.tab ?? 'view')
    setNightRunning(false)
    setDayRunning(false)
    setPresentSettings(false)
    if (relief.night != null) updateColdNight(relief.night)
    if (relief.sun) updateSun(relief.sun)
    else if (sun.mode !== 'off') updateSun({ mode: 'off' })
    if (relief.year != null && plantCount > 0) growth.set(relief.year)
    if (relief.position && relief.target) c.setCameraView(relief.position, relief.target)
    else c.resetView()
  }

  useEffect(() => {
    const state = presentationStore.get()
    if (!ready || state.mapId !== map.id) return
    if (state.restore) {
      router.visit(`/maps/${map.id}`)
      return
    }
    if (state.token === state.appliedToken) return
    const step = state.presentation?.steps.find((s) => s.id === state.currentId)
    if (!step) return markApplied()
    if (!step.view.relief) {
      router.visit(`/maps/${map.id}`)
      return
    }
    applyRelief(step.view.relief)
    markApplied()
    // The request is what counts; the setters read the latest state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presentationToken, presentationRestore, ready, map.id])

  /** The 3D as it is shown now: a presentation step keeps it, and so does a reload. */
  function reliefView(view: ViewState, camera: ReturnType<ReliefController['cameraView']>): ReliefView {
    const relief: ReliefView = { ...(camera ?? {}), base: view.base, exaggeration: view.exaggeration, tab }
    if (view.base === 'drone' && view.droneViewId != null) relief.droneViewId = view.droneViewId
    if (sun.mode !== 'off') relief.sun = { ...sun, minutes: Math.round(sun.minutes) }
    if (tab === 'night') relief.night = Math.round(coldNight * NIGHT_STEPS) / NIGHT_STEPS
    if (plantCount > 0) relief.year = Math.round(growth.target)
    if (projectOn && sceneView === 'existing') relief.existing = true
    if (view.xray) relief.xray = true
    return relief
  }

  // A reload (a new version, F5) comes back to the 3D as it was left.
  const keptRelief = useRef<ReliefView | null>(null)
  const looking = useRef<() => ReliefView | null>(() => null)
  looking.current = () => {
    const c = controller.current
    // Reloaded again before the scene was ready: still the view it was coming back to.
    if (!c || !view || !ready) return keptRelief.current
    return reliefView(view, c.overviewCamera())
  }
  useEffect(() => {
    keptRelief.current = readReloadView<ReliefView>(`relief:${map.id}`)
    return keepViewForReload(`relief:${map.id}`, () => looking.current())
  }, [map.id])
  useEffect(() => {
    if (!ready || !keptRelief.current) return
    const relief = keptRelief.current
    keptRelief.current = null
    if (!presenting) applyRelief(relief)
    // Once, when the scene is there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  function captureRelief() {
    const { presentation } = presentationStore.get()
    const step = presentationStep
    const c = controller.current
    if (!presentation || !step || !c || !view) return
    const relief = reliefView(view, c.cameraView())
    saveSteps(
      presentation.steps.map((s) => (s.id === step.id ? { ...s, view: { ...s.view, relief }, captured: true } : s)),
      () => setCaptureNote(t('presentations.save_failed')),
    )
    cameraFlash()
    setCaptureNote(t('presentations.captured', { title: step.title }))
  }
  const [captureNote, setCaptureNote] = useState<string | null>(null)
  // While presenting, the settings stay hidden until the presenter asks.
  const [presentSettings, setPresentSettings] = useState(false)
  useEffect(() => {
    if (!presenting) setPresentSettings(false)
  }, [presenting])
  useEffect(() => {
    if (!captureNote) return
    const timer = setTimeout(() => setCaptureNote(null), 3000)
    return () => clearTimeout(timer)
  }, [captureNote])

  const loadingLabel = loading === 'failed' ? t('relief.page.loading.failed')
    : loading === 'webgl' ? t('relief.page.loading.webgl')
      : loading ? t(`relief.page.loading.${loading}`) : null
  const sourcesLabel = Object.values(terrain.sources).join(' · ')

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#dfe9ee]">
      <div
        ref={container}
        className={clsx('absolute inset-0', (niva.mode === 'placing' || walk === 'placing' || waterKind || plantTool?.step === 'carry') && 'cursor-crosshair', walking && 'cursor-grab active:cursor-grabbing')}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          pointer.current = null
          if (reshaping.current) studio.current?.up()
          reshaping.current = false
        }}
        onPointerMove={onPointerMove}
      />

      {loadingLabel && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 justify-center px-6">
          <p className={clsx(
            'flex items-center gap-2 rounded-full bg-white/85 px-4 py-2 text-sm shadow-sm backdrop-blur',
            loading === 'failed' || loading === 'webgl' ? 'text-clay-700' : 'text-loam-700',
          )}>
            {loading !== 'failed' && loading !== 'webgl' && <Loader2 className="h-4 w-4 animate-spin" />}
            {loadingLabel}
          </p>
        </div>
      )}

      {/* Settings: a floating card on desktop, a bottom sheet on phones. */}
      {presenting && <PresentationBar />}
      {presenting && ready && (
        <PresentationTimeControl
          tab={tab}
          night={{
            time: formatClock(nightClock(coldNight)),
            value: Math.round(coldNight * NIGHT_STEPS),
            min: 0,
            max: NIGHT_STEPS,
            step: 1,
            running: nightRunning,
            onChange: (step) => { setNightRunning(false); updateColdNight(step / NIGHT_STEPS) },
            onToggle: toggleNight,
          }}
          day={sun.mode === 'instant' ? {
            time: formatClock(sun.minutes),
            value: sun.minutes,
            min: sunWindow.min,
            max: sunWindow.max,
            step: 10,
            running: dayRunning,
            onChange: (minutes) => { setDayRunning(false); updateSun({ minutes }) },
            onToggle: toggleDay,
          } : undefined}
          rain={{ playing, onPlay: togglePlay, onReset: resetRain }}
          status={tab === 'night' ? nightStatus(coldNight, coldPeak) : null}
          settingsOpen={presentSettings}
          onSettings={() => {
            setPresentSettings((open) => !open)
            setPanelOpen(true)
          }}
          className={clsx(
            'absolute inset-x-3 sm:left-1/2 sm:right-auto sm:w-[32rem] sm:-translate-x-1/2',
            plantCount > 0 && plantsView.on && niva.mode !== 'driving'
              ? 'bottom-[calc(8.5rem+env(safe-area-inset-bottom))] sm:bottom-24'
              : 'bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:bottom-3',
            // On a phone the settings open as a bottom sheet: the bar goes up.
            presentSettings && 'max-sm:bottom-auto max-sm:top-20',
          )}
        />
      )}
      {!presenting && presentationStep && ready && (
        <div className="absolute inset-x-0 top-3 z-30 flex flex-col items-center gap-2 px-3 sm:left-[21rem] sm:right-28">
          <div className="flex max-w-full items-center gap-1 rounded-full bg-white py-1 pl-4 pr-1 shadow-[0_6px_16px_rgb(26_26_26/0.14)] ring-1 ring-loam-200">
            <span className="min-w-0 truncate text-sm text-loam-800">{presentationStep.title}</span>
            {canEdit && (
              <Button variant="ghost" size="sm" onClick={captureRelief}>
                <Camera className="h-4 w-4" aria-hidden />
                {t('presentations.capture_relief')}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => router.visit(`/maps/${map.id}?panel=present`)}>
              {t('presentations.back_to_map')}
            </Button>
            <IconButton size="sm" label={t('presentations.done')} onClick={() => requestStep(null)}>
              <X />
            </IconButton>
          </div>
          {captureNote && <p className="rounded-full bg-leaf-700 px-3 py-1 text-sm text-white shadow">{captureNote}</p>}
        </div>
      )}
      <aside
        className={clsx(
          'absolute z-20 flex flex-col border-loam-200 bg-white/95 shadow-lg backdrop-blur',
          presenting && !presentSettings && 'hidden',
          'inset-x-0 bottom-0 max-h-[60dvh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]',
          'sm:inset-x-auto sm:bottom-auto sm:left-3 sm:top-3 sm:max-h-[calc(100%-1.5rem)] sm:w-80 sm:rounded-xl sm:border sm:pb-0',
        )}
      >
        <header className="flex items-center gap-2 px-3 py-2.5">
          <Link
            href={`/maps/${map.id}`}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-loam-500 hover:bg-loam-100 hover:text-prune-700"
            aria-label={t('relief.page.back')}
            title={t('relief.page.back')}
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-sans text-sm font-semibold text-loam-900">{t('relief.page.title')}</h1>
            <p className="truncate text-xs text-loam-500">{map.name}</p>
          </div>
          <HelpButton iconOnly slug="la-vue-3d-du-terrain" className="px-2" />
          <button
            type="button"
            onClick={() => setPanelOpen((open) => !open)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-loam-500 hover:bg-loam-100"
            aria-expanded={panelOpen}
            aria-label={panelOpen ? t('relief.page.collapse') : t('relief.page.expand')}
          >
            {panelOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </header>

        {panelOpen && (
          <>
            <nav className="flex gap-1 border-t border-loam-100 px-3 pt-2" role="tablist">
              {([['view', Eye], ['rain', CloudRain], ['sun', SunMedium], ['night', Moon]] as const).map(([key, Icon]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={clsx(
                    'flex flex-1 items-center justify-center gap-1.5 rounded-t-lg border-b-2 px-2 py-1.5 text-sm',
                    tab === key ? 'border-prune-600 font-semibold text-prune-700' : 'border-transparent text-loam-500 hover:text-loam-800',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {t(`relief.page.tabs.${key}`)}
                  {key === 'rain' && playing && <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />}
                </button>
              ))}
            </nav>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto border-t border-loam-100 px-3 pb-3 pt-3">
              {!ready || !view ? (
                <p className="text-xs text-loam-400">{loadingLabel}</p>
              ) : tab === 'view' ? (
                <ViewTab
                  view={view}
                  update={updateView}
                  onGround={chooseGround}
                  aerialViews={aerialViews}
                  droneStatus={droneStatus}
                  terrain={terrain}
                  zRange={zRange}
                  landcoverClasses={landcoverClasses}
                  buildings={buildings}
                  roads={roads}
                  onCars={(on) => controller.current?.setCars(on, on)}
                  onReset={() => controller.current?.resetView()}
                  onTop={() => controller.current?.topView()}
                  scenario={projectOn ? (
                    <div>
                      <SectionTitle>{t('relief.page.view.scenario')}</SectionTitle>
                      <ChoiceGroup
                        value={sceneView}
                        onChange={chooseSceneView}
                        choices={[
                          { value: 'existing' as SceneView, label: t('relief.page.view.scenario_existing') },
                          { value: 'project' as SceneView, label: t('relief.page.view.scenario_project') },
                        ]}
                      />
                      <p className="mt-1 text-sm text-loam-500">{t('relief.page.view.scenario_hint')}</p>
                    </div>
                  ) : null}
                  growth={(
                    <GrowthSection
                      count={plantCount}
                      patches={growingPlants.patches.length > 0}
                      plantsOn={plantsView.on}
                      strataColors={plantsView.strataColors}
                      walk={walk}
                      touch={touch}
                      onPlants={(on) => updatePlantsView({ on })}
                      onStrataColors={(on) => updatePlantsView({ strataColors: on })}
                      dots={plantsView.dots}
                      onDots={(on) => updatePlantsView({ dots: on })}
                      detail={plantsView.detail}
                      onDetail={(on) => updatePlantsView({ detail: on })}
                      onWalk={toggleWalk}
                      onMoveWalker={() => controller.current?.moveWalker()}
                      planting={canEdit && !presenting ? (
                        <div className="space-y-2">
                          <SectionTitle>{t('relief.planting.section_title')}</SectionTitle>
                          <p className="text-sm text-loam-600">{t('relief.planting.section_intro')}</p>
                          <Button
                            variant={plantTool ? 'primary' : 'secondary'} size="sm" className="w-full" aria-pressed={!!plantTool}
                            onClick={() => (plantTool ? stopPlantTool() : (closeWater(), setFigurePlacing(false), setPlantTool({ step: 'choose' })))}
                          >
                            <Sprout className="h-4 w-4" />{t('relief.planting.start')}
                          </Button>
                        </div>
                      ) : null}
                    />
                  )}
                  figures={canEdit && !presenting ? (
                    <div className="space-y-2">
                      <SectionTitle>{t('relief.page.view.figures')}</SectionTitle>
                      <p className="text-sm text-loam-600">{t('relief.page.view.figures_intro')}</p>
                      <ChoiceGroup
                        value={figure}
                        columns={4}
                        label={t('relief.page.view.figures')}
                        onChange={setFigure}
                        choices={FIGURE_KINDS.map((kind) => ({ value: kind, label: t(`relief.page.view.figure_kinds.${kind}`) }))}
                      />
                      <Button
                        variant={figurePlacing ? 'primary' : 'secondary'} size="sm" className="w-full" aria-pressed={figurePlacing}
                        onClick={toggleFigures}
                      >
                        <PersonStanding className="h-4 w-4" />{t(figurePlacing ? 'relief.page.view.figures_stop' : 'relief.page.view.figures_start')}
                      </Button>
                      {figurePlacing && <p className="text-sm text-loam-600">{t('relief.page.view.figures_placing')}</p>}
                    </div>
                  ) : null}
                  niva={(
                    <NivaSection
                      info={niva}
                      settings={nivaSettings}
                      onToggle={() => controller.current?.toggleNiva()}
                      onMove={() => controller.current?.moveNiva()}
                      onLight={(which, on) => updateNiva({ lights: { ...nivaSettings.lights, [which]: on } })}
                      onNight={(night) => updateNiva({ night })}
                      onCamera={(camera) => updateNiva({ camera })}
                    />
                  )}
                />
              ) : tab === 'rain' ? (
                <RainTab
                  rain={rain}
                  update={updateRain}
                  playing={playing}
                  stats={stats}
                  designs={designs}
                  designCount={designCount}
                  soilModel={soilModel}
                  landcover={terrain.landcover}
                  simCell={controller.current ? controller.current.cell * controller.current.simFactor : terrain.cellSizeM}
                  onPlay={togglePlay}
                  onReset={resetRain}
                  tools={canEdit && (
                    <div>
                      <SectionTitle>{t('relief.water_tool.section')}</SectionTitle>
                      <p className="mb-2 text-sm text-loam-500">{t('relief.water_tool.section_hint')}</p>
                      <WaterToolPicker value={waterKind} onChange={startWater} />
                    </div>
                  )}
                />
              ) : tab === 'night' ? (
                <NightTab
                  night={coldNight}
                  peak={coldPeak}
                  running={nightRunning}
                  surface={!!terrain.surface}
                  onNight={(night) => { setNightRunning(false); updateColdNight(night) }}
                  onToggle={toggleNight}
                />
              ) : (
                <SunTab
                  sun={sun}
                  info={sunInfo}
                  window={sunWindow}
                  update={updateSun}
                  dayRunning={dayRunning}
                  onToggleDay={toggleDay}
                  surface={!!terrain.surface}
                  plants={plantCount > 0 && plantsView.on}
                  marginM={terrain.marginM}
                  timezone={timezone}
                />
              )}
              <footer className="border-t border-loam-100 pt-3 text-[0.7rem] leading-snug text-loam-400">
                {sourcesLabel && <p>{t('relief.page.sources', { sources: sourcesLabel })}</p>}
                <p>{t('relief.page.grid', { cell: formatNumber(terrain.cellSizeM, terrain.cellSizeM % 1 ? 1 : 0), margin: Math.round(terrain.marginM) })}</p>
                {terrain.fetchedAt && (
                  <p>{t('relief.page.fetched', { date: new Date(terrain.fetchedAt).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' }) })}</p>
                )}
              </footer>
            </div>
          </>
        )}
      </aside>

      {studioOn && (
        <Suspense fallback={null}>
          <ElementStudio
            ref={studio}
            controller={controller}
            map={map}
            entitlements={mapEntitlements}
            canEdit={canEdit}
            touch={touch}
            features={elements}
            upsert={upsertElements}
            remove={removeElements}
            replace={(list) => elementsChanged(list, list)}
            mode={projectOn ? (sceneView === 'existing' ? 'existing' : 'project') : drawMode}
            setMode={(next) => { setDrawMode(next); chooseSceneView(next) }}
            request={studioRequest}
            onRequest={askStudio}
            onDrawing={putToolsDown}
            onBusy={setStudioBusy}
            onMovePlant={movePlant}
            onGround={() => { setStudioRequest(null); setProbe(groundUnder.current) }}
            onPlants={() => { setStudioRequest(null); setPlantTool({ step: 'choose' }) }}
          />
        </Suspense>
      )}
      {ready && canEdit && !presenting && !studioRequest && !studioBusy && !plantTool && !waterKind && !waterResult && !plantInfo && !roofPick && walk === 'off' && !nivaActive && (
        <Button
          variant="primary"
          className="absolute right-3 top-28 z-10 shadow-lg sm:top-[6.5rem]"
          onPointerEnter={() => void import('@/relief/elements/ElementStudio')}
          onClick={() => askStudio({ step: 'choose' })}
        >
          <Plus className="h-4 w-4" aria-hidden />{t('relief.elements.add')}
        </Button>
      )}

      {(waterKind || waterResult) && (
        <WaterToolCard
          mapId={map.id}
          kind={waterKind}
          sketch={waterSketch}
          saving={waterSaving}
          result={waterResult}
          designs={designs}
          playing={playing}
          onKind={startWater}
          onClose={closeWater}
          onUndo={() => void undoWork()}
          onRain={rainOnWork}
          onRestart={() => { controller.current?.resetWaterTool(); setWaterSketch(null) }}
        />
      )}
      {plantInfo && (
        <PlantCard info={plantInfo} onClose={() => setPlantInfo(null)}>
          {plantInfo.draft && (
            <div className="space-y-1 rounded-xl bg-prune-50 p-2">
              <p className="font-semibold text-prune-700">{t('relief.planting.card.draft')}</p>
              {plantInfo.rationale && <p className="text-loam-700">{plantInfo.rationale}</p>}
            </div>
          )}
          {canEdit && plantInfo.featureId != null && !presenting ? (
            <div className="flex flex-wrap gap-2 pt-1">
              {plantInfo.draft ? (
                <>
                  <Button size="sm" variant="leaf" onClick={() => void reviewDraft(plantInfo, true)}>{t('relief.planting.card.accept')}</Button>
                  <Button size="sm" variant="secondary" onClick={() => void reviewDraft(plantInfo, false)}>{t('relief.planting.card.reject')}</Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="secondary" onClick={() => plantInfo.featureId != null && movePlant(plantInfo.featureId)}>{t('relief.planting.card.move')}</Button>
                  <Button size="sm" variant="danger-ghost" onClick={() => void removePlant(plantInfo)}>{t('relief.planting.card.remove')}</Button>
                </>
              )}
            </div>
          ) : plantInfo.hedge ? (
            <p className="text-loam-500">{t('relief.planting.card.hedge')}</p>
          ) : canEdit && plantInfo.patchName ? (
            <p className="text-loam-500">{t('relief.planting.card.patch')}</p>
          ) : null}
          {plantInfo.featureId != null && !presenting && (
            <Button size="sm" variant="ghost" onClick={() => plantInfo.featureId != null && askStudio({ step: 'sheet', id: plantInfo.featureId })}>
              <FileText className="h-4 w-4" aria-hidden />{t('relief.elements.whole_sheet')}
            </Button>
          )}
        </PlantCard>
      )}
      {plantTool && (
        <PlantingTool
          mapId={map.id}
          tool={plantTool}
          touch={touch}
          yearLabel={String(calendarYear(growingPlants.origin, growth.target))}
          stationReady={stationReady}
          last={lastPlanted}
          onChoose={choosePlant}
          onStop={stopPlantTool}
          onAddCheck={(last) => void addCheck(last)}
        />
      )}
      {roofPick && (
        <RoofCard
          mapId={map.id}
          pick={roofPick}
          feature={roofPick.featureId != null ? featureList.current.find((f) => f.properties.id === roofPick.featureId) ?? null : null}
          canEdit={canEdit && !presenting}
          onFeature={onTakenOver}
          onClose={() => setRoofPick(null)}
        />
      )}
      {probe && (
        <ProbeCard
          probe={probe}
          sunTime={sun.mode === 'instant' ? formatClock(sun.minutes) : null}
          coldTime={formatClock(nightClock(coldNight))}
          surfaces={around.slice(0, 3).flatMap((id) => {
            const feature = elements.find((f) => f.properties.id === id)
            return feature ? [{ id, name: feature.properties.name || t(`editor.kinds.${feature.properties.kind}`) }] : []
          })}
          onSheet={(id) => askStudio({ step: 'sheet', id })}
          onClose={() => setProbe(null)}
        />
      )}

      {(terrain.attribution || buildings?.attribution || roads?.attribution || droneCredit) && (
        <p className="pointer-events-none absolute right-2 top-2 z-10 rounded bg-white/70 px-1.5 py-0.5 text-[0.65rem] text-loam-600 sm:top-auto sm:bottom-1">
          {credits(terrain.attribution, view?.buildingsOn !== false ? buildings?.attribution : null, roads?.attribution, droneCredit)}
        </p>
      )}
      {ready && (
        <Compass
          heading={compassHeading}
          wind={windPetals}
          onFaceNorth={() => controller.current?.faceNorth()}
          className="absolute right-3 top-10 z-10 h-16 w-16 rounded-full focus-visible:outline-2 focus-visible:outline-prune-600 sm:top-3 sm:h-20 sm:w-20"
        />
      )}
      {niva.mode === 'driving' && <NivaDashboard info={niva} />}
      {niva.mode === 'driving' && touch && (
        <NivaPad raised={panelOpen} onKey={(key, down) => controller.current?.setNivaKey(key, down)} />
      )}
      {ready && plantCount > 0 && plantsView.on && niva.mode !== 'driving' && (
        <GrowthBar
          year={growth.target}
          shown={growth.shown}
          playing={growth.playing}
          today={plantToday}
          origin={growingPlants.origin}
          onYear={growth.set}
          onToggle={growth.toggle}
          season={season.season}
          onSeason={season.setSeason}
          className={clsx(
            'absolute sm:bottom-3 sm:left-1/2 sm:right-auto sm:top-auto sm:w-[34rem] sm:-translate-x-1/2',
            // On a phone, above the settings sheet when it is open.
            panelOpen ? 'left-3 right-[5.25rem] top-3' : 'inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))]',
          )}
        />
      )}
      {walking && touch && (
        <WalkPad raised={panelOpen} onKey={(key, down) => controller.current?.setWalkKey(key, down)} />
      )}
      {walk === 'placing' && (
        <p className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-prune-600 px-3 py-1 text-sm font-medium text-white shadow sm:top-3">
          {t(touch ? 'relief.page.walk.placing_touch' : 'relief.page.walk.placing')}
        </p>
      )}
      {walking && !touch && (
        <p className="pointer-events-none absolute left-1/2 top-3 z-10 hidden -translate-x-1/2 rounded-full bg-white/85 px-3 py-1 text-sm text-loam-600 shadow-sm md:block">
          {t('relief.page.walk.keys')}
        </p>
      )}
      {niva.mode === 'placing' && (
        <p className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-prune-600 px-3 py-1 text-xs font-medium text-white shadow sm:top-auto sm:bottom-3">
          {t('relief.page.niva.placing')}
        </p>
      )}
      {ready && !presenting && !probe && !plantInfo && !nivaActive && walk === 'off' && (
        <p className={clsx(
          'pointer-events-none absolute left-1/2 z-10 hidden -translate-x-1/2 rounded-full bg-white/80 px-3 py-1 text-[0.7rem] text-loam-500 md:block',
          plantCount > 0 && plantsView.on ? 'bottom-24' : 'bottom-3',
        )}>
          {touch ? t('relief.page.hint_touch') : t('relief.page.hint')}
        </p>
      )}
    </div>
  )
}

// ---- View tab -------------------------------------------------------------------

function ViewTab({ view, update, onGround, aerialViews, droneStatus, terrain, zRange, landcoverClasses, buildings, roads, onCars, onReset, onTop, scenario, growth, figures, niva }: {
  view: ViewState
  update: (patch: Partial<ViewState>) => void
  onGround: (base: BaseLayer, droneViewId?: number) => void
  aerialViews: AerialView[]
  droneStatus: DroneStatus
  terrain: TerrainGridData
  zRange: [number, number]
  landcoverClasses: Record<string, LandcoverClassData>
  buildings: BuildingsInfo | null
  roads: RoadsInfo | null
  onCars: (on: boolean) => void
  onReset: () => void
  onTop: () => void
  scenario: ReactNode
  growth: ReactNode
  figures: ReactNode
  niva: ReactNode
}) {
  const drone = aerialViews.find((v) => v.id === view.droneViewId) ?? aerialViews[0]
  const onPhoto = view.base === 'ortho' || view.base === 'drone'
  const bases: BaseLayer[] = [
    ...(aerialViews.length ? ['drone' as const] : []),
    ...(terrain.files.texture ? ['ortho' as const] : []),
    'altitude',
    ...(terrain.surface ? ['canopy' as const] : []),
    'aspect', 'wetness', 'frost',
    ...(terrain.landcover ? ['landcover' as const] : []),
    'blocks',
  ]
  return (
    <>
      {scenario}
      <div>
        <SectionTitle>{t('relief.page.view.base')}</SectionTitle>
        <ChoiceGroup
          value={view.base}
          columns={bases.length > 4 ? 3 : bases.length}
          onChange={(base) => onGround(base, base === 'drone' ? drone.id : undefined)}
          choices={bases.map((base) => ({ value: base, label: t(`relief.page.view.bases.${base}`), title: t(`relief.page.view.base_titles.${base}`) }))}
        />
        {view.base === 'drone' && drone && (
          <div className="mt-2 space-y-1.5">
            {aerialViews.length > 1 ? (
              <Select aria-label={t('relief.page.view.drone.which')} value={String(drone.id)} onChange={(event) => onGround('drone', Number(event.target.value))}>
                {aerialViews.map((v) => <option key={v.id} value={v.id}>{aerialViewLabel(v)}</option>)}
              </Select>
            ) : (
              <p className="text-sm text-loam-700">{aerialViewLabel(drone)}</p>
            )}
            <p role="status" className={clsx('text-sm', droneStatus === 'failed' || droneStatus === 'outside' ? 'text-clay-700' : 'text-loam-600')}>
              {t(`relief.page.view.drone.${droneStatus}`)}
            </p>
          </div>
        )}
        <BaseLegend base={view.base} zRange={zRange} landcoverClasses={landcoverClasses} />
      </div>

      <Slider
        id="relief-exaggeration"
        label={t('relief.page.view.exaggeration')}
        display={`×${formatNumber(view.exaggeration, view.exaggeration % 1 ? 1 : 0)}`}
        min={1}
        max={5}
        step={0.5}
        value={view.exaggeration}
        onChange={(exaggeration) => update({ exaggeration })}
      />

      <div>
        <SectionTitle>{t('relief.page.view.contours')}</SectionTitle>
        <ChoiceGroup
          value={view.contour}
          onChange={(contour) => update({ contour })}
          choices={CONTOURS.map((value) => ({
            value, label: value ? `${formatNumber(value, value % 1 ? 1 : 0)} m` : t('relief.page.view.contour_none'),
          }))}
        />
        <p className="mt-1 text-xs text-loam-400">{t('relief.page.view.contours_hint')}</p>
      </div>

      <div className="space-y-2">
        <Toggle checked={view.axes} onChange={(axes) => update({ axes })} label={t('relief.page.view.axes')} hint={t('relief.page.view.axes_hint')} />
        <Toggle checked={view.hollows} onChange={(hollows) => update({ hollows })} label={t('relief.page.view.hollows')} hint={t('relief.page.view.hollows_hint')} />
        <Toggle checked={view.features} onChange={(on) => update({ features: on })} label={t('relief.page.view.features')} hint={t('relief.page.view.features_hint')} />
        <Toggle checked={view.particles} onChange={(particles) => update({ particles })} label={t('relief.page.view.particles')} hint={t('relief.page.view.particles_hint')} />
        <Toggle checked={view.xray} onChange={(xray) => update({ xray })} label={t('relief.page.view.xray')} hint={t('relief.page.view.xray_hint')} />
        {buildings && (
          <Toggle
            checked={view.buildingsOn}
            onChange={(buildingsOn) => update({ buildingsOn })}
            label={t('relief.page.view.buildings')}
            hint={[
              buildings.modelled ? t('relief.page.view.buildings_modelled', { count: buildings.modelled }) : null,
              buildings.count ? (buildings.measured
                ? t('relief.page.view.buildings_measured', { count: buildings.count, measured: buildings.measured })
                : t('relief.page.view.buildings_hint', { count: buildings.count })) : null,
              buildings.drawn ? t('relief.page.view.buildings_drawn', { count: buildings.drawn }) : null,
              buildings.planned ? t('relief.page.view.buildings_planned', { count: buildings.planned }) : null,
              t('relief.page.view.buildings_click'),
            ].filter(Boolean).join(' ')}
          />
        )}
        {roads && (
          <Toggle
            checked={view.roadsOn}
            onChange={(roadsOn) => update({ roadsOn })}
            label={t('relief.page.view.roads')}
            hint={t(onPhoto ? 'relief.page.view.roads_hint' : 'relief.page.view.roads_photo_only')}
          />
        )}
        {roads?.traffic && view.roadsOn && onPhoto && (
          <Toggle checked={roads.cars} onChange={onCars} label={t('relief.page.view.cars')} hint={t('relief.page.view.cars_hint')} />
        )}
        {terrain.surface && (
          <Toggle
            checked={view.surfaceOn}
            onChange={(surfaceOn) => update({ surfaceOn })}
            label={t(buildings ? 'relief.page.view.trees' : 'relief.page.view.surface')}
            hint={t(buildings ? 'relief.page.view.trees_hint' : 'relief.page.view.surface_hint')}
          />
        )}
      </div>

      <div className="flex gap-2">
        <Button variant="secondary" size="sm" className="flex-1 whitespace-nowrap text-xs" onClick={onReset}>
          <RotateCcw className="h-3.5 w-3.5" />
          {t('relief.page.view.reset')}
        </Button>
        <Button variant="secondary" size="sm" className="flex-1 whitespace-nowrap text-xs" onClick={onTop}>
          <Crosshair className="h-3.5 w-3.5" />
          {t('relief.page.view.top')}
        </Button>
      </div>

      {growth}
      {figures}
      {niva}
    </>
  )
}

function BaseLegend({ base, zRange, landcoverClasses }: {
  base: BaseLayer
  zRange: [number, number]
  landcoverClasses: Record<string, LandcoverClassData>
}) {
  const legend = (key: string) => t(`relief.page.view.legends.${key}`)
  switch (base) {
    case 'altitude':
      return <GradientLegend stops={HYPSOMETRY} left={`${formatNumber(zRange[0])} m`} right={`${formatNumber(zRange[1])} m`}>{legend('altitude')}</GradientLegend>
    case 'canopy':
      return <GradientLegend stops={CANOPY_RAMP} left="0 m" right={`${CANOPY_MAX} m`}>{legend('canopy')}</GradientLegend>
    case 'wetness':
      return <GradientLegend stops={WETNESS_RAMP} left={t('relief.page.wetness.dry')} right={t('relief.page.wetness.wet')}>{legend('wetness')}</GradientLegend>
    case 'frost':
      return <GradientLegend stops={FROST_RAMP} left={t('relief.page.frost.low')} right={t('relief.page.frost.high')}>{legend('frost')}</GradientLegend>
    case 'aspect':
      return <p className="mt-2 text-xs text-loam-500">{legend('aspect')}</p>
    case 'blocks':
      return <p className="mt-2 text-xs text-loam-500">{legend('blocks')}</p>
    case 'landcover':
      return (
        <div className="mt-2">
          <ul className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs text-loam-600">
            {Object.entries(landcoverClasses).map(([code, item]) => (
              <li key={code} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: item.color }} />
                <span className="truncate">{item.label}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-loam-400">{legend('landcover')}</p>
        </div>
      )
    default:
      return null
  }
}

// ---- Rain tab -------------------------------------------------------------------

function RainTab({ rain, update, playing, stats, designs, designCount, soilModel, landcover, simCell, onPlay, onReset, tools }: {
  rain: RainSettings
  update: (patch: Partial<RainSettings>) => void
  playing: boolean
  stats: RainStats | null
  designs: DesignSummary[]
  designCount: number
  soilModel: SoilModel
  landcover: boolean
  simCell: number
  onPlay: () => void
  onReset: () => void
  /** « Tracer l'eau » (editors): a swale, a pond or a mound traced on the slope. */
  tools?: ReactNode
}) {
  const started = !!stats && stats.time > 0
  const signed = (volume: number) => (Math.abs(volume) < 0.05 ? formatVolume(0) : `${volume < 0 ? '−' : '+'}${formatVolume(Math.abs(volume))}`)
  return (
    <>
      {tools}
      <div>
        <SectionTitle>{t('relief.page.rain.intensity')}</SectionTitle>
        <ChoiceGroup
          value={rain.intensity}
          onChange={(intensity) => update({ intensity })}
          choices={INTENSITIES.map(({ value, key }) => ({ value, label: t(`relief.page.rain.intensities.${key}`), sub: `${value} mm/h` }))}
        />
      </div>
      <div>
        <SectionTitle>{t('relief.page.rain.duration')}</SectionTitle>
        <ChoiceGroup value={rain.duration} onChange={(duration) => update({ duration })} choices={DURATIONS.map((value) => ({ value, label: formatMinutes(value) }))} />
      </div>
      <div>
        <SectionTitle>{t('relief.page.rain.soil_state')}</SectionTitle>
        <ChoiceGroup
          value={rain.soilState}
          onChange={(soilState) => update({ soilState })}
          choices={(['dry', 'normal', 'wet'] as const).map((value) => ({ value, label: t(`relief.page.rain.soil_states.${value}`) }))}
        />
        <p className="mt-1 text-xs text-loam-500">
          {landcover
            ? t('relief.page.rain.soil_landcover')
            : t('relief.page.rain.soil_uniform', {
              rate: formatNumber(soilModel.uniformRate * soilModel.rateFactor, 1),
              storage: formatNumber(soilModel.storage * soilModel.storageFactor),
            })}
        </p>
        {(soilModel.measurements?.length ?? 0) > 0 && (
          <p className="mt-1 text-sm text-[#3d7ea6]">{t('relief.page.rain.soil_measured', { count: soilModel.measurements!.length })}</p>
        )}
        <details className="mt-1 text-xs text-loam-500">
          <summary className="cursor-pointer">
            {t('relief.page.rain.soil_model', { soil: t(`relief.soils.${soilModel.soil}`) })}
            <span className="ml-1.5 rounded bg-humus-100 px-1 py-px text-[0.65rem] font-medium uppercase tracking-wide text-humus-700">
              {t('relief.page.rain.indicative')}
            </span>
          </summary>
          <p className="mt-1 font-medium text-loam-600">{t('relief.page.rain.limits_title')}</p>
          <p className="mt-0.5 text-loam-500">{t('relief.page.rain.limits')}</p>
        </details>
      </div>

      <div>
        {designCount > 0 ? (
          <>
            <Toggle checked={rain.dig} onChange={(dig) => update({ dig })} label={t('relief.page.rain.dig')} hint={t('relief.page.rain.dig_hint')} />
            {rain.dig && designs.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs">
                {designs.map((design) => (
                  <li key={String(design.id)} className="rounded-md bg-loam-50 px-2 py-1">
                    <span className="block truncate font-medium text-loam-700">{design.name || t(`relief.page.rain.kinds.${design.kind}`)}</span>
                    <span className="block tabular-nums text-loam-500">
                      {t('relief.page.rain.design_line', { capacity: formatVolume(design.capacity), water: formatVolume(design.water) })}
                    </span>
                    {design.kind === 'water_tank' && (
                      <span className="block text-loam-500">
                        {design.roofArea
                          ? t('relief.page.rain.tank_roofs', { area: formatNumber(Math.round(design.roofArea)) })
                          : t('relief.page.rain.tank_no_roof')}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="text-xs text-loam-400">{t('relief.page.rain.no_designs')}</p>
        )}
      </div>

      <div>
        <SectionTitle>{t('relief.page.rain.speed')}</SectionTitle>
        <ChoiceGroup value={rain.speed} onChange={(speed) => update({ speed })} choices={SPEEDS.map(({ value, key }) => ({ value, label: t(`relief.page.rain.speeds.${key}`) }))} />
      </div>

      <div className="flex gap-2">
        <Button className="flex-1" onClick={onPlay}>
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {playing ? t('relief.page.rain.pause') : started ? t('relief.page.rain.resume') : t('relief.page.rain.play')}
        </Button>
        <Button variant="secondary" onClick={onReset}>{t('relief.page.rain.reset')}</Button>
      </div>

      <div className="rounded-lg bg-loam-50 p-2 text-xs" aria-live="polite">
        <div className="flex items-baseline justify-between">
          <span className="text-loam-500">{t('relief.page.rain.clock')}</span>
          <span className="font-semibold tabular-nums text-loam-800">{formatDuration(stats?.time ?? 0)}</span>
        </div>
        <p className="mt-0.5 text-loam-500">
          {!started
            ? t('relief.page.rain.planned', { intensity: rain.intensity, duration: formatMinutes(rain.duration) })
            : stats.raining ? t('relief.page.rain.raining', { intensity: rain.intensity }) : t('relief.page.rain.stopped')}
        </p>
        {started && (
          <dl className="mt-2 space-y-0.5">
            <StatRow label={t('relief.page.rain.stats.rained')} value={formatVolume(stats.rained)} />
            <StatRow label={t('relief.page.rain.stats.infiltrated')} value={formatVolume(stats.infiltrated)} />
            <StatRow label={t('relief.page.rain.stats.outflow')} value={formatVolume(stats.outflow)} />
            <StatRow label={t('relief.page.rain.stats.stored')} value={formatVolume(stats.stored)} />
            <StatRow label={t('relief.page.rain.stats.deepest')} value={formatDepth(stats.deepest)} />
            {stats.saturated != null && (
              <StatRow label={t('relief.page.rain.stats.saturated')} value={`${formatNumber(stats.saturated * 100)} %`} />
            )}
          </dl>
        )}
        {started && stats.comparison && (
          <div className="mt-2 border-t border-loam-200 pt-2">
            <p className="mb-1 font-semibold text-loam-700">{t('relief.page.rain.comparison.title')}</p>
            <dl className="space-y-0.5">
              <StatRow strong label={t('relief.page.rain.comparison.held')} value={formatVolume(stats.comparison.held)} />
              <StatRow
                strong
                label={t('relief.page.rain.comparison.kept')}
                value={`${signed(stats.comparison.gain)} (${stats.comparison.gainPercent > 0 ? '+' : ''}${stats.comparison.gainPercent} %)`}
              />
              <StatRow strong label={t('relief.page.rain.comparison.soaked')} value={signed(stats.comparison.soakedMore)} />
            </dl>
            <p className="mt-1 text-loam-400">{t('relief.page.rain.comparison.hint')}</p>
          </div>
        )}
        <p className="mt-2 text-loam-400">{t('relief.page.rain.grid', { cell: formatNumber(simCell, simCell % 1 ? 1 : 0) })}</p>
      </div>
    </>
  )
}

function StatRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-loam-500">{label}</dt>
      <dd className={clsx('tabular-nums', strong ? 'font-semibold text-sky-800' : 'text-loam-800')}>{value}</dd>
    </div>
  )
}

// ---- Sun tab --------------------------------------------------------------------

function SunTab({ sun, info, window, update, dayRunning, onToggleDay, surface, plants, marginM, timezone }: {
  sun: { mode: SunMode; date: SunDate; minutes: number }
  info: SunInfo
  window: { min: number; max: number }
  update: (patch: Partial<{ mode: SunMode; date: SunDate; minutes: number }>) => void
  dayRunning: boolean
  onToggleDay: () => void
  surface: boolean
  /** The design's plants are shown, and cast their shadows of the year shown. */
  plants: boolean
  marginM: number
  timezone: string
}) {
  const localZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, [])
  return (
    <>
      <div>
        <SectionTitle>{t('relief.page.sun.mode')}</SectionTitle>
        <ChoiceGroup
          value={sun.mode}
          onChange={(mode) => update({ mode })}
          choices={(['off', 'instant', 'day'] as const).map((value) => ({ value, label: t(`relief.page.sun.modes.${value}`) }))}
        />
      </div>
      <div>
        <SectionTitle>{t('relief.page.sun.date')}</SectionTitle>
        <ChoiceGroup
          value={sun.date}
          onChange={(date) => update({ date })}
          choices={(['winter', 'equinox', 'summer', 'today'] as const).map((value) => ({
            value, label: t(`relief.page.sun.dates.${value}`), title: t(`relief.page.sun.date_titles.${value}`),
          }))}
        />
      </div>
      {sun.mode === 'instant' && (
        <>
          <Slider
            id="relief-sun-hour"
            label={t('relief.page.sun.hour')}
            display={formatClock(sun.minutes)}
            min={window.min}
            max={window.max}
            step={5}
            value={sun.minutes}
            onChange={(minutes) => update({ minutes })}
          />
          <Button variant="secondary" size="sm" className="w-full" onClick={onToggleDay}>
            {dayRunning ? <Pause className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            {dayRunning ? t('relief.page.sun.stop_day') : t('relief.page.sun.play_day')}
          </Button>
          {localZone !== timezone && <p className="text-sm text-loam-400">{t('relief.page.sun.timezone', { zone: timezone })}</p>}
        </>
      )}
      <SunStatus info={info} marginM={marginM} />
      {sun.mode !== 'off' && plants && <p className="text-sm text-leaf-800">{t('relief.page.sun.plants')}</p>}
      {sun.mode !== 'off' && !surface && <p className="text-sm text-humus-700">{t(plants ? 'relief.page.sun.no_surface_plants' : 'relief.page.sun.no_surface')}</p>}
    </>
  )
}

function SunStatus({ info, marginM }: { info: SunInfo; marginM: number }) {
  if (info.mode === 'instant') {
    return (
      <p className="text-xs text-loam-600" aria-live="polite">
        {info.set
          ? t('relief.page.sun.status_set')
          : t('relief.page.sun.status_instant', {
            altitude: formatNumber(info.altitude),
            direction: t(`relief.page.compass.at.${info.azimuth}`),
            shaded: formatNumber(info.shadedShare * 100),
          })}
      </p>
    )
  }
  if (info.mode === 'day') {
    if (info.computing != null || info.daylight == null) {
      return (
        <p className="flex items-center gap-1.5 text-xs text-loam-600" aria-live="polite">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {t('relief.page.sun.computing', { progress: Math.round((info.computing ?? 0) * 100) })}
        </p>
      )
    }
    return (
      <GradientLegend stops={SUN_RAMP} left={t('relief.page.sun.legend_min')} right={t('relief.page.sun.daylight', { hours: formatHours(info.daylight) })}>
        {t('relief.page.sun.legend_hint', { margin: Math.round(marginM) })}
      </GradientLegend>
    )
  }
  return null
}

// ---- Night tab: cold air -----------------------------------------------------------

/** Where the cold air stands at this hour of the night. */
function nightStatus(night: number, peak: number): string {
  const time = formatClock(nightClock(night))
  return peak > 0.05
    ? t('relief.page.night.status', { time, depth: formatNumber(peak, 1) })
    : t('relief.page.night.status_none', { time })
}

function NightTab({ night, peak, running, surface, onNight, onToggle }: {
  night: number
  peak: number
  running: boolean
  surface: boolean
  onNight: (night: number) => void
  onToggle: () => void
}) {
  const time = formatClock(nightClock(night))
  return (
    <>
      <p className="text-sm text-loam-600">{t('relief.page.night.intro')}</p>
      <Slider
        id="relief-night-hour"
        label={t('relief.page.night.hour')}
        display={time}
        min={0}
        max={NIGHT_STEPS}
        step={1}
        value={Math.round(night * NIGHT_STEPS)}
        onChange={(step) => onNight(step / NIGHT_STEPS)}
      />
      <Button variant="secondary" size="sm" className="w-full" onClick={onToggle}>
        {running ? <Pause className="h-3.5 w-3.5" /> : <MoonStar className="h-3.5 w-3.5" />}
        {running ? t('relief.page.night.stop') : t('relief.page.night.play')}
      </Button>
      <p className="text-sm text-loam-700" aria-live="polite">{nightStatus(night, peak)}</p>
      <ul className="space-y-1.5 text-sm text-loam-600">
        <li className="flex gap-2"><span className="mt-1.5 h-2 w-6 shrink-0 rounded-full bg-gradient-to-r from-transparent via-loam-200 to-white" />{t('relief.page.night.legend_mist')}</li>
        <li className="flex gap-2"><span className="mt-1.5 h-2 w-6 shrink-0 rounded-full bg-loam-100" />{t('relief.page.night.legend_layer')}</li>
        <li className="flex gap-2"><span className="mt-1.5 h-2 w-6 shrink-0 rounded-full bg-white ring-1 ring-loam-200" />{t('relief.page.night.legend_frost')}</li>
      </ul>
      <p className="text-sm text-loam-600">{t('relief.page.night.tip')}</p>
      <p className="text-sm text-loam-400">{t(surface ? 'relief.page.night.indicative' : 'relief.page.night.indicative_no_surface')}</p>
    </>
  )
}

// ---- Probe ----------------------------------------------------------------------

function ProbeCard({ probe, sunTime, coldTime, surfaces, onSheet, onClose }: {
  probe: ProbeInfo
  /** The surfaces drawn around the point touched: a pond, a bed, a zone. */
  surfaces: Array<{ id: number; name: string }>
  onSheet: (id: number) => void
  sunTime: string | null
  coldTime: string
  onClose: () => void
}) {
  const facing = probe.slopePct < 2
    ? t('relief.page.probe.flat')
    : t('relief.page.probe.slope', { value: formatNumber(probe.slopePct), direction: t(`relief.page.compass.towards.${probe.aspect}`) })
  const lines: ReactNode[] = [
    <p key="station">
      {t('relief.page.probe.station', {
        facing, wetness: t(`relief.page.wetness.${probe.wetness}`), frost: t(`relief.page.frost.${probe.frost}`),
      })}{' '}
      <span className="text-loam-400">{t('relief.page.probe.indices')}</span>
    </p>,
  ]
  if (probe.landcover) {
    lines.push(<p key="landcover">{t('relief.page.probe.landcover', {
      label: probe.landcover.label, rate: formatNumber(probe.landcover.rate), storage: formatNumber(probe.landcover.storage),
    })}</p>)
  }
  if (probe.above != null && probe.above > 0.5) {
    lines.push(<p key="above">{t('relief.page.probe.above', { value: formatNumber(probe.above, 1) })}</p>)
  }
  if (probe.sun && 'hours' in probe.sun) {
    lines.push(<p key="sun">{t('relief.page.probe.sun_hours', { hours: formatHours(probe.sun.hours), daylight: formatHours(probe.sun.daylight) })}</p>)
  } else if (probe.sun && sunTime) {
    lines.push(<p key="sun">{t(probe.sun.inSun ? 'relief.page.probe.in_sun' : 'relief.page.probe.in_shade', { time: sunTime })}</p>)
  }
  if (probe.cold && probe.cold.depth > 0.3) {
    lines.push(<p key="cold">{t('relief.page.probe.cold_layer', { depth: formatNumber(probe.cold.depth, 1), time: coldTime })}</p>)
  } else if (probe.cold?.flowing) {
    lines.push(<p key="cold">{t('relief.page.probe.cold_flowing', { time: coldTime })}</p>)
  }
  lines.push(<p key="drained">{t('relief.page.probe.drained', { area: formatSurface(probe.drained) })}</p>)
  if (probe.hollow > 0.05) lines.push(<p key="hollow">{t('relief.page.probe.hollow', { depth: formatDepth(probe.hollow) })}</p>)
  if (probe.water) {
    lines.push(<p key="water">{probe.water.speed > 0.01
      ? t('relief.page.probe.water_speed', { depth: formatDepth(probe.water.depth), speed: formatNumber(probe.water.speed, 2) })
      : t('relief.page.probe.water', { depth: formatDepth(probe.water.depth) })}</p>)
  }
  return (
    <div
      className={clsx(
        'absolute z-30 space-y-0.5 rounded-xl border border-loam-200 bg-white/95 p-3 pr-8 text-xs text-loam-600 shadow-lg backdrop-blur',
        'inset-x-3 top-3 sm:inset-x-auto sm:bottom-8 sm:right-3 sm:top-auto sm:max-w-xs',
      )}
      aria-live="polite"
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-1.5 top-1.5 rounded-md p-1 text-loam-400 hover:bg-loam-100 hover:text-loam-700"
        aria-label={t('relief.page.probe.close')}
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <p className="font-semibold text-loam-900">{t('relief.page.probe.altitude', { value: formatNumber(probe.altitude, 1) })}</p>
      {lines}
      {surfaces.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1.5">
          {surfaces.map(({ id, name }) => (
            <Button key={id} size="sm" variant="secondary" onClick={() => onSheet(id)}>
              <FileText className="h-4 w-4" aria-hidden />{t('relief.elements.open_sheet', { name })}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}

/** The plant tool's card, with the map's palette (loaded when the tool opens). */
function PlantingTool({ mapId, onChoose, ...props }: Omit<Parameters<typeof PlantingCard>[0], 'palette' | 'loading' | 'onChoose'> & {
  onChoose: (item: PaletteItem, data: PlantingState | null) => void
}) {
  const { data, loading } = usePlanting(mapId)
  return <PlantingCard mapId={mapId} palette={data?.palette ?? null} loading={loading} onChoose={(item) => onChoose(item, data)} {...props} />
}

/** Flowers and fruits on the 3D crowns: remembered per browser, so a sober view stays sober for the next meeting. */
const PLANT_DOTS_KEY = 'relief.plant_dots'
/** The plants near the eye with their branches and leaves: an old computer keeps its choice. */
const PLANT_DETAIL_KEY = 'relief.plant_detail'
function readChoice(key: string): boolean {
  try { return window.localStorage.getItem(key) !== 'off' } catch { return true }
}
function writeChoice(key: string, on: boolean) {
  try { window.localStorage.setItem(key, on ? 'on' : 'off') } catch { /* private mode: not remembered */ }
}
