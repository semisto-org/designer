import { Head, Link, router, usePage } from '@inertiajs/react'
import clsx from 'clsx'
import type { Point } from 'geojson'
import { Camera, Download, FileText, Loader2, LocateFixed, Plane, Plus, X } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Flash } from '@/components/ui/Flash'
import { Segmented } from '@/components/ui/Segmented'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { LAYER_COLORS } from '@/map/layers/features'
import {
  ReliefController, type BaseLayer, type DesignSummary, type LoadingStep, type NivaInfo, type NivaKey, type ProbeInfo,
  type RainSettings, type RainStats, type SunDate, type SunInfo, type SunMode,
  type BuildingPick, type BuildingsInfo, type PlantInfo, type RoadsInfo, type TracedWork, type WalkMode,
} from '@/relief/controller'
import { Contained } from '@/relief/Contained'
import { credits } from '@/relief/credits'
import { nightClock } from '@/relief/coldAir'
import { Compass } from '@/relief/Compass'
import { NivaPad, type NivaSettings } from '@/relief/NivaControls'
import { GrowthBar, PlantCard, WalkPad, plantSizes } from '@/relief/GrowthControls'
import { useGrowthYear, useSeason } from '@/relief/growthYear'
import { RoofCard } from '@/relief/RoofCard'
import { PlantingCard, checksText, type LastPlanted, type PlantTool } from '@/relief/PlantingCard'
import { scheduleReload } from '@/map/plants/store'
import { confirmAction } from '@/components/ui/confirm'
import { ApiError } from '@/lib/api'
import type { PaletteItem } from '@/types/plants'
import { WaterToolCard, type CatchmentInfo, type TracedResult } from '@/relief/WaterToolCard'
import type { WaterSketch, WaterToolKind } from '@/relief/waterTool'
import { PresentationTimeControl } from '@/relief/PresentationTimeControl'
import { GROWTH_YEARS, calendarYear, seasonOfMonth, yearsBetween, type GrowingPlantsData, type ScenePlant, type Season } from '@/relief/growth'
import type { WalkKey } from '@/relief/scene'
import { featuresOf, grownIn, hasProject, ofVariant, type SceneView } from '@/relief/scenario'
import { useFlyKeys } from '@/relief/useFlyKeys'
import { paletteNeeds, palettePlant } from '@/relief/paletteItem'
import { browserMemory, strokeHandAsked } from '@/relief/stroke/choice'
import type { StrokeHandHandle } from '@/relief/stroke/StrokeHand'
import { addTask as addTaskTo, type NewTask } from '@/relief/addTask'
import { stakesAsked } from '@/relief/fieldDay/asked'
import type { Half, IdeaActs, IdeaLand } from '@/relief/ideas/types'
import type { StartKit } from '@/relief/start/kit'
import type { StartActs } from '@/relief/start/StartBook'
import type { Ground } from '@/relief/start/StartPage'
import type { StartProps } from '@/relief/start/types'
import type { FieldDayHandle } from '@/relief/fieldDay/FieldDay'
import type { WalkActs } from '@/relief/walk/desk/types'
import { STRATA_COLORS } from '@/map/plants/strataColors'
import {
  formatClock, formatDepth, formatHours, formatMinutes, formatNumber, formatSurface,
} from '@/relief/format'
import { fitWords, tellNoon } from '@/relief/fitWords'
import { juneNoonClock } from '@/relief/plantFit'
import { sunPosition } from '@/relief/sun'
import type { OverlayFeature, OverlayOptions } from '@/relief/overlay'
import { aerialStore } from '@/drone/store'
import type { DroneStatus } from '@/relief/droneGround'
import type { AerialView } from '@/types/drone'
import type { AddPage } from '@/relief/panel/AddSheet'
import { NamesLayer } from '@/relief/NamesLayer'
import { toggled } from '@/map/selection/move'
import { featureName } from '@/map/earthworks/model'
import { Dock } from '@/relief/panel/Dock'
import { ExploreCard, PlacingPill } from '@/relief/panel/ExploreCard'
import { kindsDrawn, rainPhase, sunDayOfSeason, sunPath, type PanelTab } from '@/relief/panel/logic'
import { NIGHT_STEPS, NightTab, nightStatus } from '@/relief/panel/NightTab'
import { RainFoot, RainTab, rainName } from '@/relief/panel/RainTab'
import { PanelCard, PanelPhone, type PanelShellProps } from '@/relief/panel/ReliefPanel'
import { SceneChips, type SceneChip } from '@/relief/panel/SceneChips'
import { PlayFoot, SunTab } from '@/relief/panel/SunTab'
import { ViewTab, heightsLabel, type ViewState } from '@/relief/panel/ViewTab'
import type { FigureKind } from '@/relief/figures'
import type { EntitlementsData, MapData, MapFeature, SharedProps } from '@/types'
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
import { isLooking, lookAtPoint, useLooking } from '@/collab/presence/look'
import { peopleOf, usePresence } from '@/collab/presence/presence'
import { useLiveFeatures } from '@/map/drawing/liveFeatures'
import { canBePlanned } from '@/map/scenario'
import { compareStore, pickCompared, useCompared } from '@/map/variants/compare'
import { initVariants, setVariants, shownVariantId, showVariant, useShownVariant, useVariants, variantStore } from '@/map/variants/store'
import type { MapVariant } from '@/map/variants/variants'
import { UndoHistory } from '@/map/editor/history'
import type { LandKeeper, LandPage } from '@/relief/keep/land'
import { LiveQueue } from '@/relief/liveQueue'
import { Told } from '@/relief/told'
import { ReliefPresence } from '@/relief/ReliefPresence'
import { VariantRow } from '@/relief/VariantRow'
import { Clash } from '@/relief/clash/Clash'
import { ClashDesk } from '@/relief/clash/desk'
import { WhoseAi } from '@/relief/proposals/whose'
import { IdeasNews } from '@/relief/ideas/IdeasNews'
import { KnownIdeas } from '@/relief/ideas/known'
import { keepViewForReload, readReloadView } from '@/lib/reloadView'
import { importInPlace } from '@/lib/staleChunks'

// The element library and the sheets weigh as much as the editor: fetched on the first use.
const ElementStudio = lazy(() => import('@/relief/elements/ElementStudio'))
// The new way of drawing in 3D, tried by those who ask for it (`?hand=stroke`): nobody else fetches it.
const StrokeHand = lazy(() => import('@/relief/stroke/StrokeHand'))
// A ribbon that cannot come never takes the view away with it.
const FieldDay = lazy(() => importInPlace(() => import('@/relief/fieldDay/FieldDay')).catch(() => ({ default: () => null })))
// Another idea for the same land, seen beside the first (relief/ideas).
const Ideas = lazy(() => importInPlace(() => import('@/relief/ideas/Ideas')).catch(() => ({ default: () => null })))
// A few stops kept on the land, for the person it is for, and what they wrote there (relief/walk).
const Walk = lazy(() => importInPlace(() => import('@/relief/walk/desk/Walk')).catch(() => ({ default: () => null })))
// From the address to the land in relief, tried with the same hand (relief/start).
const StartPage = lazy(() => import('@/relief/start/StartPage'))
const StartBook = lazy(() => import('@/relief/start/StartBook'))
const StartGuest = lazy(() => import('@/relief/start/StartGuest'))

type Props = {
  map: MapData
  terrain: TerrainGridData | null
  overview: ReliefOverview
  /** The map's elements, those of every variant. */
  features: MapFeature[]
  variants: MapVariant[]
  growingPlants: GrowingPlantsData
  timezone: string
  /** The USDA hardiness zone of the place. */
  hardinessZone?: number | null
  location: [number, number] | null
  landcoverClasses: Record<string, LandcoverClassData>
  soilModel: SoilModel
  buildingsUrl: string | null
  roadsUrl: string | null
  mapEntitlements: EntitlementsData
  canEdit: boolean
  /** The first names of the people on the map, and who asked an AI for each draft (ids): for those who draw. */
  people?: Record<number, string>
  draftedBy?: Record<number, number>
  /** Whether this person may try the hand that draws on the land. */
  strokeHand: boolean
  /** The map's drone views, newest first. */
  aerialViews: AerialView[]
  /** What it takes to start in 3D, only given to those who may. */
  start?: StartProps
}

/** The new hand of the 3D, asked for in this browser by someone who may try it. */
const handChosen = ({ strokeHand, canEdit }: Pick<Props, 'strokeHand' | 'canEdit'>) => strokeHand && canEdit && typeof window !== 'undefined' && strokeHandAsked(window.location.search, browserMemory())

/** The map's terrain in 3D: relief, rain and runoff, sun and shade. */
export default function ReliefShow(props: Props) {
  const { terrain, start } = props
  // Opened on a land without its relief: the visit begins there, and goes on once it came.
  const [starting] = useState(() => !terrain && !!start && handChosen(props))
  return (
    <>
      <Head title={`${t('relief.page.title')} · ${props.map.name}`} />
      <Flash />
      {starting && start ? (
        <Suspense fallback={<div className="h-dvh bg-paper" />}>
          <StartPage map={props.map} start={start} terrain={terrain} viewer={(ground) => <ReliefViewer {...props} terrain={ground.terrain} ground={ground} />} />
        </Suspense>
      ) : terrain ? <ReliefViewer {...props} terrain={terrain} /> : <ReliefEmpty {...props} />}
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

/** What Relief::GrowingPlants draws: a change to one of these asks the server for the plants again. */
const GROWING_KINDS = new Set(['plant', 'patch', 'existing_tree', 'existing_hedge', 'hedge', 'windbreak', 'hedge_bank'])

/** Drawn elsewhere in the panel, or no element of the design. */
const NOT_DRAWN = new Set([...GROWING_KINDS, 'boundary'])
/** How often what teammates changed is drawn, when it comes in a crowd (ms). */
const NEWS_BEAT_MS = 500
/** So long (ms) without another change: that was the last of them. */
const NEWS_CROWD_MS = 50

const noNews = () => () => {}

/** The light of today, said by the season it is in: a walk is opened on another day. */
const SUN_DAY_OF = { winter: 'winter', spring: 'equinox', summer: 'summer', autumn: 'equinox' } as const

/** How long a finer relief takes to show over the one before it (ms). */
const UNCOVER_MS = 700

/** A sheet over the 3D picture, unseen until the relief drawn on it is ready. */
function layOver(container: HTMLElement): HTMLDivElement {
  const sheet = document.createElement('div')
  sheet.className = 'absolute inset-0'
  sheet.dataset.reliefSheet = ''
  Object.assign(sheet.style, { opacity: '0', pointerEvents: 'none', transition: `opacity ${UNCOVER_MS}ms ease` })
  container.append(sheet)
  return sheet
}

/** It shows, and takes the hand at once; what was under it can go. */
async function uncover(sheet: HTMLDivElement) {
  Object.assign(sheet.style, { opacity: '1', pointerEvents: '' })
  await new Promise((resolve) => { window.setTimeout(resolve, UNCOVER_MS + 60) })
  sheet.parentElement?.querySelectorAll<HTMLElement>(':scope > [data-relief-sheet]').forEach((other) => { if (other !== sheet) other.remove() })
}

function isCompact() {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches
}

/** `ground`: the land one started on (relief/start), its first relief until the fine one comes. */
function ReliefViewer({ map, terrain, overview, features, variants, growingPlants, timezone, hardinessZone, location, landcoverClasses, soilModel, buildingsUrl, roadsUrl, mapEntitlements, canEdit, people = {}, draftedBy = {}, strokeHand, aerialViews, start, ground }: Props & { terrain: TerrainGridData; ground?: Ground }) {
  const provisional = ground?.provisional ?? null
  const container = useRef<HTMLDivElement>(null)
  const controller = useRef<ReliefController | null>(null)
  const [loading, setLoading] = useState<LoadingStep | 'failed' | 'webgl'>('download')
  const [ready, setReady] = useState(false)
  const [panelOpen, setPanelOpen] = useState(() => !isCompact() && !handChosen({ strokeHand, canEdit }))
  const [tab, setTab] = useState<PanelTab>('view')
  const [view, setView] = useState<ViewState | null>(null)
  const [rain, setRainState] = useState<RainSettings>({ intensity: 30, duration: 60, soilState: 'normal', speed: 4, dig: true })
  const [playing, setPlaying] = useState(false)
  const [stats, setStats] = useState<RainStats | null>(null)
  const [designs, setDesigns] = useState<DesignSummary[]>([])
  const [designCount, setDesignCount] = useState(0)
  const [sun, setSunState] = useState<{ mode: SunMode; date: SunDate; minutes: number }>({ mode: 'off', date: 'today', minutes: 14 * 60 })
  // What « Soleil » shows again once lit: shadows, or the hours of sun.
  const [sunMode, setSunMode] = useState<Exclude<SunMode, 'off'>>('instant')
  const [sunInfo, setSunInfo] = useState<SunInfo>({ mode: 'off' })
  const [dayRunning, setDayRunning] = useState(false)
  const [coldNight, setColdNight] = useState(0.6)
  const [coldPeak, setColdPeak] = useState(0)
  const [nightRunning, setNightRunning] = useState(false)
  /** The cold air is shown: it stays when one changes tab, until its chip is closed. */
  const [nightOn, setNightOn] = useState(false)
  /** What the works kept of this very shower (m³): said again when it falls without them. */
  const [kept, setKept] = useState<number | null>(null)
  const [previews, setPreviews] = useState<Partial<Record<BaseLayer, string>>>({})
  const [dronePreview, setDronePreview] = useState<string | null>(null)
  const [probe, setProbe] = useState<ProbeInfo | null>(null)
  const [zRange, setZRange] = useState<[number, number]>([terrain.zMin, terrain.zMax])
  const [niva, setNiva] = useState<NivaInfo>({ mode: 'off' })
  const [buildings, setBuildings] = useState<BuildingsInfo | null>(null)
  const [roads, setRoads] = useState<RoadsInfo | null>(null)
  const [droneStatus, setDroneStatus] = useState<DroneStatus>('loading')
  const [nivaSettings, setNivaSettings] = useState<NivaSettings>({ lights: { low: false, bar: false }, night: false, camera: 'chase' })
  const [walk, setWalk] = useState<WalkMode>('off')
  /** What grows here, proposals included; of it, the plants of the plan: what an AI proposes is not one yet. */
  const [plantCount, setPlantCount] = useState(0)
  const [planted, setPlanted] = useState(0)
  const countPlants = useCallback(({ plants }: ReliefController) => {
    setPlantCount(plants.length)
    setPlanted(plants.reduce((sum, plant) => (plant.draft ? sum : sum + 1), 0))
  }, [])
  const [plantsView, setPlantsView] = useState(() => ({ on: true, strataColors: false, dots: readChoice(PLANT_DOTS_KEY), detail: readChoice(PLANT_DETAIL_KEY) }))
  const [namesOn, setNamesOn] = useState(readNames)
  const [plantInfo, setPlantInfo] = useState<PlantInfo | null>(null)
  // The building clicked (its roof card), and the map's features as edited here.
  const [roofPick, setRoofPick] = useState<BuildingPick | null>(null)
  const [elements, setElements] = useState<MapFeature[]>(features)
  const featureList = useRef<MapFeature[]>(features)
  /** The elements as the server last gave them; with the hand that draws, what is on its way to it is laid over them (relief/keep). */
  const known = useRef<MapFeature[]>(features)
  const landKeeper = useRef<LandKeeper | null>(null)
  /** What the page was told since it asked for a list, and what teammates change meanwhile. */
  const [told] = useState(() => new Told<MapFeature>())
  const [news] = useState(() => new LiveQueue<MapFeature>())
  const layElements = useCallback((list: MapFeature[]) => {
    known.current = list
    featureList.current = landKeeper.current?.overlay(list) ?? list
    setElements(featureList.current)
  }, [])
  const keepElements = useCallback((list: MapFeature[]) => {
    news.back(told.heard(known.current, list).came)
    layElements(list)
  }, [told, news, layElements])
  /** The elements and their plants as the server has them now. */
  const reloadLand = useCallback((also: string[] = [], onFinish?: () => void) => {
    const came = told.ask()
    router.reload({ only: ['growingPlants', 'features', ...also], onBeforeUpdate: (page) => came(page.props.features as MapFeature[] | undefined), onFinish })
  }, [told])
  // The land today or the project: the 3D shows one at a time, as the plan does.
  // The project has variants (map/variants): the one looked at is the same as on the map.
  const variantsGiven = useRef<number | null>(null)
  useLayoutEffect(() => {
    initVariants(map.id, variants)
    // With the hand, they follow what one does (relief/ideas/known): the page's own list may be older than that.
    if (handAsked && variantsGiven.current === map.id) return void ideas.refresh()
    variantsGiven.current = map.id
    setVariants(variants)
  }, [map.id, variants]) // eslint-disable-line react-hooks/exhaustive-deps
  const variant = useShownVariant()
  const variantId = variant?.id ?? null
  const hasVariants = useVariants((s) => s.variants.length > 0)
  const comparing = useCompared() != null
  const projectOn = useMemo(() => hasVariants || hasProject(elements as unknown as OverlayFeature[]), [elements, hasVariants])
  /** The variant standing in the 3D now. */
  const drawnVariant = useRef<number | null>(null)
  const [sceneView, setSceneView] = useState<SceneView>(() => (
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('variante') === 'existant' ? 'existing' : 'project'
  ))
  const sceneViewRef = useRef(sceneView)
  sceneViewRef.current = sceneView
  /** The elements the 3D shows in the view chosen (all of them while nothing is in project). */
  const shownOf = useCallback((list: readonly MapFeature[]): OverlayFeature[] => {
    const all = list as unknown as OverlayFeature[]
    const own = ofVariant(all, shownVariantId())
    return hasProject(all) ? featuresOf(own, sceneViewRef.current) : own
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
  const phone = useMediaQuery('(max-width: 639px)')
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

  /** Stands the plants shown in the 3D, and counts them: on bare land, the first one brings the time strip. */
  const growPlants = useCallback((plants: GrowingPlantsData) => {
    const c = controller.current
    if (!c) return
    c.setGrowingPlants(grownIn(landKeeper.current?.grown(plants, featureList.current) ?? plants, shownOf(featureList.current)))
    countPlants(c)
  }, [shownOf, countPlants])
  // The plants after a write come back with the page's props: the 3D follows.
  const growing = useRef(growingPlants)
  growing.current = growingPlants
  useEffect(() => {
    growPlants(growingPlants)
  }, [growingPlants, growPlants])
  useEffect(() => {
    // Asked for before the last save, a list may come back after it: what one just did does not jump back.
    layElements(told.over(features, known.current))
  }, [features, told, layElements])

  // ---- Any element of the library, drawn and set here (relief/elements).
  const [studioRequest, setStudioRequest] = useState<StudioRequest>(null)
  // The hand that draws on the land (relief/stroke), for those who may and asked for it in this browser.
  const [handAsked] = useState(() => handChosen({ strokeHand, canEdit }))
  const hand = useRef<StrokeHandHandle | null>(null)
  /** What it holds, when it is one element: the others see it ringed. */
  const [inHandId, setInHandId] = useState<number | null>(null)
  // « Regarde ici » waits for a click: the land is shown, nothing is taken.
  const pointing = useLooking()
  // With that hand, one history for all that is done in 3D: as long as the work, kept in this browser.
  const [journal] = useState(() => (handAsked ? new UndoHistory({ limit: Infinity }) : undefined))
  // « Ce samedi »: the field notebook, laid where the panel stands (relief/fieldDay).
  const fieldDay = useRef<FieldDayHandle | null>(null)
  const [stakes, setStakes] = useState(() => (handAsked ? stakesAsked(window.location.search) : null))
  const [bookOpen, setBookOpen] = useState(!!stakes)
  // « La balade » (relief/walk): the thread of its stops across the top of the land; the preview of the client's page comes back to it.
  const [walkOpen, setWalkOpen] = useState(() => handAsked && new URLSearchParams(window.location.search).has('balade'))
  // Two ideas side by side (relief/ideas): the half of the picture the one worked on has, null when it has it all.
  const [half, setHalf] = useState<Half | null>(null)
  /** An idea as it stands on the land, whichever is worked on. */
  const ideaLand = useRef<(id: number | null) => IdeaLand>(null!)
  ideaLand.current = (id) => {
    const own = featuresOf(ofVariant(featureList.current as unknown as OverlayFeature[], id), 'project')
    return { features: own, growing: grownIn(landKeeper.current?.grown(growing.current, featureList.current) ?? growing.current, own) }
  }
  // The first hour on a land (relief/start): its notebook lies where that one does, and its hand takes the place of the inks.
  const [startKit, setStartKit] = useState<StartKit | null>(null)
  const startMode = useSyncExternalStore(startKit?.session.subscribe ?? noNews, () => startKit?.session.get().mode ?? null)
  const startFolded = useSyncExternalStore(startKit?.session.subscribe ?? noNews, () => startKit?.session.get().folded ?? false)
  const starting = handAsked && (startMode != null || provisional != null)
  // Once opened it stays: « Annuler » remembers what was done in this view.
  const [studioOn, setStudioOn] = useState(() => handAsked || compareStore.get().other != null)
  const [studioBusy, setStudioBusy] = useState(false)
  const studio = useRef<StudioHandle | null>(null)
  const reshaping = useRef(false)
  // What one draws while nothing is « En projet » yet: as on the map, the step of the journey says.
  const [drawMode, setDrawMode] = useState<DesignMode>(() => modeForStage(map.stage))
  const drawnMode: DesignMode = projectOn ? (sceneView === 'existing' ? 'existing' : 'project') : drawMode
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
    if (request.step !== 'sheet') putToolsDown()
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

  /** On foot or at the wheel, nothing is arranged. */
  function dropGroup() {
    if (studioRequest?.step === 'group') setStudioRequest(null)
  }

  /** The elements changed from their sheet: the 3D follows, plants and hedges with it. */
  function elementsChanged(list: MapFeature[], touched: MapFeature[]) {
    keepElements(list)
    if (heldScene.current) {
      heldScene.current.push(...touched)
      return
    }
    controller.current?.setFeatures(shownOf(featureList.current))
    const c = controller.current
    if (c) setDesignCount(c.designs.length + c.strips.length + c.tanks.length)
    if (touched.some((f) => GROWING_KINDS.has(f.properties.kind))) reloadPlants()
  }

  function upsertElements(incoming: MapFeature[]) {
    const byId = new Map(known.current.map((f) => [f.properties.id, f]))
    incoming.forEach((f) => byId.set(f.properties.id, f))
    elementsChanged([...byId.values()].filter((f) => f.properties.status !== 'rejected'), incoming)
  }

  function removeElements(ids: number[]) {
    const gone = known.current.filter((f) => ids.includes(f.properties.id))
    elementsChanged(known.current.filter((f) => !ids.includes(f.properties.id)), gone)
    // A plant taken back leaves the 3D at once, without waiting for the server's list.
    if (!heldScene.current) growPlants(growingPlants)
  }

  /** What is on its way to the server changed: the land shows it. */
  const showKept = useRef(() => {})
  showKept.current = () => {
    keepElements(known.current)
    controller.current?.setFeatures(shownOf(featureList.current))
    growPlants(growing.current)
  }
  const learnt = useRef<LandPage['learnt']>(() => {})
  learnt.current = (came, removed) => {
    const byId = new Map(known.current.map((f) => [f.properties.id, f]))
    const touched = [...came, ...removed.flatMap((id) => byId.get(id) ?? [])]
    came.forEach((f) => byId.set(f.properties.id, f))
    removed.forEach((id) => byId.delete(id))
    elementsChanged([...byId.values()].filter((f) => f.properties.status !== 'rejected'), touched)
    if (!heldScene.current) growPlants(growing.current)
  }

  // ---- What teammates change shows here at once, or as soon as the tool in hand is put down.
  const userId = usePage<SharedProps>().props.currentUser?.id ?? null
  const [ideas] = useState(() => new KnownIdeas({
    get: () => variantStore.get().variants, set: setVariants, busy: () => inHand(),
    ask: () => api<{ variants: MapVariant[] }>(`/maps/${map.id}/variants`).then((answer) => answer.variants),
  }))
  const land = useMemo<LandPage | null>(() => (journal ? {
    userId, history: journal, keeper: landKeeper,
    known: (id) => known.current.find((f) => f.properties.id === id),
    learnt: (came, removed) => learnt.current(came, removed), show: () => showKept.current(), apart: { current: null }, across: { current: null },
    ideas, acted: { current: null },
  } : null), [journal, userId, ideas])
  const inHand = () => !!landKeeper.current?.busy() || !!studio.current?.holding() || !!hand.current?.holding() || !!controller.current?.waterKind || saving.current || heldScene.current != null
  const showNews = useRef(() => {})
  // One change shows at once; those that come in a crowd (phases kept, a palette laid out, an idea thrown away) are drawn together, once the last is there or at the next beat.
  const crowd = useRef(0)
  const newsCame = () => {
    window.clearTimeout(crowd.current)
    crowd.current = window.setTimeout(() => showNews.current(), NEWS_CROWD_MS)
  }
  // Someone changes the very field one is writing in: theirs waits, and the person chooses (relief/clash).
  const [whose] = useState(() => new WhoseAi({ me: userId, people, drafted: draftedBy }))
  const [clash] = useState(() => new ClashDesk({
    people,
    now: (id) => known.current.find((f) => f.properties.id === id),
    save: (id, patch) => studio.current?.update(id, patch) ?? Promise.resolve(),
    show: () => showNews.current(), tell: (message) => toast(message),
  }))
  // The sheet saves again over a colleague's change: their copy is not shown in the place of the value one has just kept.
  const upsertFromSheet = (incoming: MapFeature[]) => {
    const waiting = incoming.filter((f) => clash.waits(f))
    if (waiting.length) news.changed(waiting)
    if (waiting.length < incoming.length) upsertElements(incoming.filter((f) => !waiting.includes(f)))
  }
  showNews.current = () => {
    if (!news.size || inHand()) return
    const { changed: came, gone } = news.take(known.current)
    const waiting = came.filter((f) => clash.waits(f))
    if (waiting.length) news.changed(waiting)
    const changed = came.filter((f) => !waiting.includes(f))
    if (gone.length) removeElements(gone)
    if (!changed.length) return
    // Someone started a variant: its name comes with its first element.
    const named = new Set((handAsked ? variantStore.get().variants : variants).map((v) => v.id))
    if (changed.some((f) => f.properties.variant_id != null && !named.has(f.properties.variant_id))) {
      if (handAsked) void ideas.refresh()
      else router.reload({ only: ['variants'] })
    }
    upsertElements(changed)
  }
  useLiveFeatures(map.id, userId, {
    features: elements,
    selectedId: studioRequest?.step === 'sheet' ? studioRequest.id : null,
    upsertFeatures: (list) => { news.changed(list); newsCame() },
    removeFeatures: (ids) => { news.gone(ids); newsCame() },
    notify: (message) => toast(message),
    heard: (message, current) => clash.heard(message, current),
    came: (feature, actorId) => { if (feature.properties.status === 'draft') whose.learn(feature.properties.id, actorId) },
  })
  useEffect(() => {
    const timer = window.setInterval(() => showNews.current(), NEWS_BEAT_MS)
    return () => { window.clearInterval(timer); window.clearTimeout(crowd.current) }
  }, [])

  /** Several elements saved one after the other: the 3D is redrawn once, after the last. */
  const heldScene = useRef<MapFeature[] | null>(null)
  function holdScene(on: boolean) {
    const touched = heldScene.current
    heldScene.current = on ? touched ?? [] : null
    if (on || !touched?.length) return
    elementsChanged(known.current, touched)
    growPlants(growingPlants)
  }

  // Several plants moved together ask once, after the last one.
  const plantsReload = useRef(0)
  useEffect(() => () => window.clearTimeout(plantsReload.current), [])
  function reloadPlants() {
    window.clearTimeout(plantsReload.current)
    plantsReload.current = window.setTimeout(() => {
      // Without network, what is done waits: the first save that goes through asks again.
      if (navigator.onLine) reloadLand()
    }, 200)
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
    setStudioOn(true)
    // A new plant is shown grown: fifteen years on, unless another year is chosen.
    const now = Math.round(plantToday)
    if (Math.round(growth.target) === now) {
      const grown = Math.min(GROWTH_YEARS, now + 15)
      yearLent.current = { from: growth.target, to: grown }
      growth.set(grown)
    }
    if (isCompact()) setPanelOpen(false)
    await c.startCarry(plant, needs)
    setStationReady(true)
  }

  function choosePlant(item: PaletteItem) {
    if (hand.current && !phone) return hand.current.take(item)
    setStudioRequest(null)
    setLastPlanted(null)
    // What one plants is a project: « Aujourd'hui » would hide it.
    if (projectOn && sceneViewRef.current === 'existing') chooseSceneView('project')
    setPlantTool({ mode: 'place', name: item.name, item, featureId: null, info: null })
    void carry(palettePlant(map.id, item, Math.round(plantToday)), paletteNeeds(item))
  }

  /** A plant of the map carried to another place; false when the 3D does not show it. */
  function movePlant(id: number): boolean {
    const found = controller.current?.plantOfFeature(id)
    if (!found) return false
    const data = growingPlants.plants.find((p) => p.id === id)
    const name = data?.ownName ?? data?.name ?? t(`plants.strata.${found.plant.strata}`)
    setStudioRequest(null)
    setPlantTool({ mode: 'move', name, item: null, featureId: id, info: null })
    void carry(found.plant, found.needs)
    return true
  }

  // The plant is down, or left: the year it was shown grown at goes back to the
  // one before, unless another was chosen meanwhile.
  const yearLent = useRef<{ from: number; to: number } | null>(null)
  useEffect(() => {
    if (plantTool || !yearLent.current) return
    const { from, to } = yearLent.current
    yearLent.current = null
    if (growth.target === to) growth.set(from)
  }, [plantTool]) // eslint-disable-line react-hooks/exhaustive-deps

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
    if (!tool || event.pointerType === 'touch') return
    const info = controller.current?.hoverCarry(event) ?? null
    // The page says how well the spot suits it: nothing to write again while that stays the same.
    if (info && JSON.stringify(info.fit) !== JSON.stringify(tool.info?.fit)) setPlantTool({ ...tool, info })
  }

  /** A click while carrying: the plant goes there (a new one, or the moved one). */
  async function putDown(event: React.PointerEvent) {
    const tool = plantToolRef.current
    const c = controller.current
    if (!tool || !c || saving.current) return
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
    const geometry: Point = { type: 'Point', coordinates: [info.lng, info.lat] }
    saving.current = true
    try {
      // Saved through the studio, so that « Annuler » (⌘Z) takes the plant back.
      const editor = studio.current
      if (!editor) throw new Error('The studio is not loaded yet')
      if (tool.mode === 'place' && tool.item) {
        const item = tool.item
        const saved = await editor.create({
          layer: 'plants', kind: 'plant', geometry,
          properties: { species_id: item.speciesId, ...(item.varietyId ? { variety_id: item.varietyId } : {}) },
        })
        setLastPlanted({ featureId: saved.properties.id, name: item.name, fit: info.fit })
        toast(t('relief.planting.placed', { name: item.name }), { tone: 'success' })
      } else if (tool.mode === 'move' && tool.featureId != null) {
        // Its new place shows at once, under the ring of its sheet.
        await editor.update(tool.featureId, { geometry })
        setLastPlanted({ featureId: tool.featureId, name: tool.name, fit: info.fit })
        toast(t('relief.planting.moved', { name: tool.name }), { tone: 'success' })
        c.stopCarry()
        setPlantTool(null)
        if (walk === 'off') askStudio({ step: 'sheet', id: tool.featureId })
      }
    } catch (error) {
      toast(t(error instanceof ApiError && error.status === 409 ? 'relief.planting.conflict' : 'relief.planting.failed'), { tone: 'error' })
    } finally {
      saving.current = false
    }
  }

  /** « À vérifier sur place »: a task of the project, tied to the plant, says what to look at and when. */
  async function addCheck(last: LastPlanted) {
    const notes = last.fit.notes.filter((n) => n.tone !== 'good').map((n) => fitWords(n.key).toLowerCase()).join(', ')
    const added = await addTask({
      title: t('relief.planting.check.task_title', { name: last.name }),
      notes: t('relief.planting.check.task_notes', { notes, checks: checksText(last.fit.checks) }),
      feature_ids: [last.featureId],
    })
    if (added) setLastPlanted(null)
  }

  async function addTask(task: NewTask): Promise<boolean> {
    try {
      await addTaskTo(map.id, task)
      toast(t('relief.planting.check.added'), { tone: 'success' })
      return true
    } catch {
      toast(t('relief.planting.failed'), { tone: 'error' })
      return false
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

  /** The relief standing in the view; with the hand that draws, a finer one takes its place without a page to turn. */
  const [landed, setLanded] = useState(terrain.version)
  const [landTrouble, setLandTrouble] = useState(false)
  const boundaryNow = useRef(map.boundary)
  boundaryNow.current = map.boundary
  const leaving = useRef(false)
  useEffect(() => { leaving.current = false; return () => { leaving.current = true } }, [])

  useEffect(() => {
    if (!container.current) return
    // The 3D opens on the drone view the plan shows (« Couches »), a new one first.
    aerialStore.init(map.id, aerialViews)
    drawnVariant.current = shownVariantId()
    // The land one works on stays until the finer one is ready, laid over it.
    const before = controller.current
    const sheet = before ? layOver(container.current) : null
    // Until then what the new one says waits: the page speaks of the land it shows.
    let shown = !before
    const later: Array<() => void> = []
    const say = <T,>(tell: (value: T) => void) => (value: T) => { if (shown) tell(value); else later.push(() => tell(value)) }
    if (location) tellNoon(juneNoonClock(location[1], location[0], timezone, sunPosition))
    const instance: ReliefController = new ReliefController({
      container: sheet ?? container.current,
      terrain,
      features: shownOf(before ? featureList.current : features),
      boundary: map.boundary,
      landcoverClasses,
      soil: soilModel,
      location,
      timezone, hardinessZone,
      layerColors: LAYER_COLORS,
      buildingsUrl: provisional ? provisional.buildingsUrl : buildingsUrl,
      roadsUrl: provisional ? null : roadsUrl,
      droneViews: aerialViews,
      droneViewId: aerialStore.get().viewId,
      onDrone: say(setDroneStatus),
      growingPlants: grownIn(growingPlants, shownOf(before ? featureList.current : features)),
      strataColors: STRATA_COLORS,
      standInPlace: handAsked,
      draftsInPencil: handAsked,
      compact: isCompact(),
      onWalk: say((mode: WalkMode) => {
        setWalk(mode)
        // At eye level the relief is shown unexaggerated (and back after).
        setView((current) => (current ? { ...current, exaggeration: instance.view.exaggeration } : current))
        if (mode !== 'off') setProbe(null)
      }),
      onBuildings: say(setBuildings),
      onRoads: say(setRoads),
      onLoading: (step) => { if (!before) setLoading(step) },
      onStats: say(setStats),
      onSun: say(setSunInfo),
      onDesigns: say(setDesigns),
      onNiva: say((info: NivaInfo) => {
        setNiva(info)
        // The headlights switch on by themselves at night.
        setNivaSettings((current) => ({ ...current, lights: { ...instance.nivaLights } }))
      }),
    })
    const take = () => {
      controller.current = instance
      shown = true
      // script/element_pictures.mjs photographs the elements through it, script/relief_bench.mjs measures the view (`bench`).
      if (import.meta.env.MODE === 'development') {
        Object.assign(window, { __relief: instance })
        void import('@/relief/bench').then(({ benchOf }) => Object.assign(instance, { bench: benchOf(instance) }))
      }
    }
    if (!before) take()
    instance.plantsView.dots = plantsView.dots
    instance.plantsView.detail = plantsView.detail
    setLandTrouble(false)

    /** The finer relief goes under what one is doing: same eye, same light, and what was drawn meanwhile. */
    const takeOver = async (old: ReliefController) => {
      while (inHand() && !instance.disposed) await new Promise((resolve) => { window.setTimeout(resolve, 200) })
      if (instance.disposed) return
      instance.setFeatures(shownOf(featureList.current))
      instance.setGrowingPlants(grownIn(landKeeper.current?.grown(growing.current, featureList.current) ?? growing.current, shownOf(featureList.current)))
      instance.setBoundary(boundaryNow.current)
      await instance.standFor(old)
      if (instance.disposed) return
      take()
      setPlaying(false)
      setProbe(null)
      later.splice(0).forEach((tell) => tell())
      setStats(null)
      setLanded(terrain.version)
      if (sheet) await uncover(sheet)
      old.dispose()
    }

    instance.load().then(async () => {
      if (instance.disposed) return
      if (before) await takeOver(before)
      if (instance.disposed) return
      // The lines of water one chose to see or not are one's own, whatever the relief.
      setView((current) => ({ ...instance.view, ...(before && current ? { axes: current.axes, hollows: current.hollows } : {}) }))
      setZRange(instance.zRange)
      setDesignCount(instance.designs.length + instance.strips.length + instance.tanks.length)
      countPlants(instance)
      setReady(true)
    }).catch((error: unknown) => {
      if (instance.disposed) return
      console.error(error)
      if (before && controller.current === before) {
        // The land one has stays; the notebook says that the other one could not be laid.
        instance.dispose()
        sheet?.remove()
        setLandTrouble(true)
        return
      }
      setLoading(/webgl/i.test(String(error)) ? 'webgl' : 'failed')
    })
    return () => {
      // Another relief comes: this one stays in place until it can be replaced, unless it never stood.
      if (handAsked && !leaving.current && controller.current === instance && instance.scene) return
      instance.dispose()
      if (sheet && !leaving.current) sheet.remove()
      if (controller.current === instance) controller.current = null
      else if (leaving.current) controller.current?.dispose()
    }
    // The page mounts once per terrain version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terrain.version])

  const { onStanding } = ground ?? {}
  const stands = loading === 'failed' || loading === 'webgl' ? loading : ready ? 'ready' : null
  useEffect(() => {
    if (stands) onStanding?.(stands === 'ready' ? null : t(`relief.page.loading.${stands}`))
    // Said once, whatever function the page gives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stands])

  // The grounds' pictures, once the terrain is there and the machine has a moment.
  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(() => setPreviews(controller.current?.previews() ?? {}), 300)
    return () => clearTimeout(timer)
  }, [ready, landed])
  useEffect(() => {
    if (droneStatus === 'ready') setDronePreview(controller.current?.dronePreview() ?? null)
  }, [droneStatus, view?.droneViewId])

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
    if (patch.intensity ?? patch.duration ?? patch.soilState) setKept(null)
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

  /** What the notebook of the first hour (relief/start) asks of the page. */
  const startActs: StartActs = {
    noon: (on) => {
      const c = controller.current
      if (!c || !on) return updateSun({ mode: 'off' })
      const { min, max } = c.sunWindow('winter')
      updateSun({ mode: 'instant', date: 'winter', minutes: Math.round((min + max) / 2) })
    },
    storm: (on) => {
      resetRain()
      if (!on) return
      updateRain({ intensity: 30, duration: 60, soilState: 'normal' })
      controller.current?.play()
      setPlaying(!!controller.current?.playing)
    },
    togglePlay,
    saturday: () => { startKit?.session.close(); setBookOpen(true) },
    clear: () => { setProbe(null); setPlantInfo(null); setRoofPick(null) },
  }

  /** What two ideas side by side (relief/ideas) ask of the page. */
  const walkActs: WalkActs = {
    sight: () => {
      const eye = controller.current?.sharedView()
      return eye ? {
        view: eye, year: Math.round(growth.target), season: season.season, today: projectOn && sceneViewRef.current === 'existing',
        sun: sun.mode === 'instant' ? { date: sun.date === 'today' ? SUN_DAY_OF[season.season] : sun.date, minutes: Math.round(sun.minutes) } : null,
      } : null
    },
    dress: (stop) => {
      if (projectOn && (stop.today ? 'existing' : 'project') !== sceneViewRef.current) chooseSceneView(stop.today ? 'existing' : 'project')
      if (!stop.today) growth.set(stop.year)
      if (stop.sun) updateSun({ mode: 'instant', ...stop.sun }, false)
      else if (sun.mode !== 'off') updateSun({ mode: 'off' })
      season.setSeason(stop.season)
    },
    show: (today) => chooseSceneView(today ? 'existing' : 'project'),
    heights: () => controller.current?.view.exaggeration ?? 1,
  }

  const ideaActs: IdeaActs = {
    reload: () => new Promise((resolve) => reloadLand([], resolve)),
    noon: (date) => {
      const c = controller.current
      if (!c || !date) return updateSun({ mode: 'off' })
      const { min, max } = c.sunWindow(date)
      updateSun({ mode: 'instant', date, minutes: Math.round((min + max) / 2) })
    },
    keepSky: () => {
      const [light, leaves, year] = [sun, season.season, growth.target]
      return () => { updateSun(light, false); season.setSeason(leaves); growth.set(year) }
    },
    clear: () => {
      askStudio(null)
      putToolsDown()
      if (nightOn) setNightOn(false)
      setDayRunning(false)
      resetRain()
      setProbe(null)
      setPlantInfo(null)
      setRoofPick(null)
      if (sceneViewRef.current === 'existing') chooseSceneView('project')
      if (view && (!view.features || view.base === 'blocks')) updateView({ features: true, ...(view.base === 'blocks' ? { base: 'ortho' as const } : {}) })
    },
  }

  /** The same shower, with or without the works: from its first drop. */
  async function replayRain(dig: boolean) {
    const c = controller.current
    if (!c) return
    setRainState((current) => ({ ...current, dig }))
    setPlaying(false)
    await c.setDig(dig)
    c.resetRain()
    c.play()
    setPlaying(c.playing)
  }

  const gain = stats?.comparison?.gain ?? null
  useEffect(() => { if (gain != null && gain > 0) setKept(gain) }, [gain])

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

  /** `dress`: false when the season was chosen first, and the sun follows it. */
  function updateSun(patch: Partial<{ mode: SunMode; date: SunDate; minutes: number }>, dress = true) {
    const next = { ...sun, ...patch }
    if (patch.date && controller.current) {
      const window = controller.current.sunWindow(patch.date)
      next.minutes = Math.min(window.max, Math.max(window.min, next.minutes))
      // The trees dress for the sun's day, so their shade and their leaves agree.
      if (dress) season.setSeason(seasonOfMonth(controller.current.sunLeafMonth(patch.date)))
    }
    if (patch.mode && patch.mode !== 'off') {
      setSunMode(patch.mode)
      // One sky at a time.
      setNightOn(false)
    }
    if (patch.mode && patch.mode !== 'instant') setDayRunning(false)
    setSunState(next)
    if (patch.minutes !== undefined && !patch.mode && !patch.date) void applyMinutes(next.minutes)
    else void controller.current?.setSun(next)
  }

  // ---- Cold air, under a clear moonlit sky.
  useEffect(() => {
    const c = controller.current
    if (!ready || !c) return
    c.setColdAir(nightOn, nivaSettings.night)
    if (nightOn) setColdPeak(c.coldPeak())
    else setNightRunning(false)
    // The Niva's night setting is only read when the cold night ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nightOn, ready])

  const seasonNow = seasonOfMonth(new Date().getMonth() + 1)

  /** The sun of the season shown, at the hour left. */
  function lightSun() {
    const date = sunDayOfSeason(season.season, sun.date, seasonNow)
    updateSun({ mode: sunMode, ...(date !== sun.date ? { date } : {}) }, false)
  }

  function lightNight() {
    if (sun.mode !== 'off') updateSun({ mode: 'off' })
    setNightOn(true)
  }

  /** Opening « Soleil » or « Nuit » shows it; rain waits for its button. */
  function openTab(next: PanelTab) {
    setTab(next)
    setPanelOpen(true)
    if (phone) setStudioRequest(null)
    if (tab === next && panelOpen) return
    if (next === 'sun' && sun.mode === 'off') lightSun()
    if (next === 'night' && !nightOn) lightNight()
  }

  /** The season under the years: the sun of the scene takes its path. */
  function chooseSeason(next: Season) {
    season.setSeason(next)
    if (sun.mode === 'off') return
    const date = sunDayOfSeason(next, sun.date, seasonNow)
    if (date !== sun.date) updateSun({ date }, false)
  }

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

  function parkNiva() {
    if (nivaActive) controller.current?.toggleNiva()
  }

  /** The car put away, one is back above the whole place. */
  function leaveNiva() {
    const driving = niva.mode === 'driving'
    parkNiva()
    if (driving) controller.current?.resetView()
  }

  // Standing in the scene, one looks at the scene: the panel folds, and comes back after.
  const exploring = walk !== 'off' || nivaActive
  // On a phone the open sheet covers the lower half: the terrain moves up above it.
  const lift = phone && panelOpen && !exploring ? 0.2 : 0
  useEffect(() => { controller.current?.setLift(lift) }, [lift, ready, landed])
  // One draws on a bare land: where water runs is for later, and a first relief does not know it.
  const { axes = true, hollows = true } = view ?? {}
  useEffect(() => {
    const c = controller.current
    const water = { axes: axes && !starting, hollows: hollows && !starting }
    if (handAsked && ready && c && (c.view.axes !== water.axes || c.view.hollows !== water.hollows)) c.setOverlay(water)
  }, [handAsked, starting, axes, hollows, ready, landed])
  const panelBefore = useRef(false)
  useEffect(() => {
    if (exploring) {
      panelBefore.current = panelOpen
      setPanelOpen(false)
      setStudioRequest(null)
    } else if (panelBefore.current && !isCompact()) {
      setPanelOpen(true)
    }
    // Only when one goes in or out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exploring])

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

  /** The element of the map under the pointer: a plant, a building, then what is drawn on the ground. */
  function elementUnder(event: { clientX: number; clientY: number; pointerType?: string }): number | null {
    const c = controller.current
    const plant = c?.plantAt(event)
    if (hasSheet(plant?.sheetId ?? null)) return plant?.sheetId ?? null
    const building = c?.buildingAt(event)
    const drawnId = building?.featureId ?? building?.drawnId ?? null
    if (hasSheet(drawnId)) return drawnId
    const under = c?.elementsAt(event)
    return under?.near[0] ?? surfaceToOpen(under?.around ?? [], featureList.current)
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
    // « Regarde ici »: the click shows this spot to the others.
    if (isLooking()) {
      const spot = controller.current?.groundPoint(event)
      if (spot) lookAtPoint([spot.lng, spot.lat])
      return
    }
    if (studio.current?.drawing()) {
      studio.current.click(event)
      return
    }
    // The first hour: the ground one touches says what it is, and nothing else opens.
    if (starting) {
      setProbe(await controller.current?.probe(event) ?? null)
      return
    }
    // The notebook is open: what one touches is a work to find on its page.
    if (bookOpen) {
      fieldDay.current?.touched(elementUnder(event))
      return
    }
    // Tracing a work: the click is the tool's, before plants and buildings.
    if (controller.current?.waterKind && !waterSaving) {
      const answer = controller.current.waterClick(event)
      if (answer) setWaterSketch({ ...answer.sketch })
      if (answer?.work) void saveWork(answer.work)
      return
    }
    if (plantToolRef.current) {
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
    // The variant laid over the one shown: what one picks on it goes to its card.
    const theirs = comparing && !walking ? controller.current?.comparedAt(event) ?? null : null
    if (theirs != null) {
      pickCompared(theirs)
      return
    }
    // Shift+click picks several, as on the map.
    if (event.shiftKey && canEdit && !walking && !presenting) {
      const id = elementUnder(event)
      const open = studioRequest?.step === 'sheet' ? studioRequest.id : null
      if (id != null) askStudio({ step: 'group', ids: toggled([], id, open), lasso: false })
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
    const planned = drawnMode === 'project' && canBePlanned(layer, work.kind)
    try {
      const saved = await api<MapFeature & { rainCheck?: { taskId: number; title: string } | null }>(`/maps/${map.id}/features`, {
        method: 'POST',
        body: {
          feature: {
            layer, kind: work.kind, geometry: work.geometry, ...(planned && variantId != null ? { variant_id: variantId } : {}),
            properties: { ...properties, ...(planned ? { planned: true } : {}), ...(work.level != null ? { contour_level_m: Math.round(work.level * 100) / 100 } : {}), traced_in: '3d' },
          },
        },
      })
      const { rainCheck = null, ...feature } = saved
      c.setWaterTool(null)
      setWaterKind(null)
      setWaterSketch(null)
      setWaterResult({ feature, kind: work.kind, catchment: work.kind === 'mound' ? null : 'loading', rainCheck })
      upsertElements([feature])
      studio.current?.created(feature)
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
      studio.current?.removed(result.feature)
      keepElements(known.current.filter((f) => f.properties.id !== id))
      controller.current?.setFeatures(shownOf(featureList.current))
      setDesignCount((count) => Math.max(0, count - 1))
      startWater(result.kind)
    } catch {
      toast(t('relief.water_tool.undo_failed'), { tone: 'error' })
    }
  }

  // The work of the card taken back with ⌘Z, or by a teammate: so is its card.
  const workGone = waterResult != null && !elements.some((f) => f.properties.id === waterResult.feature.properties.id)
  useEffect(() => { if (workGone) closeWater() }, [workGone])

  /** Rain on the work just traced: the rain tab, and the shower starts (or pauses). */
  function rainOnWork() {
    openTab('rain')
    if (!rain.dig) updateRain({ dig: true })
    togglePlay()
    if (phone) setPanelOpen(false)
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
        keepElements(known.current.filter((f) => f.properties.id !== hit))
      } else if (point) {
        const saved = await api<MapFeature>(`/maps/${map.id}/features`, {
          method: 'POST',
          body: { feature: { layer: 'notes', kind: 'scale_figure', geometry: { type: 'Point', coordinates: [point.lng, point.lat] }, properties: { figure: figureRef.current.kind } } },
        })
        keepElements([...known.current, saved])
      }
      c.setFeatures(shownOf(featureList.current))
    } catch {
      toast(t('relief.page.view.figures_failed'), { tone: 'error' })
    } finally {
      saving.current = false
    }
  }

  function chooseFigure(kind: FigureKind) {
    // The silhouettes stand with the map's elements.
    if (view && !view.features) updateView({ features: true })
    setFigure(kind)
    setFigurePlacing(true)
    // On a phone the sheet would hide the ground to touch.
    if (phone) setStudioRequest(null)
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

  /** Other elements and plants stand in the 3D: another variant, the land today. */
  function redrawScene() {
    const c = controller.current
    if (!c) return
    c.setFeatures(shownOf(featureList.current))
    growPlants(growingPlants)
    setDesignCount(c.designs.length + c.strips.length + c.tanks.length)
    setPlantInfo(null)
  }

  // Another variant chosen (here, in its panel, by the sheet of an element): the 3D shows it.
  useEffect(() => {
    if (!ready || drawnVariant.current === variantId) return
    drawnVariant.current = variantId
    redrawScene()
    const here = new Set(shownOf(featureList.current).map((f) => (f.properties as { id?: number } | null)?.id))
    setStudioRequest((current) => {
      if (current?.step === 'sheet' && !here.has(current.id)) return null
      if (current?.step === 'group') return { ...current, ids: current.ids.filter((id) => here.has(id)) }
      return current
    })
    // The functions read refs and the plants of this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variantId, ready])

  // The land today or the project: its elements and plants take the place of the others.
  function chooseSceneView(next: SceneView) {
    setSceneView(next)
    sceneViewRef.current = next
    if (!ready) return
    redrawScene()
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
    if (hasVariants) showVariant(variants.some((v) => v.id === relief.variantId) ? relief.variantId ?? null : null)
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
    setNightOn(relief.tab === 'night' || relief.night != null)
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
    applyRelief({ ...step.view.relief, variantId: step.view.relief.variantId ?? step.view.variantId })
    markApplied()
    // The request is what counts; the setters read the latest state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presentationToken, presentationRestore, ready, map.id])

  /** The 3D as it is shown now: a presentation step keeps it, and so does a reload. */
  function reliefView(view: ViewState, camera: ReturnType<ReliefController['cameraView']>): ReliefView {
    const relief: ReliefView = { ...(camera ?? {}), base: view.base, exaggeration: view.exaggeration, tab }
    if (view.base === 'drone' && view.droneViewId != null) relief.droneViewId = view.droneViewId
    if (sun.mode !== 'off') relief.sun = { ...sun, minutes: Math.round(sun.minutes) }
    if (nightOn) relief.night = Math.round(coldNight * NIGHT_STEPS) / NIGHT_STEPS
    if (plantCount > 0) relief.year = Math.round(growth.target)
    if (projectOn && sceneView === 'existing') relief.existing = true
    if (variantId != null) relief.variantId = variantId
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
  // The first relief has a view of its own: its ground is not the same.
  const reloadKey = provisional ? `relief-first:${map.id}` : `relief:${map.id}`
  useEffect(() => {
    keptRelief.current = readReloadView<ReliefView>(reloadKey)
    return keepViewForReload(reloadKey, () => looking.current())
  }, [reloadKey])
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

  // ---- What the panel and the scene around it show.
  const phase = rainPhase(stats, playing)
  const live = { view: false, rain: phase !== 'idle', sun: sun.mode !== 'off', night: nightOn }
  const seasonName = t(`relief_panel.in_season.${season.season}`)
  const plantsAt = t('relief_panel.plants.at', { year: growth.target, season: seasonName })
  const drawn = useMemo(() => kindsDrawn(shownOf(elements).filter((feature) => feature.properties?.status !== 'draft'), NOT_DRAWN), [elements, sceneView, variantId, shownOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const arc = useMemo(() => {
    const c = controller.current
    return ready && c ? sunPath(c.sunDayStart(sun.date), c.location, sunWindow) : null
  }, [ready, sun.date, sunWindow])
  const firstHeights = useRef<number | null>(null)
  if (ready && firstHeights.current == null) firstHeights.current = controller.current?.view.exaggeration ?? null

  const chips: SceneChip[] = []
  if (phase !== 'idle') {
    chips.push({
      key: 'rain', close: t('relief_panel.rain.stop'), onOpen: () => openTab('rain'), onClose: resetRain,
      label: phase === 'after' ? t('relief_panel.chips.rain_after', { rain: rainName(rain.intensity) })
        : t(`relief_panel.chips.rain_${phase}`, { duration: formatMinutes(rain.duration) }),
    })
  }
  if (sun.mode !== 'off') {
    chips.push({
      key: 'sun', close: t('relief_panel.chips.sun_off'), onOpen: () => openTab('sun'), onClose: () => updateSun({ mode: 'off' }),
      label: sun.mode === 'instant' ? t('relief_panel.chips.shadows', { time: formatClock(sun.minutes) })
        : t('relief_panel.chips.sun_hours', { day: t(`relief_panel.sun.days.${sun.date}`).toLowerCase() }),
    })
  }
  if (nightOn) {
    chips.push({
      key: 'night', close: t('relief_panel.chips.night_off'), onOpen: () => openTab('night'), onClose: () => setNightOn(false),
      label: t('relief_panel.chips.night', { time: formatClock(nightClock(coldNight)) }),
    })
  }
  if (view && walk === 'off' && firstHeights.current != null && view.exaggeration > firstHeights.current) {
    const first = firstHeights.current
    chips.push({
      key: 'heights', close: t('relief_panel.chips.heights_off'), onOpen: () => openTab('view'), onClose: () => updateView({ exaggeration: first }),
      label: t('relief_panel.chips.heights', { value: heightsLabel(view.exaggeration) }),
    })
  }
  if (view?.xray) {
    chips.push({ key: 'xray', close: t('relief_panel.chips.xray_off'), onOpen: () => openTab('view'), onClose: () => updateView({ xray: false }), label: t('relief.page.view.xray') })
  }

  function openAdd(page: AddPage = 'root') {
    askStudio({ step: 'choose', page })
    // Two open sheets would leave no scene between them.
    if (window.matchMedia('(max-width: 1099px)').matches) setPanelOpen(false)
  }

  const scenario = projectOn ? (
    <Segmented
      solid className="w-full" label={t('relief.page.view.scenario')} value={sceneView === 'existing' ? 'existing' : 'project'} onChange={chooseSceneView}
      options={(['existing', 'project'] as const).map((value) => ({ value, label: t(`relief.page.view.scenario_${value}`) }))}
    />
  ) : null

  const variantRow = projectOn && sceneView !== 'existing' && !presenting && ready ? (
    <VariantRow canEdit={canEdit} onManage={() => {
      askStudio({ step: 'variants' })
      if (window.matchMedia('(max-width: 1099px)').matches) setPanelOpen(false)
    }} />
  ) : null

  let content: ReactNode = <p className="py-2 text-sm text-loam-600">{loadingLabel}</p>
  let foot: ReactNode = null
  if (ready && view) {
    if (tab === 'view') {
      content = (
        <ViewTab
          view={view} update={updateView} onGround={chooseGround}
          aerialViews={aerialViews} droneStatus={droneStatus} terrain={terrain} zRange={zRange} landcoverClasses={landcoverClasses}
          previews={previews} dronePreview={dronePreview}
          buildings={buildings} roads={roads} onCars={(on) => controller.current?.setCars(on, on)}
          names={namesOn} onNames={chooseNames}
          drawn={drawn} plants={plantsView} plantCount={planted} plantsAt={plantsAt} patches={growingPlants.patches.length > 0} updatePlants={updatePlantsView}
        />
      )
    } else if (tab === 'rain') {
      content = (
        <RainTab
          rain={rain} playing={playing} stats={stats} update={updateRain}
          designs={designs} designCount={designCount} today={projectOn && sceneView === 'existing'} kept={kept}
          soilModel={soilModel} landcover={terrain.landcover} simCell={controller.current ? controller.current.cell * controller.current.simFactor : terrain.cellSizeM}
          particles={view.particles} onParticles={(particles) => updateView({ particles })}
          onEdit={resetRain} onReplay={(dig) => void replayRain(dig)}
          onTask={canEdit && !presenting ? () => void addTask({ title: t('relief_panel.rain.task_title') }) : undefined}
          onWork={canEdit && !presenting ? () => openAdd('water') : undefined}
        />
      )
      foot = <RainFoot rain={rain} playing={playing} stats={stats} update={updateRain} onStop={resetRain} onPlay={() => {
        togglePlay()
        // On a phone the sheet would hide the water.
        if (phone && phase === 'idle') setPanelOpen(false)
      }} />
    } else if (tab === 'sun') {
      content = (
        <SunTab
          sun={sun} lastMode={sunMode} info={sunInfo} window={sunWindow} arc={arc} update={updateSun} onLight={lightSun}
          surface={!!terrain.surface} plants={plantCount > 0 && plantsView.on} marginM={terrain.marginM} timezone={timezone}
        />
      )
      if ((sun.mode === 'off' ? sunMode : sun.mode) === 'instant') {
        foot = <PlayFoot running={dayRunning} play={t('relief.page.sun.play_day')} onToggle={() => { if (sun.mode === 'off') lightSun(); toggleDay() }} />
      }
    } else {
      content = (
        <NightTab
          on={nightOn} night={coldNight} peak={coldPeak} surface={!!terrain.surface} onLight={lightNight}
          onNight={(night) => { setNightRunning(false); if (!nightOn) lightNight(); updateColdNight(night) }}
        />
      )
      foot = <PlayFoot running={nightRunning} play={t('relief.page.night.play')} onToggle={() => { if (!nightOn) lightNight(); toggleNight() }} />
    }
  }

  // A new object each time what stands in the 3D changes: the names are read again.
  const namesYear = Math.round(growth.shown)
  const namesVersion = useMemo(() => ({ elements, growingPlants, namesYear, sceneView, variantId, plantsView, heights: view?.exaggeration, landed }), [elements, growingPlants, namesYear, sceneView, variantId, plantsView, view?.exaggeration, landed])

  function chooseNames(on: boolean) {
    setNamesOn(on)
    writeChoice(NAMES_KEY, on)
  }

  /** A plant by its species, unless someone named it; anything else by its name or its kind. */
  function nameOf(id: number): { text: string; own: boolean } | null {
    const feature = elements.find((f) => f.properties.id === id)
    if (!feature || feature.properties.kind === 'measure') return null
    const own = !!feature.properties.name?.trim()
    const plant = feature.properties.kind === 'plant' ? growingPlants.plants.find((p) => p.id === id) : null
    return { text: (own ? null : plant?.name) ?? featureName(feature), own }
  }

  /** What an element is, whatever the team calls it: for what a client will read. */
  function whatIs(id: number): string | null {
    const feature = elements.find((f) => f.properties.id === id)
    if (!feature) return null
    const plant = feature.properties.kind === 'plant' ? growingPlants.plants.find((p) => p.id === id) : null
    return plant?.name ?? t(`editor.kinds.${feature.properties.kind}`)
  }

  const shell: PanelShellProps = {
    mapId: map.id, mapName: map.name, tab, onTab: openTab, open: panelOpen, onOpen: setPanelOpen, live, scenario, variants: variantRow, touch, foot, children: content,
    sources: (
      <>
        {sourcesLabel && <p>{t('relief.page.sources', { sources: sourcesLabel })}</p>}
        <p>{t('relief.page.grid', { cell: formatNumber(terrain.cellSizeM, terrain.cellSizeM % 1 ? 1 : 0), margin: Math.round(terrain.marginM) })}</p>
        {terrain.fetchedAt && <p>{t('relief.page.fetched', { date: new Date(terrain.fetchedAt).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' }) })}</p>}
      </>
    ),
  }
  const inScene = walking || niva.mode === 'driving'
  const presence = usePresence()
  const withOthers = peopleOf(presence.peers, 'relief').length > 0
  const sheetOpen = !!studioRequest && !studioBusy
  const waterOpen = !!(waterKind || waterResult)
  const barShown = plantCount > 0 && plantsView.on && niva.mode !== 'driving' && !starting
  // The hand that draws has its place at the bottom left of the scene, on a tablet and up.
  const handOn = handAsked && ready && (!phone || starting) && !presenting
  const twoIdeas = half != null && handOn
  const bookShown = bookOpen && handOn
  const walkShown = walkOpen && handOn && !starting && !twoIdeas && !bookShown && !inScene
  const startShown = startMode != null && !bookShown && !presenting
  const handFree = !exploring && !studioBusy && !waterOpen && !plantTool && !figurePlacing && !comparing && studioRequest?.step !== 'group'
  // The scene between the panel and what stands on the right: chips, years and tools keep to it.
  const sceneLeft = presenting ? (presentSettings ? '25rem' : '0.75rem') : bookShown || starting ? (startFolded && startShown ? '0.75rem' : '26.75rem') : inScene ? '26rem' : panelOpen ? '25rem' : '5.75rem'
  const sceneRight = presenting ? '0.75rem' : sheetOpen ? '30.75rem' : waterOpen ? '31.75rem' : plantTool ? '33.75rem' : '7rem'
  const room = {
    '--scene-left': sceneLeft,
    '--scene-right': sceneRight,
    // The ink stands left of the years where both have room, above them where they do not.
    ...(handOn && handFree && !bookShown && !starting ? {
      '--bar-left': 'calc(var(--scene-left) + clamp(0rem, (100vw - var(--scene-left) - var(--scene-right) - 41rem) * 999, 13rem))',
      '--ink-up': barShown ? 'clamp(0rem, (41rem - 100vw + var(--scene-left) + var(--scene-right)) * 999, 8.5rem)' : '0rem',
    } : {}),
    '--credits-top': '4.25rem',
    '--credits-right': sheetOpen ? '24.5rem' : '0.5rem',
    '--dock-right': sheetOpen ? '24.5rem' : '0.75rem',
    '--card-right': presenting ? '0.75rem' : sheetOpen ? '30.75rem' : '7rem',
    // Above the years, themselves above the sources of the pictures.
    '--card-bottom': barShown ? '10rem' : '3rem',
    '--card-top': walkShown ? '10rem' : phone && !presenting && !starting ? '4.25rem' : '0.75rem',
    // With the walk laid out, the faces and the AI's slip stand under its buttons, on the right: the thread, its slips and « Aujourd'hui » keep the left.
    '--people-top': walkShown ? 'var(--walk-bottom, 10rem)' : '0.75rem',
    ...(walkShown ? { '--slip-left': 'auto', '--slip-right': 'var(--scene-right)' } : {}),
    '--slip-top': `calc(var(--people-top) + ${withOthers ? '3.75rem' : '0rem'})`,
  } as CSSProperties
  // The page's short messages lie above the years, above the ink where it stands over them, and above « Tu suis… ».
  const toastBottom = !barShown || (phone && (sheetOpen || waterOpen || plantTool || panelOpen)) ? null : [
    '10.25rem', ...(handOn && handFree && !bookShown ? [`clamp(0rem, (41rem - 100vw + ${sceneLeft} + ${sceneRight}) * 999, 4.5rem)`] : []), ...(presence.following ? ['3.75rem'] : []),
  ].join(' + ')
  useEffect(() => {
    if (!toastBottom) return
    document.documentElement.style.setProperty('--toast-bottom', `calc(${toastBottom})`)
    return () => { document.documentElement.style.removeProperty('--toast-bottom') }
  }, [toastBottom])

  return (
    <div data-relief-page="" data-ideas={twoIdeas ? '' : undefined} className="relative h-dvh w-full overflow-hidden bg-[#dfe9ee]" style={room}>
      {/* The land one works on, with the hand that draws on it: the whole page, or one half of it. */}
      <div className={twoIdeas ? 'idea-half idea-worked' : 'absolute inset-0'} data-half={twoIdeas ? half : undefined}>
        <div
          ref={container}
          className={clsx('absolute inset-0', (niva.mode === 'placing' || walk === 'placing' || waterKind || figurePlacing || plantTool) && 'cursor-crosshair', walking && 'cursor-grab active:cursor-grabbing')}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            pointer.current = null
            if (reshaping.current) studio.current?.up()
            reshaping.current = false
          }}
          onPointerMove={onPointerMove}
        />
        {handAsked && ready && (
          <Contained part="stroke_hand" card="bottom-3 left-(--scene-left)"><Suspense fallback={null}>
            <StrokeHand
              key={landed} ref={hand} mapId={map.id} controller={controller} surface={container} touch={touch}
              active={handOn && handFree && !bookShown && !pointing} project={drawnMode === 'project'} elements={elements} whose={whose} growing={growingPlants} growth={growth} today={Math.round(plantToday)}
              selectedId={studioRequest?.step === 'sheet' ? studioRequest.id : null}
              onTake={(ink) => {
                askStudio(null)
                putToolsDown()
                setProbe(null)
                setPlantInfo(null)
                setRoofPick(null)
                // What one draws is a project, not on the ground yet: « Aujourd'hui » would hide it.
                if (ink && drawnMode !== 'project') { setDrawMode('project'); chooseSceneView('project') }
              }}
              onMore={openAdd} onSheet={(id) => askStudio({ step: 'sheet', id })} onPlanted={reloadPlants}
              land={land!} onHolds={setInHandId} onHeld={() => { setPlantInfo(null); setProbe(null); setRoofPick(null) }}
              guest={startKit && startMode ? (lent) => <Suspense fallback={null}><StartGuest kit={startKit} lent={lent} controller={controller} /></Suspense> : undefined}
            />
          </Suspense></Contained>
        )}
      </div>
      {handAsked && <IdeasNews mapId={map.id} userId={userId} ideas={ideas} />}
      {handOn && !starting && !bookShown && (
        <Contained part="two_ideas" onFault={() => { setHalf(null); toast(t('relief.page.part_closed'), { tone: 'error' }) }}><Suspense fallback={null}>
          <Ideas
            key={`ideas-${landed}`} map={{ id: map.id, name: map.name }} controller={controller} hand={hand} land={land!} landOf={ideaLand} elements={elements} growing={growingPlants} growth={growth}
            today={Math.round(plantToday)} origin={growingPlants.origin} sun={sun} walking={walk === 'walking'} touch={touch}
            free={handFree && !inScene && !sheetOpen && !walkShown} half={half} onHalf={setHalf} acts={ideaActs} onFeatures={upsertElements}
          />
        </Suspense></Contained>
      )}
      {handAsked && ready && start && (
        <Contained part="first_hour" card="left-3 top-3"><Suspense fallback={null}>
          <StartBook
            map={map} start={start} history={journal!} begins={!!ground} first={ground?.first ?? null} onPlace={ground?.onPlace} onFirst={provisional != null} overview={overview}
            landed={landed} troubled={landTrouble} controller={controller} elements={elements} touch={touch} phone={phone}
            free={handFree && !inScene && !sheetOpen && !bookOpen && !presenting && !twoIdeas && !walkShown} sun={sunInfo} stats={stats} playing={playing} rain={rain} acts={startActs} onKit={setStartKit}
          />
        </Suspense></Contained>
      )}
      {handOn && !starting && !twoIdeas && (
        <Contained part="field_day" onFault={() => { setStakes(null); setBookOpen(false); toast(t('relief.page.part_closed'), { tone: 'error' }) }}><Suspense fallback={null}>
          <FieldDay
            key={`day-${landed}`} ref={fieldDay} map={{ id: map.id, name: map.name }} controller={controller} studio={studio} elements={elements} touch={touch} canEdit={canEdit}
            open={bookOpen} free={handFree && !inScene && !sheetOpen && !walkShown} first={stakes}
            onOpen={(open) => {
              setStakes(null)
              if (open) { askStudio(null); putToolsDown(); setProbe(null); setPlantInfo(null); setRoofPick(null) }
              setBookOpen(open)
            }}
            onToday={(today) => { if ((sceneViewRef.current === 'existing') !== today) chooseSceneView(today ? 'existing' : 'project') }}
            onFeatures={upsertElements}
          />
        </Suspense></Contained>
      )}

      {handOn && !starting && !twoIdeas && !bookShown && (
        <Contained part="client_walk" onFault={() => { setWalkOpen(false); toast(t('relief.page.part_closed'), { tone: 'error' }) }}><Suspense fallback={null}>
          <Walk
            map={{ id: map.id, name: map.name }} controller={controller} land={land!} elements={elements} whatIs={whatIs} project={projectOn} aside={variant != null && !variant.retained} acts={walkActs}
            open={walkShown} free={handFree && !inScene && !sheetOpen}
            onOpen={(open) => { if (open && window.matchMedia('(max-width: 1299px)').matches) setPanelOpen(false); setWalkOpen(open) }}
          />
        </Suspense></Contained>
      )}

      {ready && !twoIdeas && (
        <ReliefPresence
          mapId={map.id} controller={controller} scene={container} version={namesVersion} hidden={presenting}
          selectedId={studioRequest?.step === 'sheet' ? studioRequest.id : inHandId} nameOf={(id) => nameOf(id)?.text ?? null}
          menuAlign={walkShown ? 'right' : 'left'}
          together={handAsked ? { moment: { year: Math.round(growth.target), season: season.season }, goTo: (moment) => { growth.set(moment.year); if (moment.season !== season.season) season.setSeason(moment.season) } } : null}
          className={clsx('absolute left-2 top-26 rounded-full bg-paper px-2 py-1 shadow-md ring-1 ring-loam-200 empty:hidden sm:top-(--people-top)', walkShown ? 'z-[19] sm:left-auto sm:right-(--scene-right)' : 'z-20 sm:left-(--scene-left)')}
        />
      )}
      {ready && namesOn && !twoIdeas && <NamesLayer controller={controller} nameOf={nameOf} version={namesVersion} />}

      {loadingLabel && !provisional && (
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
          tab={tab !== 'rain' && nightOn ? 'night' : tab}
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
          status={nightOn && tab !== 'rain' ? nightStatus(coldNight, coldPeak) : null}
          settingsOpen={presentSettings}
          onSettings={() => {
            setPresentSettings((open) => !open)
            setPanelOpen(true)
          }}
          className={clsx(
            'absolute inset-x-3 sm:left-(--scene-left) sm:right-(--scene-right) sm:mx-auto sm:max-w-[32rem]',
            plantCount > 0 && plantsView.on && niva.mode !== 'driving'
              ? 'bottom-[calc(8.5rem+env(safe-area-inset-bottom))] sm:bottom-40'
              : 'bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:bottom-3',
            // On a phone the settings open as a bottom sheet: the bar goes up.
            presentSettings && 'max-sm:bottom-auto max-sm:top-26',
          )}
        />
      )}
      {!presenting && presentationStep && ready && (
        <div className="absolute inset-x-0 top-3 z-30 flex flex-col items-center gap-2 px-3 sm:left-(--scene-left) sm:right-(--scene-right)">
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
      {starting ? null : phone
        ? (!presenting || presentSettings) && !inScene && <PanelPhone {...shell} bars={!presenting} open={panelOpen && !sheetOpen} onAdd={canEdit && ready ? () => openAdd() : undefined} />
        : <PanelCard {...shell} hidden={(presenting && !presentSettings) || bookShown || twoIdeas} />}

      {canEdit && <Clash desk={clash} openId={studioRequest?.step === 'sheet' ? studioRequest.id : null} elements={elements} />}
      {studioOn && (
        <div className="contents" onFocusCapture={(event) => clash.enters(event.target)} onBlurCapture={() => clash.leaves()}>
        <Suspense fallback={null}>
          <ElementStudio
            ref={studio}
            controller={controller}
            map={map}
            entitlements={mapEntitlements}
            canEdit={canEdit}
            touch={touch}
            features={elements}
            upsert={upsertFromSheet}
            remove={removeElements}
            replace={(list) => elementsChanged(list, list)}
            mode={drawnMode}
            setMode={(next) => { if (next !== drawnMode) { setDrawMode(next); chooseSceneView(next) } }}
            growing={growingPlants}
            onFifteenYears={() => growth.set(Math.min(GROWTH_YEARS, Math.round(plantToday) + 15))}
            request={studioRequest}
            onRequest={askStudio}
            onDrawing={putToolsDown}
            onBusy={setStudioBusy}
            pick={elementUnder}
            onSeveral={holdScene}
            onMovePlant={movePlant}
            onGround={() => { setStudioRequest(null); setProbe(groundUnder.current) }}
            onPlant={choosePlant}
            onPlantingChanged={() => reloadLand()}
            onWater={(kind) => { setFigurePlacing(false); startWater(kind) }}
            figure={figurePlacing ? figure : null}
            onFigure={chooseFigure}
            modeChosen={projectOn}
            history={journal}
            onStep={journal ? (direction) => hand.current?.step(direction) : undefined}
          />
        </Suspense>
        </div>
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
        <PlantingCard
          tool={plantTool}
          touch={touch}
          yearLabel={String(calendarYear(growingPlants.origin, growth.target))}
          stationReady={stationReady}
          last={lastPlanted && elements.some((f) => f.properties.id === lastPlanted.featureId) ? lastPlanted : null}
          onAnother={() => openAdd('plants')}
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
          note={provisional?.note}
          drains={!handAsked || !(provisional || start?.sourceM)}
        />
      )}

      {(terrain.attribution || buildings?.attribution || roads?.attribution || droneCredit) && (
        <p data-credits="" className="pointer-events-none absolute right-2 top-(--credits-top) z-10 rounded max-sm:left-2 bg-white/70 px-1.5 py-0.5 text-[0.65rem] text-loam-600 sm:top-auto sm:bottom-1 sm:right-(--credits-right)">
          {credits(terrain.attribution, view?.buildingsOn !== false ? buildings?.attribution : null, roads?.attribution, droneCredit)}
        </p>
      )}
      {ready && !twoIdeas && (
        <div className={clsx(
          'absolute right-3 z-10 flex flex-col items-end gap-2.5 sm:right-(--dock-right)',
          'top-26 sm:top-3',
          presenting && presentSettings && 'max-sm:hidden',
          // On a phone the settings and the sheets take the room.
          !presenting && ((panelOpen && !exploring) || sheetOpen || studioBusy || inScene) && 'max-sm:hidden',
        )}>
          {canEdit && !handOn && !presenting && !phone && !sheetOpen && (
            <Button
              size="lg" className={clsx('shadow-lg', (studioBusy || plantTool || waterOpen || exploring) && 'invisible')}
              onPointerEnter={() => void import('@/relief/elements/ElementStudio')}
              onClick={() => openAdd()}
            >
              <Plus className="h-5 w-5" aria-hidden />{t('relief_panel.add.title')}
            </Button>
          )}
          <Compass
            heading={compassHeading}
            wind={windPetals}
            onFaceNorth={() => controller.current?.faceNorth()}
            className="h-16 w-16 rounded-full focus-visible:outline-2 focus-visible:outline-prune-600 sm:mr-2 sm:h-17 sm:w-17"
          />
          {starting && (
            <div role="toolbar" aria-label={t('relief_panel.dock.label')} className="flex flex-col rounded-2xl bg-paper p-1 shadow-lg ring-1 ring-loam-200 sm:mr-2">
              <IconButton label={t('relief_panel.dock.reset')} className="size-[48px]!" onClick={() => controller.current?.resetView()}><LocateFixed /></IconButton>
              <IconButton label={t('relief_panel.dock.top')} className="size-[48px]!" onClick={() => controller.current?.topView()}><Plane className="-rotate-45" /></IconButton>
            </div>
          )}
          {!presenting && !starting && (
            <Dock
              walking={walk !== 'off'} driving={nivaActive}
              onReset={() => { parkNiva(); controller.current?.resetView() }} onTop={() => { parkNiva(); controller.current?.topView() }}
              onWalk={() => { putToolsDown(); dropGroup(); if (walk === 'off') { parkNiva(); controller.current?.toggleWalk() } }}
              onDrive={() => { putToolsDown(); dropGroup(); if (nivaActive) leaveNiva(); else controller.current?.toggleNiva() }}
              onGroup={canEdit && !handAsked ? () => { parkNiva(); askStudio({ step: 'group', ids: [], lasso: true }) } : undefined}
              onMeasure={() => { parkNiva(); askStudio({ step: 'measure' }) }}
            />
          )}
        </div>
      )}
      {/* In the first hour, the page of the notebook lights the sun and lets the rain fall, and puts them out. */}
      {ready && !presenting && !starting && !twoIdeas && (
        <SceneChips chips={chips} className={clsx(
          'left-2 right-24 sm:left-(--scene-left) sm:right-(--scene-right) sm:justify-center',
          presentationStep ? 'top-34 sm:top-16' : withOthers ? 'top-39 sm:top-3 sm:pl-60' : 'top-26 sm:top-3',
          studioBusy && 'sm:top-auto sm:bottom-40',
        )} />
      )}
      {inScene && !presenting && !twoIdeas && (
        <ExploreCard
          niva={niva.mode === 'driving' ? niva : null} settings={nivaSettings} onSettings={updateNiva} touch={touch}
          onLeave={() => (niva.mode === 'driving' ? leaveNiva() : controller.current?.stopWalk())}
          onMove={() => (niva.mode === 'driving' ? controller.current?.moveNiva() : controller.current?.moveWalker())}
          className={panelOpen ? 'left-[25rem] top-3' : 'left-[5.25rem] top-3'}
        />
      )}
      {niva.mode === 'driving' && touch && <NivaPad onKey={(key, down) => controller.current?.setNivaKey(key, down)} />}
      {ready && barShown && !bookShown && !twoIdeas && (
        <GrowthBar
          year={growth.target}
          shown={growth.shown}
          playing={growth.playing}
          today={plantToday}
          origin={growingPlants.origin}
          onYear={growth.set}
          onToggle={growth.toggle}
          season={season.season}
          onSeason={chooseSeason}
          compact={phone && !presenting}
          className={clsx(
            'absolute sm:bottom-8 sm:left-(--bar-left,var(--scene-left)) sm:right-(--scene-right) sm:mx-auto sm:max-w-[34rem]', handOn && 'stroke-keeps',
            presenting ? clsx('inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))]', presentSettings && 'max-sm:hidden')
              : inScene ? 'inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))]'
                : sheetOpen || waterOpen || plantTool ? 'max-sm:hidden'
                  : panelOpen ? 'inset-x-2 bottom-[calc(46dvh+5.25rem+env(safe-area-inset-bottom))]' : 'inset-x-2 bottom-[calc(5.25rem+env(safe-area-inset-bottom))]',
          )}
        />
      )}
      {walking && touch && <WalkPad onKey={(key, down) => controller.current?.setWalkKey(key, down)} />}
      {(walk === 'placing' || niva.mode === 'placing' || figurePlacing) && (
        <PlacingPill
          action={t(figurePlacing ? 'relief_panel.placing.done' : 'relief_panel.placing.cancel')}
          onStop={() => (figurePlacing ? setFigurePlacing(false) : walk === 'placing' ? controller.current?.stopWalk() : controller.current?.cancelPlacing())}
          className={clsx('inset-x-0 sm:left-(--scene-left) sm:right-(--scene-right)', barShown ? 'bottom-[calc(10rem+env(safe-area-inset-bottom))] sm:bottom-40' : 'bottom-[calc(5.5rem+env(safe-area-inset-bottom))] sm:bottom-6')}
        >
          {t(`relief_panel.placing.${figurePlacing ? 'figure' : walk === 'placing' ? 'walk' : 'drive'}${touch ? '_touch' : ''}`)}
        </PlacingPill>
      )}
    </div>
  )
}

// ---- Probe ----------------------------------------------------------------------

function ProbeCard({ probe, sunTime, coldTime, surfaces, onSheet, onClose, note, drains = true }: {
  probe: ProbeInfo
  /** What is to be said of these measures: they come from the first relief. */
  note?: string
  /** The relief is fine enough to say how much ground drains here. */
  drains?: boolean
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
  if (drains) lines.push(<p key="drained">{t('relief.page.probe.drained', { area: formatSurface(probe.drained) })}</p>)
  if (probe.hollow > 0.05) lines.push(<p key="hollow">{t('relief.page.probe.hollow', { depth: formatDepth(probe.hollow) })}</p>)
  if (probe.water) {
    lines.push(<p key="water">{probe.water.speed > 0.01
      ? t('relief.page.probe.water_speed', { depth: formatDepth(probe.water.depth), speed: formatNumber(probe.water.speed, 2) })
      : t('relief.page.probe.water', { depth: formatDepth(probe.water.depth) })}</p>)
  }
  return (
    <div
      className={clsx(
        'absolute z-30 space-y-0.5 rounded-xl border border-loam-200 bg-white/95 p-3 pr-9 text-sm leading-snug text-loam-600 shadow-lg backdrop-blur',
        'inset-x-3 top-(--card-top,0.75rem) sm:inset-x-auto sm:bottom-(--card-bottom,7rem) sm:right-(--card-right,0.75rem) sm:top-auto sm:max-w-xs',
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
      {note && <p className="font-semibold text-loam-800">{note}</p>}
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

/** Flowers and fruits on the 3D crowns: remembered per browser, so a sober view stays sober for the next meeting. */
const PLANT_DOTS_KEY = 'relief.plant_dots'
/** The plants near the eye with their branches and leaves: an old computer keeps its choice. */
const PLANT_DETAIL_KEY = 'relief.plant_detail'
/** Names over the relief: off until one asks for them. */
const NAMES_KEY = 'relief.names'
function readNames(): boolean {
  try { return window.localStorage.getItem(NAMES_KEY) === 'on' } catch { return false }
}
function readChoice(key: string): boolean {
  try { return window.localStorage.getItem(key) !== 'off' } catch { return true }
}
function writeChoice(key: string, on: boolean) {
  try { window.localStorage.setItem(key, on ? 'on' : 'off') } catch { /* private mode: not remembered */ }
}
