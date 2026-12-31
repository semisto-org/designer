// Ported from Claudy (MIT, © 2022-2023 Fondation Les 4 Sources) — the
// orchestration of Claudy's `map_relief_controller.js` (Stimulus), rewritten
// as a framework-free class the React page drives, with the "blocks" view
// and the Niva to drive on the relief. Real measured rain (Open-Meteo,
// non-commercial) and the designs traced in 3D are left out: in Designer the
// designs are the map's own features.
//
// The terrain arrives as binary rasters, the three.js scene loads with a
// dynamic `import()`, then everything is computed in the browser: flow axes
// and depressions once (~0.5 s for a million cells), station indices on
// demand (~1 s), the rain step by step while it runs, the shade at an
// instant (~30 ms) or the sun hours of a day (~1-3 s).

import type { Geometry } from 'geojson'
import { layRoads, type Road, type RoadsResponse } from './roads.ts'
import { Traffic } from './traffic.ts'
import { buildingLayer, drawnBuildings, mergeBuildings, modelBuildings, sharesPlace, sunlitSurface, type BuildingData, type BuildingLayer, type BuildingsResponse, type BuildingVolume } from './buildings.ts'
import { CANOPY_MAX, CANOPY_RAMP, FROST_RAMP, HYPSOMETRY, SUN_RAMP, WETNESS_RAMP, hexToRgb, ramp, type RGB } from './colors.ts'
import { applyDesigns, heightAt, type Design, type Footprint, type GridPoint } from './design.ts'
import { COMPACT_DETAIL_BUDGET, DETAIL_BUDGET, fineAt, refineGround, type FineGround } from './detail.ts'
import { polygonMask, toGrid, toLngLat, type GridMeta } from './grid.ts'
import { arrived, distanceAt, towards, zoomAt, type SharedView } from './sharedView.ts'
import { JuneLight } from './juneLight.ts'
import { crownShadow, needsSun, noonSun, plantFit, type PlantFit, type PlantNeeds } from './plantFit.ts'
import { changedFeatures, sameGrowing } from './unchanged.ts'
import { trulySuits } from './stroke/suits.ts'
import { coldAirField, coldLayer, type ColdAirField } from './coldAir.ts'
import { analyzeDrainage, decodeGrid, downsample, RainSimulation, type Drainage } from './hydro.ts'
import { designedSoil, joinNetwork, rainOnWorks, rainOptions, rainSoil, rainStep, stepNetwork, type RainGrid, type RainLand } from './rainRun.ts'
import { compareRain, deepestWater, rainFates, rainKept, rainWorks, waterSheets, workWater, type RainComparison, type RainWorks } from './rainWorks.ts'
import type { BlocksInput } from './blocks.ts'
import { createNivaState, stepNiva, type NivaMessage, type NivaState, type NivaTerrain } from './niva.ts'
import type { NivaLights } from './nivaModel.ts'
import { alreadyThere, givingWay, sameCells } from './standInPlace.ts'
import { GRAFT_FORMS, GROWTH_YEARS, calendarYear, crownShade, inLeaf, managedSize, monthOfDay, plantShade, scenePlants, sizeAt, yearsBetween, type GrowingPlantsData, type PlantStrata, type PlantTraining, type ScenePlant, type GraftForm, type RootstockVigor } from './growth.ts'
import { between, carried, enclosed, groundMeasure, linesOf, type GroundMeasure } from './arrange.ts'
import { drawOverlay, type OverlayFeature, type OverlayOptions } from './overlay.ts'
import { waterDesigns, type SoilEffect, type TankSummary } from './waterDesigns.ts'
import { WaterNetwork } from './waterNetwork.ts'
import { landcoverRoles } from './roles.ts'
import { ContourField, type CellPoint } from './contourTrace.ts'
import {
  circle, closestOnLine, densified, distanceToLine, DrawTool, EditTool, geometryOf, GRAB_PX, inside, measured, middleOf, pointsOf, shapeOf, TOUCH_GRAB_PX,
  type ShapeKind, type ShapeMeasure, type XY,
} from './shapeTool.ts'
import { isRounded, roundedGeometry, roundingLevel } from '../map/zones/zones.ts'
import { aspectColor, groundPreviews } from './panel/previews.ts'
import type { StrokeLand } from './stroke/land.ts'
import { distance as tapeBetween } from './fieldDay/geodesy.ts'
import { WaterTool, type WaterSketch, type WaterToolKind, type WaterTrace } from './waterTool.ts'
import type { CameraMode, CarriedAlong, ReliefScene, SceneGuest, WalkKey } from './scene.ts'
import { isBackground } from './elements/surfaces.ts'
import type { FlyKey } from './flyKeys.ts'
import { UNKNOWN_CLASS, type SoilState } from './soil.ts'
import {
  boxBlur, compassPoint, frostClass, frostRisk, slopeAspect, spreadAccumulation, wetnessClass, wetnessIndex,
  wetnessThresholdsFor, type Compass, type FrostClass, type WetnessClass,
} from './station.ts'
import { withoutSteps } from './steps.ts'
import { fenceRuns } from './fences.ts'
import { figureSpots } from './figures.ts'
import { fixtures, ribbons } from './fixtures.ts'
import { climbable, HOLDS_M, underfoot, type Underfoot } from './underfoot.ts'
import { onPontoon, pontoons, type Pontoon } from './pontoons.ts'
import type { SunLand } from './ideas/figures.ts'
import { daylightWindow, shadowMask, sunHours, sunPosition, zonedTime, type SunPosition } from './sun.ts'
import type { LandcoverClassData, SoilModel, TerrainGridData } from '@/types/relief'
import type { AerialView } from '@/types/drone'
import { DroneGround, type DroneStatus } from './droneGround.ts'

/** `ortho` the region's aerial photo, `drone` one of the map's drone views laid over it. */
export type BaseLayer = 'ortho' | 'drone' | 'altitude' | 'canopy' | 'aspect' | 'wetness' | 'frost' | 'landcover' | 'blocks'
export type SunMode = 'off' | 'instant' | 'day'
export type SunDate = 'winter' | 'equinox' | 'summer' | 'today'

export type LoadingStep = 'download' | 'drainage' | 'station' | 'designs' | 'blocks' | null

export type NivaKey = 'up' | 'down' | 'left' | 'right' | 'brake'

/** What the page shows of the Niva: idle, waiting for a click to set it down, or driving. */
export type NivaInfo =
  | { mode: 'off' | 'placing' }
  | { mode: 'driving'; speedKmh: number; pitchPct: number; rollPct: number; altitude: number; status: NivaMessage | null; warning: NivaMessage | null }

export type RainSettings = {
  intensity: number
  duration: number
  soilState: SoilState
  /** Simulated steps per frame, ×2. */
  speed: number
  /** Dig the map's ponds and swales into the terrain. */
  dig: boolean
}

export type RainStats = {
  time: number
  raining: boolean
  intensity: number
  rained: number
  infiltrated: number
  outflow: number
  stored: number
  deepest: number
  /** Share of the terrain (inside the boundary) whose soil is full, or null without a reserve. */
  saturated: number | null
  /** Water of this rain on the terrain inside the boundary and in its tanks (m³). */
  kept: number
  comparison: RainComparison | null
}

export type SunInfo =
  | { mode: 'off' }
  | { mode: 'instant'; altitude: number; azimuth: Compass; shadedShare: number; set: boolean }
  | { mode: 'day'; computing: number | null; daylight: number | null }

export type ProbeInfo = {
  altitude: number
  slopePct: number
  aspect: Compass
  wetness: WetnessClass
  frost: FrostClass
  landcover: { label: string; rate: number; storage: number } | null
  above: number | null
  sun: { hours: number; daylight: number } | { inSun: boolean } | null
  /** The land whose water runs through each metre of width here (m²), spread over the slope as it runs. */
  drained: number
  hollow: number
  water: { depth: number; speed: number } | null
  /** Shown while the cold air is: the layer's thickness (m) and whether air runs down here. */
  cold: { depth: number; flowing: boolean } | null
}

/** On foot: off, waiting for a click to stand there, or walking. */
export type WalkMode = 'off' | 'placing' | 'walking'

/** What the page says of a plant touched in 3D, at the year shown. */
export type PlantInfo = {
  name: string | null
  latinName: string | null
  strata: PlantStrata
  /** The plant point's number and own name, or the patch's name. */
  number: string | number | null
  ownName: string | null
  patchName: string | null
  year: number
  /** The calendar year of `year`, and whether the plant is really in the ground or only in the design. */
  yearCalendar: number
  planted: boolean
  /** Years since it was planted at that year, or null when not planted yet. */
  age: number | null
  plantedYear: number
  /** In the ground since an unknown date. */
  longAgo: boolean
  height: number | null
  spread: number | null
  adultHeight: number
  adultSpread: number
  maturityYears: number
  /** Kept free, pollarded, coppiced or chopped and dropped: the adult size is then what it reaches between two cuts. */
  training: PlantTraining
  /** A support plant, and the year it gives way to the productive ones (null: it stays). */
  support: boolean
  givesWayIn: number | null
  /** A grafted fruit tree: its form, trunk (m), rootstock vigour and rootstock as drawn, or null. */
  graft: { form: GraftForm | null; trunk: number; vigor: RootstockVigor; rootstock: string | null } | null
  indicative: boolean
  /** The map feature of a plant point (null for a plant of a patch), to move or remove it in 3D. */
  featureId: number | null
  /** The element whose sheet describes it: the plant itself, or the patch or hedge it belongs to. */
  sheetId: number | null
  /** An AI's proposal waiting for a human, with its reason. */
  draft: boolean
  rationale: string | null
  /** A plant of a hedge, a windbreak or a hedge bank (its name in `patchName`). */
  hedge?: boolean
  /** A tree already on the land (« Arbre existant »). */
  existing: boolean
}


/** The plant carried by the pointer, where it would go and how well the spot suits it. */
export type CarryInfo = { lng: number; lat: number; fit: PlantFit }

/** Colours of the ring under a carried plant, by how well the spot suits it. */
const FIT_COLORS: Record<PlantFit['level'], string> = { good: '#6d7a00', fair: '#c97f05', poor: '#b01a19', unknown: '#726b9f' }

/** A work of the water design in the rain list; `roofArea` (m²) for a tank or a soakaway, the surfaces that fill it. */
export type DesignSummary = { id: number | string; kind: string; name: string | null; capacity: number; water: number; roofArea?: number; /** Full before the rain: a pond, a basin. */ full?: boolean }

type Station = { slope: Float32Array; aspect: Float32Array; wetness: Float32Array; frost: Float32Array; spread: Float32Array }

export type ControllerOptions = {
  container: HTMLElement
  terrain: TerrainGridData
  features: OverlayFeature[]
  boundary: Geometry | null
  landcoverClasses: Record<string, LandcoverClassData>
  soil: SoilModel
  location: [number, number] | null
  timezone: string
  /** The USDA hardiness zone of the place, when it is known. */
  hardinessZone?: number | null
  layerColors: Record<string, string>
  /** The building footprints (GET /maps/:id/relief/buildings), or null without a provider. */
  buildingsUrl: string | null
  /** The roads around (GET /maps/:id/relief/roads), or null without a provider. */
  roadsUrl: string | null
  /** The map's drone views, and the one to open on (none: the aerial photo). */
  droneViews?: AerialView[]
  droneViewId?: number | null
  onDrone?: (status: DroneStatus) => void
  /** Narrow screens get a coarser mesh. */
  compact: boolean
  onLoading?: (step: LoadingStep, progress?: number) => void
  onStats?: (stats: RainStats) => void
  onSun?: (info: SunInfo) => void
  onDesigns?: (designs: DesignSummary[]) => void
  onNiva?: (info: NivaInfo) => void
  onBuildings?: (info: BuildingsInfo) => void
  onRoads?: (info: RoadsInfo) => void
  /** The map's plants and their growth inputs (Relief::GrowingPlants), or null. */
  growingPlants?: GrowingPlantsData | null
  /** Strata colours of the map's legend, for « Couleurs des strates ». */
  strataColors?: Record<PlantStrata, string>
  /** The trees and hedges drawn as already there stand in place of their image in the surface model (standInPlace.ts). */
  standInPlace?: boolean
  /** What an AI proposes is drawn in pencil (relief/proposals). */
  draftsInPencil?: boolean
  onWalk?: (mode: WalkMode) => void
}

/** `count` and `measured` are OpenStreetMap's; `drawn` the map's own, `planned` of them still a project. */
/** A building clicked in the 3D view: drawn on the map (its card gives the roof) or read from OpenStreetMap. */
export type BuildingPick = {
  /** The map feature of a drawn building, null for an OpenStreetMap one. */
  featureId: number | null
  kind: string
  planned: boolean
  /** Its footprint, WGS84 (to draw it on the map when taking it over). */
  rings: Array<Array<[number, number]>>
  /** As shown: top and gutters above the ground, in metres, and the roof's shape. */
  height: number
  eaves: number
  roof: 'pitched' | 'hip' | 'shed' | 'flat'
  source: 'surface' | 'tags' | 'guess' | 'model'
  /** A building of the region's 3D model standing for one drawn on the map: that feature (its roof is set there). */
  drawnId: number | null
  /** A drawn building with its own roof, standing where the region's 3D model has one: it can go back to it. */
  overridesModel: boolean
}

export type BuildingsInfo = {
  count: number; measured: number; attribution: string | null; drawn: number; planned: number
  /** From the region's 3D model, with their measured roofs. */
  modelled: number
}

/** `traffic`: a car can cross the terrain; `cars`: they pass at the moment. */
export type RoadsInfo = { count: number; attribution: string | null; traffic: boolean; cars: boolean }

/** A point of the terrain under the pointer, on the full grid. */
export type GroundPoint = {
  /** Fractional column and row of the full grid. */
  col: number
  row: number
  /** Ground metres from the north-west corner: x east, y south. */
  x: number
  y: number
  lng: number
  lat: number
  /** Altitude of the ground shown (works dug), in metres. */
  altitude: number
}

/** A work traced in the 3D view, ready to be saved as a map feature. */
export type TracedWork = { kind: WaterToolKind; geometry: Geometry; level: number | null; lengthM: number | null; radiusM: number | null }

const SKETCH_COLORS: Record<WaterToolKind, string> = { swale: '#0e8fd6', pond: '#2b7bb9', mound: '#8b5e3c' }
const GUIDE_COLOR = '#ffffff'
/** Around the element whose sheet is open: the plum of the brand. */
const MARK_COLOR = '#5b5781'
/** The orange of a selection, as on the map (map/selection/SelectionOverlay.tsx). */
const GROUP_COLOR = '#c97b3d'

/** The id of an element one can pick with others, or null: AI drafts have their own review. */
function arrangeable(feature: OverlayFeature): number | null {
  const properties = feature.properties as { id?: unknown; status?: unknown } | null
  return typeof properties?.id === 'number' && properties.status !== 'draft' ? properties.id : null
}

/** The same for the hand that draws: it takes a proposal like anything else, to move it before deciding (relief/proposals). */
const numbered = (feature: OverlayFeature): number | null => {
  const { id } = (feature.properties ?? {}) as { id?: unknown }
  return typeof id === 'number' ? id : null
}

/** The element of the map a volume is drawn from (one just made has a number of its own, below zero). */
function elementOfBuilding({ id, drawnId }: { id: string; drawnId?: number | null }): number | null {
  return Number(/^drawn-(-?\d+)/.exec(id)?.[1]) || (drawnId ?? null)
}

/** The shape being drawn or changed in the 3D view, as its card shows it. */
export type ShapeState = ShapeMeasure & {
  /** A line as the ground goes: its length on the slope, and the height from its first point to its last. */
  ground: GroundMeasure | null
  mode: 'draw' | 'edit'
  shape: ShapeKind
  /** The whole of it is being carried. */
  whole: boolean
  points: number
  canUndo: boolean
  canFinish: boolean
  /** A point is picked, and the shape can do without it. */
  canRemove: boolean
}

/** Nearer than this (px), a point or a line is what one touches, before the surface it lies on. */
const TOUCHED_PX = 12
/** A tree this high (m) can carry a climber; a younger one would be smothered. */
const CARRIES_M = 5

/** Lines lying on the ground: read again each time what they follow changed (`setLines`). */
export type GroundLines = { of: () => XY[][]; color: string; width: number; opacity?: number; dashed?: boolean }
type ShapePointer = { clientX: number; clientY: number; pointerType?: string }
type ShapeSession = {
  tool: DrawTool | EditTool
  color: string
  /** The rings cut out of the surface being changed. */
  holes: XY[][]
  /** The first point as it was: what the holes follow when the whole is carried. */
  start: XY | null
  /** How softly the map rounds the bends of the element being changed (`rounded`), null when it does not. */
  rounding?: number | null
}

const AXIS_FRAME_BUDGET_MS = 11
const nextPaint = () => new Promise((resolve) => setTimeout(resolve, 30))

/** Hidden plants are no plants to the hand: always the same none, or it would read its verdicts again at every image. */
const NO_PLANTS: readonly ScenePlant[] = []

export class ReliefController {
  options: ControllerOptions
  meta: GridMeta
  scene: ReliefScene | null = null
  full: { heights: Float32Array; cols: number; rows: number } | null = null
  surface: Float32Array | null = null
  private buildingsData: BuildingData[] | null = null
  /** The footprints read from OpenStreetMap (without the drawn ones). */
  private mappedBuildings: BuildingData[] = []
  private modelled: BuildingData[] = []
  private buildings: BuildingLayer | null = null
  landcover: Uint8Array | null = null
  roles: Uint8Array | null = null
  ground: Float32Array | null = null
  drainage: Drainage | null = null
  station: Station | null = null
  designs: Design[] = []
  footprints: Footprint[] = []
  /** Grass strips: no earthworks, a soil that drinks more and slows the water. */
  strips: Array<{ id: number | string; ring: GridPoint[]; effect: SoilEffect }> = []
  /** The soil effect of a design, by id (hedge banks). */
  private designEffects = new Map<number | string, SoilEffect>()
  /** The tanks and the roofs that fill them: the rain on those roofs, kept up to their capacity. */
  tanks: TankSummary[] = []
  /** Roofs, tanks, pipes and soakaways: the water carried beside the relief (relief/waterNetwork.ts). */
  private network: WaterNetwork | null = null
  /** The simulation's rain total at the last network step (m³). */
  private lastRained = 0
  /** The works as the rain sees them: what each holds, beside the grid (relief/rainWorks.ts). Null until asked for again. */
  private works: RainWorks | null = null
  meshFactor = 1
  zRange: [number, number] = [0, 0]
  disposed = false

  view: OverlayOptions & { base: BaseLayer; droneViewId: number | null; exaggeration: number; contour: number; surfaceOn: boolean; buildingsOn: boolean; roadsOn: boolean; carsOn: boolean; particles: boolean; xray: boolean } = {
    base: 'ortho', droneViewId: null, exaggeration: 2.5, contour: 5, axes: true, hollows: true, features: true, surfaceOn: false, buildingsOn: true, roadsOn: true, carsOn: true, particles: true, xray: false,
  }
  rain: RainSettings = { intensity: 30, duration: 60, soilState: 'normal', speed: 4, dig: true }
  sun: { mode: SunMode; date: SunDate; minutes: number } = { mode: 'off', date: 'summer', minutes: 14 * 60 }

  /** Cold air at night: `night` from 0 (21:00) to 1 (dawn). */
  cold = { on: false, night: 0.6 }
  private coldField: ColdAirField | null = null
  private coldDepth: Float32Array | null = null
  simulation: RainSimulation | null = null
  baseline: RainSimulation | null = null
  playing = false
  private domainMask: ReturnType<typeof polygonMask> | null = null
  private lastStats = 0
  /** The drone view on the ground, and which one it is. */
  private drone: { id: number; ground: DroneGround } | null = null
  private droneCanvas: HTMLCanvasElement | null = null
  private textures: Partial<Record<BaseLayer, unknown>> = {}
  private tint: Uint8Array | null = null
  private maskBuffer: Uint8Array | null = null
  private baseMaskBuffer: Uint8Array | null = null
  private levelBuffer: Float32Array | null = null
  lastMask: Uint8Array | null = null
  dayHours: { key: string; hours: Float32Array; daylight: number } | null = null
  private sunAbort: AbortController | null = null
  private blocksBuilt: { ground: Float32Array; exaggeration: number; buildings: BuildingLayer | null; input: BlocksInput } | null = null
  private blocksTimer: ReturnType<typeof setTimeout> | null = null
  niva: NivaState | null = null
  nivaPlacing = false
  nivaLights: NivaLights = { low: false, bar: false }
  private nivaInput: Record<NivaKey, boolean> = { up: false, down: false, left: false, right: false, brake: false }
  private nivaTerrainCache: (NivaTerrain & { ground: Float32Array }) | null = null
  private lastNivaTick: number | null = null
  private lastNivaInfo = 0
  /** The map's plants on the grid, the year they are shown at and how. */
  plants: ScenePlant[] = []
  plantYear = 0
  plantsView = { on: true, strataColors: false, dots: true, detail: true }
  private plantAltitudes: Float32Array | null = null
  /** The plants raised onto the sun's heights, for the year (to a tenth) they were raised at. */
  private sunBaseCache: { surface: Float32Array; light: Float32Array; heights: Float32Array } | null = null
  private plantShadeCache: { base: ArrayLike<number>; altitudes: Float32Array; year: number; month: number; heights: Float32Array; cover: Uint8Array } | null = null
  private sunReplay: { frame: number; timer: ReturnType<typeof setTimeout> | null } = { frame: 0, timer: null }
  walkMode: WalkMode = 'off'
  /** « Tracer l'eau »: the tool in hand, and the smoothed heights its swales follow. */
  private waterTool: WaterTool | null = null
  private contourField: ContourField | null = null
  /** An outline laid on the terrain (the catchment of a work just traced). */
  private highlight: Geometry | null = null
  /** The ground around the works at a finer step, as drawn (detail.ts). */
  private fine: FineGround | null = null
  private designKey: [shape: string, ids: string] = ['', '']
  private walkExaggeration: number | null = null

  constructor(options: ControllerOptions) {
    // Nothing moves on its own on a phone, nor for someone who asked for calm.
    this.view.carsOn = !options.compact && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    this.options = options
    const t = options.terrain
    this.meta = { west: t.west, north: t.north, step: t.step, cols: t.cols, rows: t.rows, cellSizeM: t.cellSizeM }
    if (!t.files.texture) this.view.base = 'altitude'
    const views = options.droneViews ?? []
    this.view.droneViewId = views[0]?.id ?? null
    if (views.some((view) => view.id === options.droneViewId)) {
      this.view.base = 'drone'
      this.view.droneViewId = options.droneViewId!
    }
  }

  get cell() { return this.meta.cellSizeM }

  // ---- Loading ---------------------------------------------------------------

  async load(): Promise<void> {
    const { terrain, container } = this.options
    this.options.onLoading?.('download')
    // The buildings are asked for now, alongside the grids, and laid out
    // once the relief stands: their answer can take a while to come.
    const buildings = this.fetchBuildings()
    const fetchBinary = (url: string | null) => url
      ? fetch(url, { credentials: 'same-origin' }).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)
      : Promise.resolve(null)
    const [grid, surface, landcover, { ReliefScene }] = await Promise.all([
      fetchBinary(terrain.files.grid),
      fetchBinary(terrain.files.surface),
      fetchBinary(terrain.files.landcover),
      import('./scene.ts'),
    ])
    if (!grid) throw new Error('grid unavailable')
    const encoding = { cols: terrain.cols, rows: terrain.rows, zMin: terrain.zMin, zUnit: terrain.zUnit, nodata: terrain.nodata }
    const measured = decodeGrid(grid, encoding)
    // France: the staircase of the IGN's altimetry, back to the slope it samples.
    const heights = withoutSteps(measured, terrain.cols, terrain.rows)
    // Without a surface model, the shadows fall from the relief alone.
    this.surface = surface && terrain.surface ? decodeGrid(surface, { ...encoding, zMin: terrain.surface.zMin, zUnit: terrain.surface.zUnit }) : null
    // Trees and roofs keep their height above the ground.
    if (this.surface && heights !== measured) for (let i = 0; i < heights.length; i++) this.surface[i] += heights[i] - measured[i]
    this.landcover = landcover && landcover.byteLength === terrain.cols * terrain.rows ? new Uint8Array(landcover) : null
    this.roles = landcoverRoles(this.landcover, this.options.landcoverClasses)
    if (this.disposed) return

    let zMin = Infinity
    let zMax = -Infinity
    for (const z of heights) { if (z < zMin) zMin = z; if (z > zMax) zMax = z }
    this.full = { heights, cols: terrain.cols, rows: terrain.rows }
    this.zRange = [zMin, zMax]
    // A browser meshes ~1 M vertices comfortably, a phone a quarter of that.
    const budget = this.options.compact ? 250_000 : 1_100_000
    this.meshFactor = Math.max(1, Math.ceil(Math.sqrt((terrain.cols * terrain.rows) / budget)))
    const mesh = downsample(heights, terrain.cols, terrain.rows, this.meshFactor)
    this.view.exaggeration = this.defaultExaggeration()
    this.scene = new ReliefScene(container, {
      heights: mesh.heights, cols: mesh.cols, rows: mesh.rows, cellSize: this.cell * this.meshFactor,
      zBase: Math.floor(zMin) - 1, zMid: (zMin + zMax) / 2,
    })
    this.scene.setExaggeration(this.view.exaggeration)
    this.scene.setContourInterval(this.view.contour)
    this.scene.draftsInPencil = !!this.options.draftsInPencil
    this.scene.onFrame = () => this.tick()

    this.options.onLoading?.('drainage')
    await nextPaint()
    this.designs = this.designsFromFeatures()
    this.reshape({ keepMesh: !this.designs.length || !this.rain.dig })
    await this.applyBase()
    this.drawOverlay()
    this.setupPlants()
    this.options.onLoading?.(null)
    // The buildings drawn on the map stand at once: they must not wait on
    // OpenStreetMap, which can take tens of seconds to answer.
    this.layoutDrawnBuildings()
    void this.loadBuildings(buildings)
    // One question at a time to OpenStreetMap: the roads after the buildings.
    void buildings.then(() => this.loadRoads())
  }

  // ---- Another idea of the design, in the other half of the picture (relief/ideas) ---

  /** The controller of the land this one stands beside: its measures and its rain clock. */
  private host: ReliefController | null = null
  private guest: ReliefController | null = null

  /**
   * Stands beside `main`, in the other half of its picture. What was measured
   * of the land is shared, never read again; what this idea draws on it is
   * its own.
   */
  async loadBeside(main: ReliefController): Promise<void> {
    const { ReliefScene } = await import('./scene.ts')
    const { scene, full } = main
    if (this.disposed || main.disposed || !scene || !full) return
    this.host = main
    this.full = full
    for (const key of ['surface', 'landcover', 'roles', 'zRange', 'meshFactor', 'mappedBuildings', 'modelled', 'roads', 'roadsCredit', 'plantYear', 'plantMonth', 'walkExaggeration'] as const) (this as Record<string, unknown>)[key] = main[key]
    this.view = { ...main.view, carsOn: false }
    this.rain = { ...main.rain }
    this.cold = { ...main.cold }
    this.plantsView = { ...main.plantsView }
    const { ortho, landcover, canopy, altitude } = main.textures
    this.textures = { ortho, landcover, canopy, altitude }
    const mesh = downsample(full.heights, full.cols, full.rows, this.meshFactor)
    const [zMin, zMax] = this.zRange
    this.scene = new ReliefScene(this.options.container, {
      heights: mesh.heights, cols: mesh.cols, rows: mesh.rows, cellSize: this.cell * this.meshFactor,
      zBase: Math.floor(zMin) - 1, zMid: (zMin + zMax) / 2,
    }, scene)
    this.scene.veil(true)
    this.scene.setContourInterval(this.view.contour)
    this.scene.draftsInPencil = !!this.options.draftsInPencil
    this.scene.onFrame = () => this.tick()
    main.standBeside(this)
    await nextPaint()
    if (this.disposed) return
    const growing = this.options.growingPlants
    this.plants = growing ? scenePlants(this.meta, growing) : []
    this.buildingsData = mergeBuildings(this.mappedBuildings, drawnBuildings(this.options.features as never), this.modelled)
    this.designs = this.designsFromFeatures()
    // A few short tasks rather than a long one: the hand goes on in the other half meanwhile.
    const twin = this.shapeGround(main)
    await nextPaint()
    if (this.disposed) return
    this.givenWay = this.standingCells()
    if (this.view.surfaceOn || (this.designs.length && this.rain.dig)) this.applySurfaceHeights()
    await nextPaint()
    if (this.disposed) return
    this.drain(twin)
    await nextPaint()
    if (this.disposed) return
    await this.applyBase()
    this.drawOverlay()
    if (this.roads.length) {
      this.scene?.setRoads(this.roads)
      this.revealRoads()
    }
    if (this.view.xray) this.scene?.setXray(true)
    if (main.sun.mode !== 'off') await this.setSun({ ...main.sun })
    if (this.cold.on) this.setColdAir(true)
    this.scene?.veil(false)
  }

  /** The rain starts again on both, and no car passes while two lands are looked at. */
  private standBeside(guest: ReliefController | null) {
    this.guest = guest
    if (this.simulation) this.resetRain()
    this.revealRoads()
  }

  // ---- The map's plants, year after year -------------------------------------

  /** Today, in years after year 0 (the slider's starting point). */
  get plantToday(): number {
    const data = this.options.growingPlants
    return data ? Math.min(GROWTH_YEARS, Math.max(0, yearsBetween(data.origin, data.today))) : 0
  }

  private setupPlants() {
    const data = this.options.growingPlants
    if (!data || !this.scene) return
    this.plants = scenePlants(this.meta, data)
    if (!this.plants.length) return
    this.plantYear = Math.round(this.plantToday)
    this.layoutPlants()
    this.giveWay()
  }

  /** The cells whose mound gives way to a tree drawn there (options.standInPlace). */
  private givenWay: Uint8Array | null = null

  private standingCells(): Uint8Array | null {
    if (!this.options.standInPlace || !this.surface || !this.full) return null
    const { cols, rows } = this.full
    const there = this.plantsView.on ? alreadyThere(this.options.growingPlants, this.plants) : []
    return givingWay({ cols, rows, cell: this.cell }, there)
  }

  private giveWay() {
    if (!this.options.standInPlace || !this.surface || !this.full) return
    const cells = this.standingCells()
    if (sameCells(cells, this.givenWay)) return
    this.givenWay = cells
    if (this.view.surfaceOn) this.applySurfaceHeights()
  }

  /** The plants on the shown relief (redone when ponds and swales are dug). */
  private layoutPlants() {
    if (!this.scene || !this.plants.length) return
    const terrain = this.nivaTerrain()
    const altitudes = Float32Array.from(this.plants, (p) => terrain.height(p.x, p.y))
    this.plantAltitudes = altitudes
    this.scene.setPlants(this.plants, altitudes)
    this.scene.setPlantYear(this.plantYear)
    this.scene.showPlants(this.plantsView.on)
    this.scene.setPlantDots(this.plantsView.dots)
    this.scene.setPlantDetail(this.plantsView.detail)
    if (this.plantsView.strataColors && this.options.strataColors) this.scene.setPlantColors(this.options.strataColors)
    if (this.plantMonth != null) this.scene.setPlantMonth(this.plantMonth)
  }

  /** The month the plants are dressed for (1 = 1 January … 13 = 31 December); null: today's. */
  private plantMonth: number | null = null

  setPlantMonth(month: number) {
    this.plantMonth = month
    if (!this.scene) return
    this.scene.setPlantMonth(month)
    this.scene.loop.invalidate()
    this.replaySun()
  }

  setPlantYear(year: number) {
    this.plantYear = year
    this.scene?.setPlantYear(year)
    this.replaySun()
    // The rings of a group follow the crowns.
    if (this.group) this.drawGroup()
    this.redrawOutlines()
  }

  setPlantsOn(on: boolean) {
    this.plantsView.on = on
    this.scene?.showPlants(on)
    this.giveWay()
    this.replaySun()
  }

  /**
   * The heights the sun reads, with the plants of the year shown standing on
   * them (when shown), and the cells their crowns cover.
   */
  private sunSurface(): { heights: ArrayLike<number>; cover: Uint8Array | null; plantYear: number | null } {
    const full = this.full as NonNullable<typeof this.full>
    const base = this.sunBase(full.heights)
    const altitudes = this.plantAltitudes
    if (!this.plantsView.on || !this.plants.length || !altitudes) return { heights: base, cover: null, plantYear: null }
    const year = Math.round(this.plantYear * 10) / 10
    // The leaves as the trees are shown (what you see casts the shade),
    // else those of the sun's day: in December a deciduous tree is bare.
    const month = this.plantMonth ?? this.sunLeafMonth()
    const cached = this.plantShadeCache
    if (cached?.base === base && cached.altitudes === altitudes && cached.year === year && cached.month === month) {
      return { heights: cached.heights, cover: cached.cover, plantYear: year }
    }
    const { cols, rows } = this.meta
    // An AI's draft is not on the map yet: it casts no shade.
    const kept = this.plants.flatMap((plant, i) => (plant.draft ? [] : [i]))
    const { heights, cover } = kept.length === this.plants.length
      ? plantShade(base, cols, rows, this.cell, this.plants, altitudes, year, month)
      : plantShade(base, cols, rows, this.cell, kept.map((i) => this.plants[i]), Float32Array.from(kept, (i) => altitudes[i]), year, month)
    this.plantShadeCache = { base, altitudes, year, month, heights, cover }
    return { heights, cover, plantYear: year }
  }

  /**
   * How much of each plant's crown another's shadow covers at the sun's
   * instant (aligned with `this.plants`; drafts cast and take none).
   */
  private crownShadeAt(surface: ArrayLike<number>, year: number, sun: SunPosition): Float32Array | null {
    const altitudes = this.plantAltitudes
    if (!altitudes) return null
    const { cols, rows } = this.meta
    const month = this.plantMonth ?? this.sunLeafMonth()
    const kept = this.plants.flatMap((plant, i) => (plant.draft ? [] : [i]))
    const shade = crownShade(surface, cols, rows, this.cell, kept.map((i) => this.plants[i]), Float32Array.from(kept, (i) => altitudes[i]), year, month, sun)
    const out = new Float32Array(this.plants.length)
    kept.forEach((i, k) => { out[i] = shade[k] })
    return out
  }

  /**
   * The heights the sun reads before the plants: the surface model (trees
   * and roofs as they are), else the relief with the buildings' volumes. A
   * building drawn on the map, « En projet » above all, is not in the
   * surface model: its volume is raised on it, so its shadow counts. A
   * greenhouse lets the sun in, as in the picture (scene.ts).
   */
  private sunBase(heights: Float32Array): Float32Array {
    const buildings = this.buildings
    if (!this.surface) return buildings?.light ?? heights
    const drawn = buildings?.volumes.some((v) => v.id.startsWith('drawn-')) ? buildings : null
    if (!drawn) return this.surface
    const cached = this.sunBaseCache
    if (cached?.surface === this.surface && cached.light === drawn.light) return cached.heights
    const out = sunlitSurface(this.surface, heights, drawn)
    this.sunBaseCache = { surface: this.surface, light: drawn.light, heights: out }
    return out
  }

  /**
   * The plants changed (their year, shown or not): the shadows follow, at
   * each frame for the shadows of an instant, once the years settle for the
   * hours of a whole day.
   */
  private replaySun() {
    if (this.sun.mode === 'off' || !this.scene) return
    if (this.sun.mode === 'instant') {
      if (this.sunReplay.frame) return
      this.sunReplay.frame = requestAnimationFrame(() => {
        this.sunReplay.frame = 0
        if (!this.disposed) void this.renderSun()
      })
      return
    }
    if (this.sunReplay.timer) clearTimeout(this.sunReplay.timer)
    this.sunReplay.timer = setTimeout(() => {
      this.sunReplay.timer = null
      if (!this.disposed) void this.renderSun()
    }, 500)
  }

  /** Flowers and fruits on the crowns, or sober trees (for a client meeting). */
  /**
   * The plants near the eye drawn with their branches and leaves, or all in
   * simple shapes. Asked for again, they come back even on a machine that
   * had struggled with them.
   */
  setPlantDetail(on: boolean) {
    this.plantsView.detail = on
    this.scene?.setPlantDetail(on)
  }

  setPlantDots(on: boolean) {
    this.plantsView.dots = on
    this.scene?.setPlantDots(on)
  }

  setPlantStrataColors(on: boolean) {
    this.plantsView.strataColors = on
    if (!this.scene) return
    if (on && this.options.strataColors) this.scene.setPlantColors(this.options.strataColors)
    else void import('./plantModels.ts').then(({ NATURAL_GREENS }) => this.scene?.setPlantColors(NATURAL_GREENS))
  }

  /** The plant under a pointer and its size at the year shown, or null. */
  plantAt(event: { clientX: number; clientY: number }): PlantInfo | null {
    const data = this.options.growingPlants
    const index = this.scene?.pickPlant(event)
    if (!data || index == null) return null
    const plant = this.plants[index]
    if (!plant) return null
    const point = plant.plant != null ? data.plants[plant.plant] : null
    const patch = plant.patch ? data.patches[plant.patch[0]] : null
    const hedge = plant.hedge ? data.hedges?.[plant.hedge[0]] ?? null : null
    const look = hedge && plant.hedge![1] >= 0 ? hedge.looks[plant.hedge![1]] : null
    const inputs = point ?? patch?.lines[plant.patch![1]] ?? (hedge ? { name: look?.name ?? null, latinName: look?.latinName ?? null, indicative: true } : undefined)
    if (!inputs) return null
    const age = this.plantYear - plant.start
    const size = sizeAt(plant, age)
    const adult = managedSize(plant)
    return {
      name: inputs.name, latinName: inputs.latinName, strata: plant.strata,
      number: point?.number ?? null, ownName: point?.ownName ?? null, patchName: patch?.name ?? hedge?.label ?? null,
      year: this.plantYear, yearCalendar: calendarYear(data.origin, this.plantYear),
      planted: !!point?.plantedOn || !!point?.plantedLongAgo || (!!hedge && !hedge.planned), longAgo: !!point?.plantedLongAgo || !!hedge?.plantedLongAgo,
      age: age >= 0 ? age : null,
      plantedYear: (point?.plantedOn ?? hedge?.plantedOn) ? new Date((point?.plantedOn ?? hedge?.plantedOn)!).getUTCFullYear() : calendarYear(data.origin, plant.start),
      height: size?.height ?? null, spread: size?.spread ?? null,
      adultHeight: adult.height, adultSpread: adult.spread, maturityYears: adult.maturityYears,
      training: plant.training,
      support: !!plant.support,
      givesWayIn: plant.until != null ? calendarYear(data.origin, plant.start + plant.until) : null,
      graft: plant.graft && point?.graft ? {
        ...plant.graft,
        form: GRAFT_FORMS.includes(point.graft.form as GraftForm) ? (point.graft.form as GraftForm) : null,
        rootstock: point.graft.rootstock,
      } : null,
      indicative: inputs.indicative,
      featureId: point?.id ?? null,
      sheetId: point?.id ?? patch?.id ?? hedge?.id ?? null,
      draft: !!point?.draft || !!hedge?.draft,
      rationale: point?.rationale ?? hedge?.rationale ?? null,
      existing: !!point?.existing || hedge?.kind === 'existing_hedge',
      hedge: !!hedge,
    }
  }

  /** The scene plant of a map feature, or null. */
  plantOfFeature(featureId: number): { plant: ScenePlant; needs: PlantNeeds } | null {
    const data = this.options.growingPlants
    if (!data) return null
    const index = data.plants.findIndex((p) => p.id === featureId)
    const plant = index >= 0 ? this.plants.find((p) => p.plant === index) : null
    if (!plant) return null
    const p = data.plants[index]
    return { plant, needs: { exposures: p.exposures ?? [], soilMoisture: p.soilMoisture ?? [], flowering: p.flowering ?? [], strata: plant.strata, hardinessZone: p.hardinessZone ?? null } }
  }

  /** The map's plants changed (one placed, moved, removed, a draft reviewed): the 3D follows. */
  setGrowingPlants(data: GrowingPlantsData) {
    const same = this.scene != null && !this.owed.plants && sameGrowing(this.options.growingPlants, data)
    this.options.growingPlants = data
    if (!this.scene || same) return
    this.owed.plants = false
    this.plants = scenePlants(this.meta, data)
    this.plantShadeCache = null
    if (this.plants.length) this.layoutPlants()
    else {
      this.scene.setPlants(null)
      this.plantAltitudes = null
    }
    this.giveWay()
    this.replaySun()
    if (this.group) this.drawGroup()
    this.redrawOutlines()
    this.liftAgain()
  }

  /** The map changed under what is in hand: it stays in hand. */
  private liftAgain() {
    const { lifted } = this
    if (!lifted) return
    this.lifted = { ...lifted, plants: this.plants.flatMap((plant, index) => { const id = this.ownerOf(plant); return id != null && lifted.ids.has(id) ? [{ index, id, x: plant.x, y: plant.y }] : [] }) }
    this.carryLifted(lifted.place, lifted.turn, true)
  }

  // ---- Placing or moving a plant in 3D ---------------------------------------------

  private carry: { plant: ScenePlant; needs: PlantNeeds } | null = null
  /** The noon sun of June a plant is judged by, the plants there in leaf whatever the season shown (juneLight.ts). */
  private june: JuneLight | null = null

  get carrying(): boolean { return !!this.carry }

  /**
   * The pointer carries a plant (from the palette, or one of the map's to
   * move): a ghost at the year shown, a ring in the colour of the spot's fit
   * and its shadow at noon in December. Reads the relief's station first.
   */
  async startCarry(plant: ScenePlant, needs: PlantNeeds): Promise<void> {
    if (!this.scene) return
    if (this.walkMode !== 'off') this.stopWalk()
    if (this.niva || this.nivaPlacing) this.parkNiva()
    this.carry = { plant: { ...plant }, needs }
    this.scene.setGhostPlant(this.carry.plant, this.nivaTerrain().height(plant.x, plant.y))
    await this.ensureStation()
  }

  stopCarry() {
    this.carry = null
    this.scene?.setGhostPlant(null)
  }

  /** The ghost follows the pointer; says where it is and how well the spot suits the plant. */
  hoverCarry(event: { clientX: number; clientY: number }): CarryInfo | null {
    const carry = this.carry
    const scene = this.scene
    if (!carry || !scene) return null
    const point = this.groundPoint(event)
    if (!point) return null
    carry.plant.x = point.x
    carry.plant.y = point.y
    scene.moveGhostPlant(point.x, point.y, point.altitude)
    const fit = this.fitAt(point, carry.needs)
    this.drawCarryMarks(point, fit)
    return { lng: point.lng, lat: point.lat, fit }
  }

  private fitAt(point: { col: number; row: number }, needs: PlantNeeds, year = this.plantYear, apart?: (index: number) => boolean): PlantFit {
    const { cols } = this.meta
    const i = Math.round(point.row) * cols + Math.round(point.col)
    const station = this.station
    const p = { x: point.col * this.cell, y: point.row * this.cell }
    return plantFit(needs, {
      sunJune: this.juneLight()?.at(p, year, apart)?.sun ?? null,
      wetness: station ? wetnessClass(station.wetness[i], wetnessThresholdsFor(this.cell)) : null,
      frost: station ? frostClass(station.frost[i]) : null,
      underfoot: this.underfoot(p),
      support: needs.strata === 'vine' ? this.climbable(p) || this.byATree(p, year, apart) : null,
      zone: this.options.hardinessZone ?? null,
    })
  }

  private standing: { features: OverlayFeature[]; buildings: BuildingData[] | null; at: ReturnType<typeof underfoot>; holds: ReturnType<typeof climbable> } | null = null
  /** The pond, building or path of a spot; the map is read again only once it has changed. */
  private underfoot(p: { x: number; y: number }): Underfoot | null { return this.stood().at(p) }
  private climbable(p: XY): boolean { return this.stood().holds(p) }
  /** A trunk high enough for a climber, within its reach. */
  private byATree(p: XY, year: number, apart?: (index: number) => boolean): boolean {
    return this.plants.some((plant, index) => plant.form === 'tree' && Math.hypot(plant.x - p.x, plant.y - p.y) <= HOLDS_M && !apart?.(index) && (sizeAt(plant, year - plant.start)?.height ?? 0) >= CARRIES_M)
  }

  private stood() {
    const { features } = this.options
    const buildings = this.buildingsData
    if (this.standing?.features !== features || this.standing.buildings !== buildings) {
      this.standing = { features, buildings, at: underfoot(this.meta, features as never, buildings ?? []), holds: climbable(this.meta, features as never, buildings ?? []) }
    }
    return this.standing
  }

  /** Read again once the relief, a building or the plants changed; never for a year or a season of the picture. */
  private juneLight(): JuneLight | null {
    const { full, plants, plantAltitudes: altitudes } = this
    if (!full || !this.options.location) return null
    const base = this.sunBase(full.heights)
    if (!this.june?.reads({ base, plants, altitudes })) {
      const [lng, lat] = this.location
      this.june = new JuneLight({ base, cols: full.cols, rows: full.rows, cell: this.cell, lat, lng, plants, altitudes }, this.june)
    }
    return this.june
  }

  /** The plant that stands on this very spot. */
  private standsAt(p: XY): (index: number) => boolean {
    return (index) => Math.hypot(this.plants[index].x - p.x, this.plants[index].y - p.y) < 0.15
  }

  private shadedBy(p: XY, needs: PlantNeeds, apart?: (index: number) => boolean): { name: string | null; from: number | null } | null {
    const light = needsSun(needs) ? this.juneLight() : null
    const now = light?.at(p, this.plantYear, apart)
    if (!light || !now) return null
    if (!now.sun) return { name: this.nameOfPlant(now.by), from: null }
    const later = light.turns(p, this.plantYear, apart)
    return later && !later.light.sun ? { name: this.nameOfPlant(later.light.by), from: later.year } : null
  }

  private nameOfPlant(index: number | null): string | null {
    const plant = index == null ? null : this.plants[index]
    const data = this.options.growingPlants
    if (!plant || !data) return null
    if (plant.plant != null) return data.plants[plant.plant]?.name ?? null
    if (plant.patch) return data.patches[plant.patch[0]]?.lines[plant.patch[1]]?.name ?? null
    return plant.hedge ? data.hedges?.[plant.hedge[0]]?.looks?.[plant.hedge[1]]?.name ?? null : null
  }

  /** The ring of the crown at the year shown and its shadow at noon on 21 December, draped on the relief. */
  private drawCarryMarks(point: GroundPoint, fit: PlantFit) {
    const carry = this.carry
    if (!carry || !this.scene) return
    const terrain = this.nivaTerrain()
    const size = sizeAt(carry.plant, this.plantYear - carry.plant.start) ?? sizeAt(carry.plant, 0)
    const radius = Math.max(0.3, (size?.spread ?? 1) / 2)
    const height = size?.height ?? 1
    const ring = Array.from({ length: 24 }, (_, k) => {
      const a = (k / 24) * Math.PI * 2
      const x = point.x + Math.cos(a) * radius
      const y = point.y + Math.sin(a) * radius
      return { x, y, z: terrain.height(x, y) }
    })
    let shadow: Array<{ x: number; y: number; z: number }> = []
    if (this.options.location) {
      const [lng, lat] = this.location
      // Its noon shadow on 21 December, when the sun is lowest; a tree bare
      // in winter shades in summer only: its shadow on 21 June.
      // (The leaves' calendar is northern: the southern winter reads as its December.)
      const south = lat < 0
      const winter = inLeaf(carry.plant, monthOfDay(12, 21))
      const sun = noonSun({ year: new Date().getUTCFullYear(), month: winter !== south ? 12 : 6, day: 21 }, lat, lng, sunPosition)
      const bottom = carry.plant.form === 'tree' ? Math.min(height * 0.35, 2.5) : 0
      shadow = crownShadow(point.x, point.y, radius, bottom, height, sun).map((p) => ({ ...p, z: terrain.height(p.x, p.y) }))
    }
    this.scene.setGhostMarks({ ring, ringColor: FIT_COLORS[fit.level], shadow })
  }

  // ---- The hand that draws on the land (relief/stroke) ------------------------------

  /** What that hand needs of the view, once the relief is there. */
  get strokeLand(): StrokeLand | null {
    const { full, scene } = this
    if (!full || !scene) return null
    return {
      meta: this.meta, heights: full.heights, location: this.location,
      contours: () => (this.contourField ??= new ContourField(full.heights, full.cols, full.rows, this.cell)),
      groundPoint: (event) => this.groundPoint(event),
      altitude: (p) => this.heightAt(p),
      eye: () => this.scene?.eye() ?? null,
      fit: (p, needs, own) => (this.station ? trulySuits(needs, this.fitAt({ col: p.x / this.cell, row: p.y / this.cell }, needs, this.plantYear, own ? this.standsAt(p) : undefined)) : null),
      shaded: (p, needs, own) => this.shadedBy(p, needs, own ? this.standsAt(p) : undefined),
      read: async () => { await this.ensureStation() },
      plants: () => (this.plantsView.on ? this.plants : NO_PLANTS),
      ghosts: (plants) => this.scene?.setGhostPlants(plants, plants.map((p) => this.heightAt(p)), true),
      moveGhost: (index, p) => this.scene?.moveGhostPlant(p.x, p.y, this.heightAt(p), index),
      hold: (on) => this.scene?.holdCamera(on),
      year: () => this.plantYear,
      features: () => this.options.features as unknown as ReturnType<StrokeLand['features']>,
      under: (event) => this.underHand(event),
      lift: (ids, back) => this.lift(ids, back),
      carry: (place, turn, shadows) => this.carryLifted(place, turn, shadows),
      standing: (id) => this.plantOfFeature(id),
      planted: (id) => this.options.growingPlants?.patches.find((patch) => patch.id === id)?.lines.reduce((sum, line) => sum + line.quantity, 0) || null,
      suits: (year, apart) => this.suitsWithout(year, apart),
      grown: (year) => new Map(this.plants.flatMap((plant) => {
        const id = plant.plant != null ? this.ownerOf(plant) : null
        const size = id != null ? sizeAt(plant, Math.max(0, year - plant.start)) : null
        return size ? [[id!, { ...size, tall: plant.form === 'tree' || size.height >= 3, strata: plant.strata, spreadIn: (at: number) => sizeAt(plant, at - plant.start)?.spread ?? 0 }] as const] : []
      })),
    }
  }

  // ---- What the empty hand carries (relief/repair) ----------------------------------

  private lifted: { ids: ReadonlySet<number>; plants: Array<{ index: number; id: number; x: number; y: number }>; place: CarriedAlong['place']; turn: CarriedAlong['turn'] } | null = null

  /** What was in hand was set down elsewhere: the map given next is laid, even one that says nothing new. */
  private owed: { features: ReadonlySet<number>; plants: boolean } = { features: new Set(), plants: false }

  /** The element of the map a plant of the scene belongs to: itself, its patch, its hedge. */
  private ownerOf(plant: ScenePlant): number | null {
    const data = this.options.growingPlants
    if (plant.plant != null) return data?.plants[plant.plant]?.id ?? null
    if (plant.patch) return data?.patches[plant.patch[0]]?.id ?? null
    return plant.hedge ? data?.hedges?.[plant.hedge[0]]?.id ?? null : null
  }

  /**
   * These elements are in hand: their plants, benches and figures follow it
   * (`carryLifted`); a path, a fence, a building or an outline on the ground
   * is put away, the hand draws it on its sheet. null: all is set down, `back`
   * where it stood, else where the map is about to say.
   */
  private lift(ids: ReadonlySet<number> | null, back = true) {
    const was = this.lifted
    if (!ids) {
      if (!was) return
      if (back) this.carryLifted((_, p) => p, () => 0, true)
      this.lifted = null
      if (back) this.layoutLifted(was.ids)
      else this.owed = { features: new Set([...this.owed.features, ...was.ids]), plants: this.owed.plants || was.plants.length > 0 }
      return
    }
    this.lifted = {
      ids, place: (_, p) => p, turn: () => 0,
      plants: this.plants.flatMap((plant, index) => { const id = this.ownerOf(plant); return id != null && ids.has(id) ? [{ index, id, x: plant.x, y: plant.y }] : [] }),
    }
    this.layoutLifted(ids)
  }

  /**
   * Only what these elements are made of is laid again: a path taken in hand
   * leaves the fences, the benches and the houses where they are.
   */
  private layoutLifted(ids: ReadonlySet<number>) {
    const touched = this.options.features.filter((feature) => { const id = numbered(feature); return id != null && ids.has(id) && feature.geometry?.type !== 'Point' })
    if (!touched.length) return
    this.layoutLines(touched)
    if (this.buildingsData?.some((building) => ids.has(elementOfBuilding(building) ?? NaN))) this.layoutBuildings()
    this.drawOverlay()
  }

  private carryLifted(place: CarriedAlong['place'], turn: CarriedAlong['turn'], shadows: boolean) {
    const { lifted, scene } = this
    if (!lifted || !scene) return
    lifted.place = place
    lifted.turn = turn
    const groundAt = (x: number, y: number) => this.heightAt({ x, y })
    scene.carryAlong({
      ids: lifted.ids, place, turn, groundAt, shadows,
      plants: lifted.plants.map(({ index, id, x, y }) => { const to = place(id, { x, y }); return { index, ...to, altitude: groundAt(to.x, to.y) } }),
    })
  }

  /** The features on the ground, without what is in hand. */
  private get laidFeatures(): OverlayFeature[] {
    const { lifted } = this
    if (!lifted) return this.options.features
    return this.options.features.filter((feature) => { const id = numbered(feature); return id == null || !lifted.ids.has(id) })
  }

  /** The elements under the hand, the one it points at first: what stands there, a line it touches, the surface around it, then what is near. */
  underHand(event: ShapePointer): number[] {
    const building = this.buildingAt(event)
    const direct = [this.plantAt(event)?.sheetId, this.figureAt(event), this.furnishingAt(event), building?.featureId ?? building?.drawnId]
    const { near, around } = this.reached(event)
    const byId = new Map(this.options.features.flatMap((feature) => { const id = numbered(feature); return id == null ? [] : [[id, feature] as const] }))
    const surfaces = around.filter((id) => { const feature = byId.get(id); return feature && !isBackground(feature as never) })
    const [touched, beside] = [near.filter((n) => n.far <= TOUCHED_PX || n.within), near.filter((n) => n.far > TOUCHED_PX && !n.within)]
    return [...new Set([...direct, ...touched.map((n) => n.id), ...surfaces, ...beside.map((n) => n.id)])].filter((id): id is number => id != null && byId.has(id))
  }

  /** How spots suit a plant in a given year, some elements apart: the one in hand does not shade itself. Null until the terrain is read. */
  private suitsWithout(year: number, apart: ReadonlySet<number>): ((p: XY, needs: PlantNeeds) => PlantFit) | null {
    if (!this.station || !this.juneLight()) return null
    const away = new Set(this.plants.flatMap((plant, i) => (apart.has(this.ownerOf(plant) ?? NaN) ? [i] : [])))
    return (p, needs) => trulySuits(needs, this.fitAt({ col: p.x / this.cell, row: p.y / this.cell }, needs, year, (index) => away.has(index)))
  }

  /** What a part of the page fetched on its own stands on the land (relief/fieldDay); null takes it away. */
  setGuest(guest: SceneGuest | null) { this.scene?.setGuest(guest) }

  // ---- On foot, at eye level -----------------------------------------------------

  /** Take a walk (a click then says where to stand), or come back to the overview. */
  toggleWalk() {
    if (!this.scene) return
    if (this.walkMode !== 'off') return this.stopWalk()
    if (this.niva || this.nivaPlacing) this.parkNiva()
    this.setWalkMode('placing')
  }

  /** A click while placing: stand there, facing the middle of the plants (or north). */
  placeWalker(event: { clientX: number; clientY: number }): boolean {
    const scene = this.scene
    if (!scene || this.walkMode !== 'placing') return false
    const hit = scene.pick(event)
    if (!hit) return false
    const cell = this.cell * this.meshFactor
    const towards = this.plants.length ? { x: this.plants.reduce((sum, p) => sum + p.x, 0) / this.plants.length, y: this.plants.reduce((sum, p) => sum + p.y, 0) / this.plants.length } : null
    this.standAt({ x: hit.col * cell, y: hit.row * cell }, towards)
    return true
  }

  /** On foot at a point of the ground, facing another (or north). */
  standAt({ x, y: z }: XY, towards: XY | null) {
    const scene = this.scene
    if (!scene) return
    if (this.niva || this.nivaPlacing) this.parkNiva()
    let heading = 0
    if (towards && Math.hypot(towards.x - x, towards.y - z) > 3) heading = Math.atan2(towards.x - x, -(towards.y - z))
    // At eye level the relief is shown as it is.
    if (this.walkExaggeration == null) this.walkExaggeration = this.view.exaggeration
    if (this.view.exaggeration !== 1) this.setExaggeration(1)
    const terrain = this.nivaTerrain()
    scene.startWalk(x, z, -heading, (px, pz) => terrain.height(px, pz))
    this.setWalkMode('walking')
  }

  stopWalk() {
    this.scene?.stopWalk()
    if (this.walkExaggeration != null) {
      if (this.walkExaggeration !== this.view.exaggeration) this.setExaggeration(this.walkExaggeration)
      this.walkExaggeration = null
    }
    this.setWalkMode('off')
  }

  /** Stand elsewhere: back to placing, still on foot. */
  moveWalker() {
    if (this.walkMode === 'walking') this.setWalkMode('placing')
  }

  setWalkKey(key: WalkKey, down: boolean) {
    this.scene?.setWalkKey(key, down)
  }

  resetWalkKeys() {
    this.scene?.resetWalkKeys()
  }

  setFlyKey(key: FlyKey, down: boolean) {
    this.scene?.setFlyKey(key, down)
  }

  resetFlyKeys() {
    this.scene?.resetFlyKeys()
  }

  private setWalkMode(mode: WalkMode) {
    this.walkMode = mode
    this.options.onWalk?.(mode)
  }

  private fetchBuildings(): Promise<BuildingsResponse | null> {
    const url = this.options.buildingsUrl
    if (!url) return Promise.resolve(null)
    // `no-cache`: an answer kept from a busy moment must not stand in for
    // the buildings (the server's own cache keeps the real ones a month).
    return fetch(url, { credentials: 'same-origin', cache: 'no-cache', headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? (r.json() as Promise<BuildingsResponse>) : null))
      .catch(() => null)
  }

  /** OpenStreetMap busy or the network down: worth asking again, after these pauses. */
  private static BUILDINGS_RETRIES_S = [4, 10, 20, 30, 45]
  private buildingsRetry: ReturnType<typeof setTimeout> | null = null
  /** `late`: who knows them did not answer yet, or never will. */
  buildingsAre: 'coming' | 'late' | 'known' = 'coming'

  /**
   * The buildings arrive after the relief (the footprints come from
   * OpenStreetMap, a few seconds away): the relief is usable meanwhile, and
   * stays so if they never come.
   */
  private async loadBuildings(request: Promise<BuildingsResponse | null>, attempt = 0) {
    const response = await request
    if (this.disposed) return
    // A busy OpenStreetMap used to leave the view without buildings until
    // the page was reloaded: ask again on our own, a few times.
    const retries = ReliefController.BUILDINGS_RETRIES_S
    this.buildingsAre = this.options.buildingsUrl && (!response || (!response.available && response.retry)) ? 'late' : 'known'
    if ((!response || (!response.available && response.retry)) && attempt < retries.length) {
      this.buildingsRetry = setTimeout(() => {
        this.buildingsRetry = null
        if (!this.disposed) void this.loadBuildings(this.fetchBuildings(), attempt + 1)
      }, retries[attempt] * 1000)
      // The drawn buildings stand meanwhile.
      if (this.buildingsData) return
    }
    const mapped = response?.available ? response.buildings : []
    this.mappedBuildings = mapped
    this.modelled = modelBuildings(response?.models?.buildings ?? [])
    // The buildings drawn on the map stand too, without a provider.
    const drawn = drawnBuildings(this.options.features as never)
    if (!mapped.length && !drawn.length && !this.modelled.length) return
    this.buildingsData = mergeBuildings(mapped, drawn, this.modelled)
    this.layoutBuildings()
    const volumes = (this.buildings?.volumes ?? []).filter((v) => !v.id.startsWith('drawn-'))
    const osm = volumes.filter((v) => v.source !== 'model')
    const shownDrawn = this.buildingsData.filter((b) => b.drawn && b.kind !== 'wall')
    this.options.onBuildings?.({
      count: osm.length, measured: osm.filter((v) => v.source === 'surface').length,
      modelled: volumes.length - osm.length,
      attribution: [
        volumes.length > osm.length ? response?.models?.attribution : null,
        osm.length ? response?.attribution : null,
      ].filter(Boolean).join(' · ') || null,
      // Those standing: a drawn building without a roof of its own gives way to the model's.
      drawn: shownDrawn.length, planned: shownDrawn.filter((d) => d.planned).length,
    })
    if (this.view.surfaceOn) this.applySurfaceHeights()
    // The shadows now fall from the buildings too: without a surface model
    // from all of them, with one from those it cannot see (drawn ones).
    if (!this.surface || drawn.length) {
      this.dayHours = null
      if (this.sun.mode !== 'off') void this.renderSun()
    }
  }

  /** The drawn buildings alone, before the mapped ones arrive. */
  private layoutDrawnBuildings() {
    const drawn = drawnBuildings(this.options.features as never)
    if (!drawn.length) return
    this.buildingsData = mergeBuildings(this.mappedBuildings, drawn, this.modelled)
    this.layoutBuildings()
  }

  /** Volumes on the shown relief (redone when ponds and swales are dug). */
  private layoutBuildings() {
    if (!this.buildingsData || !this.full) return
    const { lifted } = this
    this.buildings = buildingLayer(this.meta, lifted ? this.buildingsData.filter((building) => !lifted.ids.has(elementOfBuilding(building) ?? NaN)) : this.buildingsData, {
      original: this.full.heights, ground: this.ground ?? this.full.heights, surface: this.surface,
    })
    this.scene?.setBuildings(this.buildings.volumes)
    this.scene?.showBuildings(this.view.buildingsOn)
    if (this.view.base === 'blocks') void this.renderBlocks()
  }

  // ---- The roads, and a car now and then ---------------------------------------

  private roads: Road[] = []
  private roadsCredit: string | null = null
  private roadsRetry: ReturnType<typeof setTimeout> | null = null
  private traffic: Traffic | null = null
  private trafficTimer: ReturnType<typeof setTimeout> | null = null
  /** Seconds lived by the traffic: they stop with the window in the background. */
  private trafficClock = 0
  private trafficLast: number | null = null
  /** Images drawn while a car is in view, over a few seconds. */
  private trafficPace = { since: 0, frames: 0, slow: 0 }
  /** Fewer images a second than this, twice in a row: the cars are not worth it on this machine. */
  trafficMinPace = 8
  private carsInsisted = false

  /** The roads come last: the relief and the buildings do not wait for them, nor miss them. */
  private async loadRoads(attempt = 0) {
    const url = this.options.roadsUrl
    if (!url || this.disposed) return
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-cache', headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? (r.json() as Promise<RoadsResponse>) : null))
      .catch(() => null)
    if (this.disposed) return
    if (!response?.available) {
      const retries = ReliefController.BUILDINGS_RETRIES_S
      if ((!response || response.retry) && attempt < retries.length) {
        this.roadsRetry = setTimeout(() => void this.loadRoads(attempt + 1), retries[attempt] * 1000)
      }
      return
    }
    this.roads = layRoads(this.meta, response)
    if (!this.roads.length) return
    this.roadsCredit = response.attribution.join(' · ') || null
    this.scene?.setRoads(this.roads)
    this.traffic = new Traffic(this.roads)
    this.revealRoads()
  }

  setRoads(on: boolean) {
    this.view.roadsOn = on
    this.revealRoads()
  }

  /** `insisted`: asked for by the person, so kept even where the images come slowly. */
  setCars(on: boolean, insisted = false) {
    this.view.carsOn = on
    this.carsInsisted = insisted
    this.trafficPace = { since: 0, frames: 0, slow: 0 }
    this.revealRoads()
  }

  /** A picture of the land under the 3D: the aerial photo or a drone view. */
  private get onPhoto() { return this.view.base === 'ortho' || this.view.base === 'drone' }

  /** Roads belong on a photo: the analysis maps are read without them. */
  private revealRoads() {
    if (!this.scene || !this.roads.length) return
    const shown = this.view.roadsOn && this.onPhoto
    this.scene.showRoads(shown)
    this.scene.showCars(this.view.carsOn && !this.guest)
    this.options.onRoads?.({
      count: this.roads.length, attribution: shown ? this.roadsCredit : null,
      traffic: !!this.traffic?.possible, cars: this.view.carsOn,
    })
    if (this.trafficTimer) clearTimeout(this.trafficTimer)
    this.trafficTimer = null
    this.trafficLast = null
    if (shown && this.view.carsOn && !this.guest && this.traffic?.possible) this.driveTraffic()
  }

  /**
   * The cars drive on a timer of their own, about thirty images a second and
   * only for those in view: between two cars, or with the window in the
   * background (a video call in front), the view draws nothing.
   */
  private driveTraffic() {
    this.trafficTimer = null
    const { scene, traffic } = this
    if (!scene || !traffic) return
    const now = performance.now() / 1000
    const awake = !document.hidden && document.hasFocus()
    if (awake) {
      const step = this.trafficLast === null ? 0 : now - this.trafficLast
      // A car never jumps after a pause: it was waiting where it stood.
      this.trafficClock += traffic.cars.length ? Math.min(step, 0.5) : step
      traffic.update(this.trafficClock)
      if (scene.updateCars(traffic, this.trafficClock)) {
        scene.loop.refresh()
        if (this.tooSlowForCars(now)) return this.setCars(false)
      } else this.trafficPace.since = 0
    }
    this.trafficLast = awake ? now : null
    const pause = !awake ? 1000 : traffic.cars.length ? 33 : traffic.wait(this.trafficClock) * 1000 + 5
    this.trafficTimer = setTimeout(() => this.driveTraffic(), pause)
  }

  private tooSlowForCars(now: number): boolean {
    const pace = this.trafficPace
    const frames = this.scene?.loop.frames ?? 0
    if (this.carsInsisted) return false
    if (pace.since && now - pace.since < 3) return false
    if (pace.since) pace.slow = (frames - pace.frames) / (now - pace.since) < this.trafficMinPace ? pace.slow + 1 : 0
    pace.since = now
    pace.frames = frames
    return pace.slow >= 2
  }

  /** The building under a pointer, as shown, or null. */
  buildingAt(event: { clientX: number; clientY: number }): BuildingPick | null {
    const index = this.scene?.pickBuilding(event)
    return index == null ? null : this.buildingPick(this.buildings?.volumes[index])
  }

  /**
   * A drawn building as shown now (after its roof changed), or the region's
   * model building standing for it (its roof given back to the model), or null.
   */
  drawnBuilding(featureId: number): BuildingPick | null {
    const volumes = this.buildings?.volumes ?? []
    const drawn = volumes.find((v) => v.id === `drawn-${featureId}`)
    if (drawn) return this.buildingPick(drawn)
    const model = this.buildingsData?.find((b) => b.drawnId === featureId)
    return model ? this.buildingPick(volumes.find((v) => v.id === model.id)) : null
  }

  private buildingPick(volume: BuildingVolume | undefined): BuildingPick | null {
    if (!volume) return null
    const data = this.buildingsData?.find((b) => b.id === volume.id)
    if (!data) return null
    const featureId = volume.drawn ? elementOfBuilding(volume) : null
    const roof = volume.model ?? (volume.roof.type === 'gable' ? 'pitched' : volume.roof.type)
    const overridesModel = volume.drawn && this.modelled.some((m) => m.rings[0]?.length && data.rings[0] && sharesPlace(m.rings[0], data.rings[0]))
    return {
      featureId, kind: data.kind, planned: volume.planned, rings: data.rings,
      height: volume.height, eaves: volume.eaves, roof, source: volume.source,
      drawnId: data.drawnId ?? null, overridesModel,
    }
  }

  /**
   * The map's features changed (a roof set in the 3D view, a building taken
   * over from OpenStreetMap): the drawn buildings and their shadows follow.
   */
  setFeatures(features: OverlayFeature[]) {
    const { owed, scene } = this
    const touched = [...changedFeatures(this.options.features, features), ...(owed.features.size ? features.filter((feature) => owed.features.has(numbered(feature) ?? NaN)) : [])]
    this.options.features = features
    if (scene && !touched.length) return
    owed.features = new Set()
    const dug = this.redigIfChanged()
    // A tree that moved leaves the fences, the benches and the houses as they stand.
    if (dug || this.standsApart(touched)) this.layoutFences()
    if (dug || drawnBuildings(touched as never).length) {
      this.buildingsData = mergeBuildings(this.mappedBuildings, drawnBuildings(features as never), this.modelled)
      this.layoutBuildings()
    }
    if (this.view.surfaceOn) this.applySurfaceHeights()
    this.dayHours = null
    if (this.sun.mode !== 'off') void this.renderSun()
    this.redrawOutlines()
  }

  /** Whether some of these stand or lie in 3D by themselves: a fence, a jetty, a path, a silhouette, an element of the library. */
  private standsApart(features: readonly OverlayFeature[]): boolean {
    const [meta, some] = [this.meta, features as never]
    return !!(fenceRuns(meta, some).length || pontoons(meta, some).length || ribbons(meta, some).length || figureSpots(meta, some).length || fixtures(meta, some).length)
  }

  /** The two halves of the picture changed places (relief/ideas). */
  halvesMoved() { this.scene?.halvesMoved() }

  setBuildings(on: boolean) {
    this.view.buildingsOn = on
    this.scene?.showBuildings(on)
    if (this.view.surfaceOn) this.applySurfaceHeights()
    if (this.view.base === 'blocks') void this.renderBlocks()
  }

  /** Vertical relief ≈ 8 % of the horizontal span: flat gardens get more. */
  private defaultExaggeration(): number {
    const span = Math.max(this.meta.cols, this.meta.rows) * this.cell
    const drop = Math.max(0.5, this.zRange[1] - this.zRange[0])
    return Math.min(5, Math.max(1, Math.round(((0.08 * span) / drop) * 2) / 2))
  }

  dispose() {
    this.disposed = true
    this.sunAbort?.abort()
    cancelAnimationFrame(this.sunReplay.frame)
    if (this.sunReplay.timer) clearTimeout(this.sunReplay.timer)
    if (this.blocksTimer) clearTimeout(this.blocksTimer)
    if (this.buildingsRetry) clearTimeout(this.buildingsRetry)
    if (this.roadsRetry) clearTimeout(this.roadsRetry)
    if (this.trafficTimer) clearTimeout(this.trafficTimer)
    this.drone?.ground.stop()
    this.guest?.dispose()
    this.scene?.dispose()
    this.scene = null
    if (this.host && !this.host.disposed) this.host.standBeside(null)
  }

  // ---- The map's water design, dug into the relief -------------------------

  private designsFromFeatures(): Design[] {
    this.designKey = this.waterDesignKey()
    const { designs, tanks, strips, effects } = waterDesigns(this.meta, this.options.features)
    this.strips = strips
    this.designEffects = effects
    this.tanks = tanks
    this.refreshNetwork()
    return designs
  }

  /** The links and what they carry, read again from the features (a pipe drawn, a tank resized). */
  private refreshNetwork() {
    const network = new WaterNetwork(this.options.features as never)
    // Keep what the tanks hold through an edit made during the rain.
    if (this.network) {
      for (const [id, store] of network.stores) store.volume = Math.min(store.capacity, this.network.stores.get(id)?.volume ?? 0)
      network.collected = this.network.collected
      network.soaked = this.network.soaked
    }
    this.network = network
    this.connectNetwork()
  }

  /** What of the features shapes the dug relief: a new swale or pond changes it. Then which elements these are. */
  private waterDesignKey(): [shape: string, ids: string] {
    const { designs, tanks, strips } = waterDesigns(this.meta, this.options.features)
    return [
      JSON.stringify([designs.map((design) => ({ ...design, id: null })), tanks.map((tank) => [tank.capacity, tank.roofArea]), strips.length]),
      JSON.stringify([...designs, ...tanks, ...strips].map(({ id }) => id)),
    ]
  }

  /**
   * A work traced here or edited on the map: dig the relief again, live,
   * with the axes and the rain that run on it. Nothing to do when the water
   * design did not change (a roof, a plant).
   */
  private redigIfChanged(): boolean {
    const [shape, ids] = this.waterDesignKey()
    if (!this.full || shape === this.designKey[0]) {
      // The same works, one of which the server has just numbered: nothing to dig again.
      if (ids !== this.designKey[1]) {
        this.designs = this.designsFromFeatures()
        this.footprints = this.footprints.map((footprint, i) => ({ ...footprint, id: this.designs[i]?.id ?? footprint.id }))
        this.works = null
      }
      this.refreshNetwork()
      this.emitDesigns()
      this.drawOverlay()
      return false
    }
    this.designs = this.designsFromFeatures()
    this.reshape()
    void this.applyBase()
    this.drawOverlay()
    return true
  }

  get hasDesigns() { return this.designs.length > 0 || this.strips.length > 0 || this.tanks.length > 0 }

  /** The dug relief and all that depends on it: mesh, axes, station, simulations. */
  reshape({ keepMesh = false }: { keepMesh?: boolean } = {}) {
    if (!this.full) return
    this.shapeGround()
    if (!keepMesh) this.applySurfaceHeights()
    this.drain()
  }

  /** The ground as it is dug, and what stands on it; `like`: the land beside, returned when its works are the same. */
  private shapeGround(like: ReliefController | null = null): ReliefController | null {
    const { heights, cols, rows } = this.full!
    // The same works as beside: the ground they leave, and the water on it, are the same.
    const twin = like?.ground && like.designKey[0] === this.designKey[0] ? like : null
    if (twin) {
      this.ground = twin.ground
      this.fine = twin.fine
      this.footprints = twin.footprints.map((footprint, i) => ({ ...footprint, id: this.designs[i]?.id ?? footprint.id }))
    } else if (this.rain.dig && this.designs.length) {
      const result = applyDesigns(heights, cols, rows, this.cell, this.designs)
      this.ground = result.heights
      this.footprints = result.footprints
      this.fine = refineGround({ base: heights, dug: result.heights, cols, rows, cell: this.cell, factor: this.meshFactor },
        this.designs, result.footprints, this.options.compact ? COMPACT_DETAIL_BUDGET : DETAIL_BUDGET)
    } else {
      this.fine = null
      this.ground = heights
      this.footprints = []
    }
    this.works = null
    if (this.buildingsData) this.layoutBuildings()
    this.layoutPlants()
    this.layoutFences()
    return twin
  }

  /** Where the water goes on it, and what follows from that. */
  private drain(twin: ReliefController | null = null) {
    const { cols, rows } = this.full!
    if (this.view.base === 'blocks') void this.renderBlocks()
    this.drainage = twin?.drainage ?? analyzeDrainage(this.ground!, cols, rows, this.cell)
    this.station = null
    for (const key of ['aspect', 'wetness', 'frost'] as BaseLayer[]) delete this.textures[key]
    this.coldField = null
    if (this.cold.on) this.showCold()
    if (this.simulation || this.worksInRain().stores.some((store) => store.start > 0)) {
      this.buildSimulations()
      this.showStill()
    }
    this.emitDesigns()
  }

  /** The works in the rain, from the relief and the designs as they are now. */
  private worksInRain(): RainWorks {
    const { heights, cols, rows } = this.full!
    this.works ??= rainWorks({ heights, cols, rows, cell: this.cell, factor: this.simFactor }, this.rain.dig ? this.designs : [], this.footprints)
    return this.works
  }

  /** The water on the relief while no rain plays: the full ponds, or nothing. */
  private showStill() {
    if (!this.scene) return
    this.scene.clearWater()
    this.scene.setStillWater(waterSheets(this.worksInRain()))
  }

  async setDig(dig: boolean) {
    if (this.rain.dig === dig) return
    this.rain.dig = dig
    this.options.onLoading?.('designs')
    await nextPaint()
    this.reshape()
    await this.applyBase()
    this.drawOverlay()
    this.options.onLoading?.(null)
  }

  private emitDesigns() {
    const byId = new Map(this.options.features.map((f) => [f.properties && (f.properties as Record<string, unknown>).id, f]))
    const props = (id: number | string) => (byId.get(id)?.properties ?? {}) as Record<string, unknown>
    const dug = this.full ? this.worksInRain() : null
    const works = (dug?.works ?? []).map(({ id, capacity }): DesignSummary => ({
      id, kind: String(props(id).kind ?? ''), name: (props(id).name as string | null) ?? null,
      capacity, water: dug && this.simulation ? workWater(dug, this.simulation, id) : 0,
      full: dug?.stores.some((store) => store.id === id && store.start > 0),
    }))
    const network = this.network
    const tanks = this.rain.dig && network ? [...network.stores.values()].map((store): DesignSummary => ({
      id: store.id, kind: store.kind, name: (props(store.id).name as string | null) ?? null,
      capacity: store.capacity, water: this.simulation ? store.volume : 0, roofArea: network.feedingArea(store.id),
    })) : []
    this.options.onDesigns?.([...works, ...tanks])
  }

  /** The rain of the last steps through the network (relief/rainRun.ts). */
  private stepNetwork(sim: RainSimulation, elapsed: number) {
    const network = this.network
    if (!network?.active || !this.rain.dig || elapsed <= 0) return
    stepNetwork(this.rainGrid, this.worksInRain(), sim, network, this.options.soil, this.lastRained, elapsed)
    this.lastRained = sim.rained
  }

  private connectNetwork() {
    const { simulation, network } = this
    if (simulation) joinNetwork(this.rainGrid, simulation, this.rain.dig && network?.active ? network : null)
  }

  // ---- The view ---------------------------------------------------------------

  async setBase(base: BaseLayer) {
    this.view.base = base
    await this.applyBase()
  }

  /** Another drone view (or the first shown) on the ground. */
  async setDroneView(id: number) {
    if (!this.options.droneViews?.some((view) => view.id === id)) return
    this.view.droneViewId = id
    await this.setBase('drone')
  }

  /** Lays the chosen drone view, or takes it off. It comes when it comes: the photo shows meanwhile. */
  private applyDrone() {
    const scene = this.scene
    // Beside another land, its picture is laid on both.
    if (!scene || this.host) return
    const id = this.view.base === 'drone' ? this.view.droneViewId : null
    if ((this.drone?.id ?? null) === id) return
    this.drone?.ground.stop()
    this.drone = null
    scene.setDronePatch('whole', null)
    scene.setDronePatch('near', null)
    const view = this.options.droneViews?.find((v) => v.id === id)
    if (!view) return
    const ground = new DroneGround(view, this.meta, this.options.compact, (name, canvas, place) => {
      if (name === 'whole' && canvas) this.droneCanvas = canvas
      this.scene?.setDronePatch(name, canvas, place)
    })
    this.drone = { id: view.id, ground }
    this.options.onDrone?.('loading')
    void ground.load().then((status) => {
      if (this.disposed || this.drone?.ground !== ground) return
      this.options.onDrone?.(status)
      // Chosen again, a view that did not answer is asked again.
      if (status === 'failed') this.drone = null
    })
  }

  private async applyBase() {
    const scene = this.scene
    if (!scene || !this.full) return
    const base = this.view.base
    this.revealRoads()
    this.applyDrone()
    if (base === 'blocks') return this.renderBlocks()
    scene.hideBlocks()
    if (base === 'aspect' || base === 'wetness' || base === 'frost') {
      await this.ensureStation()
      this.textures[base] ||= scene.canvasTexture(this.stationCanvas(base))
    } else if (base === 'landcover' && this.landcover) {
      this.textures.landcover ||= scene.canvasTexture(this.landcoverCanvas())
    } else if (base === 'canopy' && this.surface) {
      this.textures.canopy ||= scene.canvasTexture(this.canopyCanvas())
    } else if (this.onPhoto && this.options.terrain.files.texture) {
      this.textures.ortho ||= await scene.loadImageTexture(this.options.terrain.files.texture).catch(() => null)
    }
    const texture = this.textures[base === 'drone' ? 'ortho' : base]
    if (texture) return scene.setBaseTexture(texture as Parameters<ReliefScene['setBaseTexture']>[0])
    this.textures.altitude ||= scene.canvasTexture(this.hypsometryCanvas())
    scene.setBaseTexture(this.textures.altitude as Parameters<ReliefScene['setBaseTexture']>[0])
  }

  setExaggeration(value: number) {
    this.view.exaggeration = value
    this.scene?.setExaggeration(value)
    if (this.view.surfaceOn) this.applySurfaceHeights()
    // Cubic blocks at any exaggeration: rebuilt once the slider rests.
    if (this.view.base === 'blocks') {
      if (this.blocksTimer) clearTimeout(this.blocksTimer)
      this.blocksTimer = setTimeout(() => void this.renderBlocks(), 250)
    }
  }

  /**
   * The relief in blocks of about 2 m (larger on a big terrain or a phone):
   * a fraction of a second to build, redone when the dug terrain or the
   * exaggeration change.
   */
  private async renderBlocks() {
    const scene = this.scene
    if (!scene || !this.full) return
    const exaggeration = this.view.exaggeration || 1
    const ground = this.ground ?? this.full.heights
    // The footprints shape the buildings in blocks too, when they are shown.
    const buildings = this.view.buildingsOn ? this.buildings : null
    const built = this.blocksBuilt
    if (built?.ground === ground && built.exaggeration === exaggeration && built.buildings === buildings) {
      scene.showBlocks(built.input)
      return
    }
    this.options.onLoading?.('blocks')
    await nextPaint()
    if (this.disposed || this.view.base !== 'blocks') return this.options.onLoading?.(null)
    const { cols, rows, heights } = this.full
    const input: BlocksInput = {
      ground, original: heights, surface: this.surface, roles: this.roles,
      cols, rows, cell: this.cell, block: this.blockSize(), exaggeration, buildings,
    }
    scene.showBlocks(input)
    this.blocksBuilt = { ground, exaggeration, buildings, input }
    this.options.onLoading?.(null)
  }

  /** 2 m blocks, more when the terrain would make too many of them. */
  private blockSize(): number {
    const { cols, rows } = this.meta
    const cell = this.cell
    const budget = this.options.compact ? 60_000 : 250_000
    let block = Math.max(2, cell)
    const fit = cell * Math.sqrt((cols * rows) / budget)
    if (fit > block) block = fit
    return Math.max(1, Math.round(block / cell)) * cell
  }

  setContour(meters: number) {
    this.view.contour = meters
    this.scene?.setContourInterval(meters)
  }

  setOverlay(options: Partial<OverlayOptions>) {
    Object.assign(this.view, options)
    if (options.features !== undefined) this.scene?.showFences(options.features)
    this.drawOverlay()
  }

  /**
   * The fences drawn on the map (and paddocks that name theirs), the
   * silhouettes set down for scale and the library's elements (benches,
   * steps, a yurt…), on the shown relief.
   */
  private layoutFences() {
    if (!this.scene || !this.full) return
    const features = this.options.features as never
    const laid = this.laidFeatures as never
    const terrain = this.nivaTerrain()
    const groundAt = (x: number, y: number) => terrain.height(x, y)
    this.scene.setFences(fenceRuns(this.meta, laid), groundAt)
    const placed = pontoons(this.meta, laid).map((pontoon) => ({ pontoon, level: this.pontoonLevel(pontoon, groundAt) }))
    this.scene.setPontoons(placed, groundAt)
    // What is set down on a pontoon, someone or a bench, stands on its boards.
    const standingAt = (x: number, y: number) => {
      const under = placed.find(({ pontoon }) => onPontoon(pontoon, x, y))
      const ground = groundAt(x, y)
      return under ? Math.max(ground, under.level + under.pontoon.rise / (this.view.exaggeration || 1)) : ground
    }
    this.scene.setFigures(figureSpots(this.meta, features), standingAt)
    this.scene.setFurnishings(fixtures(this.meta, features), standingAt)
    this.scene.setRibbons(ribbons(this.meta, laid))
    this.scene.showFences(this.view.features)
    if (this.lifted) this.carryLifted(this.lifted.place, this.lifted.turn, true)
  }

  /** The fences, pontoons and paths alone, those whose kind is among `touched`; what stands does not depend on them. */
  private layoutLines(touched: readonly OverlayFeature[]) {
    const { scene, meta } = this
    if (!scene || !this.full) return
    const [laid, some] = [this.laidFeatures as never, touched as never]
    const terrain = this.nivaTerrain()
    const groundAt = (x: number, y: number) => terrain.height(x, y)
    if (fenceRuns(meta, some).length) scene.setFences(fenceRuns(meta, laid), groundAt)
    if (pontoons(meta, some).length) scene.setPontoons(pontoons(meta, laid).map((pontoon) => ({ pontoon, level: this.pontoonLevel(pontoon, groundAt) })), groundAt)
    if (ribbons(meta, some).length) scene.setRibbons(ribbons(meta, laid))
    scene.showFences(this.view.features)
  }

  /** A full pond's water level, as `digPond` sets it: the lowest ground under its outline. */
  private pondLevel(ring: readonly GridPoint[]): number {
    const { heights, cols, rows } = this.full as NonNullable<typeof this.full>
    return Math.min(...ring.map((p) => heightAt(heights, cols, rows, this.cell, p.x, p.y)))
  }

  /** The level a pontoon's deck is counted from: its pond's water, else the highest ground under it. */
  private pontoonLevel(pontoon: Pontoon, groundAt: (x: number, y: number) => number): number {
    if (pontoon.pond) return this.pondLevel(pontoon.pond)
    return Math.max(...pontoon.boards.map((p) => groundAt(p.x, p.y)))
  }

  /** The map element (its id) of the silhouette under a pointer, or null. */
  figureAt(event: { clientX: number; clientY: number }): number | null {
    return this.scene?.pickFigure(event) ?? null
  }

  /** The map element (its id) standing under a pointer (a bench, a yurt…), or null. */
  furnishingAt(event: { clientX: number; clientY: number }): number | null {
    return this.scene?.pickFurnishing(event) ?? null
  }

  /** Trees, people, fences and buildings see-through, to read what stands behind. */
  setXray(on: boolean) {
    this.view.xray = on
    this.scene?.setXray(on)
  }

  setParticles(on: boolean) {
    this.view.particles = on
    if (this.scene) {
      this.scene.particlesOn = on
      this.scene.loop.invalidate()
    }
  }

  /** The mesh shows trees and roofs, or the bare terrain. */
  setSurface(on: boolean) {
    this.view.surfaceOn = on
    this.applySurfaceHeights()
  }

  /**
   * The terrain is exaggerated, trees and roofs are not: the scene's group
   * multiplies every height by the exaggeration, so what stands above the
   * ground is divided beforehand. A 30 m oak stays a 30 m oak.
   */
  private applySurfaceHeights() {
    if (!this.scene || !this.full) return
    const ground = this.ground ?? this.full.heights
    let heights: Float32Array = ground
    if (this.surface && this.view.surfaceOn) {
      const original = this.full.heights
      const ex = this.view.exaggeration || 1
      // Where a building stands as a volume, the mesh stays on the ground:
      // only trees rise from the surface model.
      const covered = this.view.buildingsOn ? this.buildings?.covered : null
      const given = this.givenWay
      heights = new Float32Array(ground.length)
      for (let i = 0; i < ground.length; i++) {
        heights[i] = covered?.[i] || given?.[i] ? ground[i] : ground[i] + Math.max(0, this.surface[i] - original[i]) / ex
      }
    }
    const { cols, rows } = this.full
    const raised = heights !== ground
    const rise = (x: number, y: number) => heightAt(heights, cols, rows, this.cell, x, y) - heightAt(ground, cols, rows, this.cell, x, y)
    this.scene.setHeights(downsample(heights, cols, rows, this.meshFactor).heights, raised ? this.nivaTerrain().height : null, this.fine, raised ? rise : null)
  }

  resetView() { if (this.walkMode !== 'off') this.stopWalk(); this.scene?.resetView() }
  topView() { if (this.walkMode !== 'off') this.stopWalk(); this.scene?.topView() }
  faceNorth() { this.scene?.faceNorth() }
  /** The scene drawn higher, by a share of the view's height, above a phone's open sheet. */
  setLift(share: number) { this.scene?.setLift(share) }
  cameraView() { return this.scene?.cameraView() ?? null }
  /** The same, from above: on foot, the view the walk started from. */
  overviewCamera() { return this.scene?.cameraView(true) ?? null }
  setCameraView(position: [number, number, number], target: [number, number, number]) {
    if (this.walkMode !== 'off') this.stopWalk()
    this.scene?.setCameraView(position, target)
  }
  /** The view, in the map's terms, for whoever follows it; null on foot or at the wheel. */
  sharedView(): SharedView | null {
    const pose = this.walkMode === 'off' && !this.niva ? this.scene?.pose() : null
    if (!pose) return null
    const center = toLngLat(this.meta, pose)
    return { center, zoom: zoomAt(pose.distance, center[1]), bearing: pose.bearing, pitch: pose.pitch }
  }

  /** One frame of the way to someone else's view; true once there. */
  followView(view: SharedView, share: number): boolean {
    const from = this.scene?.pose()
    if (!from) return true
    const to = { ...toGrid(this.meta, view.center), distance: distanceAt(view.zoom, view.center[1]), bearing: view.bearing, pitch: view.pitch }
    const there = arrived(from, to)
    this.scene?.setPose(there ? to : towards(from, to, share))
    return there
  }

  /** Slides the view to a place, keeping its side and its distance (closer when it was far). */
  showSpot([lng, lat]: [number, number]) {
    const pose = this.scene?.pose()
    if (!pose) return
    if (this.walkMode !== 'off') this.stopWalk()
    this.scene?.setPose({ ...pose, ...toGrid(this.meta, [lng, lat]), distance: Math.min(pose.distance, 60) })
  }

  /** A place on the ground, as `nameOnScreen` wants it; null off the terrain. */
  spotOf([lng, lat]: [number, number]): { x: number; y: number; altitude: number } | null {
    const at = toGrid(this.meta, [lng, lat])
    if (at.x < 0 || at.y < 0 || at.x > (this.meta.cols - 1) * this.cell || at.y > (this.meta.rows - 1) * this.cell) return null
    return { ...at, altitude: this.heightAt(at) }
  }

  /** The outline of the land changed (relief/start): what is shown and counted inside it follows. */
  setBoundary(boundary: Geometry | null) {
    if (this.options.boundary === boundary) return
    this.options.boundary = boundary
    this.domainMask = null
    this.drawOverlay()
    if (this.simulation) this.emitStats()
  }

  /** Bare ground and, where the region measures it, the top of what stands on it. */
  get standingLand(): { meta: GridMeta; ground: Float32Array; surface: Float32Array | null } | null {
    return this.full ? { meta: this.meta, ground: this.full.heights, surface: this.surface } : null
  }

  /** The outlines of the buildings the relief knows around here. */
  get knownBuildings(): readonly BuildingData[] { return this.buildingsData ?? [] }

  /**
   * A finer relief of the same land takes the place of `before` (relief/start):
   * the same eye, the same light and the same year, whatever was chosen there.
   */
  async standFor(before: ReliefController) {
    const { view } = before
    this.setOverlay({ features: view.features })
    if (view.contour !== this.view.contour) this.setContour(view.contour)
    if (view.exaggeration !== this.view.exaggeration) this.setExaggeration(view.exaggeration)
    Object.assign(this.plantsView, before.plantsView)
    this.scene?.showPlants(this.plantsView.on)
    this.setPlantYear(before.plantYear)
    if (before.plantMonth != null) this.setPlantMonth(before.plantMonth)
    if (before.sun.mode !== 'off') await this.setSun({ ...before.sun })
    const eye = before.sharedView()
    if (eye) this.followView(eye, 1)
  }

  /** Camera heading in radians clockwise from north, or null before the scene loads. */
  heading(): number | null { return this.scene ? this.scene.heading() : null }

  drawOverlay() {
    if (!this.scene) return
    drawOverlay(this.scene.overlayCanvas, this.meta, {
      drainage: this.drainage,
      options: this.view,
      features: this.laidFeatures,
      boundary: this.options.boundary,
      colors: this.options.layerColors,
      highlight: this.highlight,
    })
    this.scene.refreshOverlay()
  }

  // ---- Station (slope, aspect, wetness, frost) ------------------------------

  async ensureStation(): Promise<Station | null> {
    if (this.station) return this.station
    if (!this.full || !this.drainage || !this.ground) return null
    this.options.onLoading?.('station')
    await nextPaint()
    const { cols, rows } = this.full
    const { slope, aspect } = slopeAspect(this.ground, cols, rows, this.cell)
    const spread = spreadAccumulation(this.drainage, cols, rows, this.cell)
    const blur = Math.max(1, Math.round(2 / this.cell))
    const wetness = boxBlur(wetnessIndex(spread, slope, this.cell), cols, rows, blur)
    const frost = boxBlur(frostRisk(this.ground, this.drainage), cols, rows, blur)
    this.station = { slope, aspect, wetness, frost, spread }
    this.options.onLoading?.(null)
    return this.station
  }

  private rasterCanvas(color: (i: number) => RGB): HTMLCanvasElement {
    const { cols, rows } = this.meta
    const canvas = document.createElement('canvas')
    canvas.width = cols
    canvas.height = rows
    const context = canvas.getContext('2d')
    if (!context) return canvas
    const image = context.createImageData(cols, rows)
    const data = image.data
    for (let i = 0; i < cols * rows; i++) {
      const [r, g, b] = color(i)
      data[i * 4] = r
      data[i * 4 + 1] = g
      data[i * 4 + 2] = b
      data[i * 4 + 3] = 255
    }
    context.putImageData(image, 0, 0)
    return canvas
  }

  private stationCanvas(kind: 'aspect' | 'wetness' | 'frost'): HTMLCanvasElement {
    const station = this.station as Station
    const { slope, aspect, wetness, frost } = station
    const [low] = wetnessThresholdsFor(this.cell)
    return this.rasterCanvas((i) => {
      if (kind === 'aspect') return aspectColor(aspect[i], slope[i])
      if (kind === 'wetness') return ramp((wetness[i] - (low - 1.5)) / 9, WETNESS_RAMP)
      return ramp(frost[i], FROST_RAMP)
    })
  }

  private landcoverCanvas(): HTMLCanvasElement {
    const classes = this.options.landcoverClasses
    const colors = new Map<number, RGB>(Object.entries(classes).map(([code, value]) => [Number(code), hexToRgb(value.color)]))
    const unknown = hexToRgb(UNKNOWN_CLASS.color)
    const landcover = this.landcover as Uint8Array
    return this.rasterCanvas((i) => colors.get(landcover[i]) ?? unknown)
  }

  private canopyCanvas(): HTMLCanvasElement {
    const { heights } = this.full!
    const surface = this.surface as Float32Array
    return this.rasterCanvas((i) => ramp(Math.max(0, surface[i] - heights[i]) / CANOPY_MAX, CANOPY_RAMP))
  }

  /** This place as each ground paints it, stamp-size, for the « Vue » tab (panel/previews.ts). */
  previews(): Partial<Record<BaseLayer, string>> {
    if (!this.full) return {}
    const colors = new Map<number, RGB>(Object.entries(this.options.landcoverClasses).map(([code, value]) => [Number(code), hexToRgb(value.color)]))
    const unknown = hexToRgb(UNKNOWN_CLASS.color)
    const { heights, cols, rows } = this.full
    const pictures = groundPreviews({
      heights, cols, rows, cell: this.cell, surface: this.surface, landcover: this.landcover, landcoverColor: (code) => colors.get(code) ?? unknown,
    })
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) return {}
    const photo = this.scene?.photoStamp()
    return Object.fromEntries([...(photo ? [['ortho', photo]] : []), ...Object.entries(pictures).map(([base, picture]) => {
      canvas.width = picture.cols
      canvas.height = picture.rows
      const image = context.createImageData(picture.cols, picture.rows)
      for (let i = 0; i < picture.cols * picture.rows; i++) {
        image.data.set(picture.rgb.subarray(i * 3, i * 3 + 3), i * 4)
        image.data[i * 4 + 3] = 255
      }
      context.putImageData(image, 0, 0)
      return [base, canvas.toDataURL()]
    })])
  }

  /** The drone view on the relief, stamp-size; null until one has been laid. */
  dronePreview(): string | null {
    const source = this.droneCanvas
    if (!source?.width) return null
    const canvas = document.createElement('canvas')
    canvas.width = 220
    canvas.height = Math.max(1, Math.round((220 * source.height) / source.width))
    canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height)
    // A tile host without CORS would refuse to give its pixels back.
    try { return canvas.toDataURL('image/jpeg', 0.8) } catch { return null }
  }

  private hypsometryCanvas(): HTMLCanvasElement {
    const { heights } = this.full!
    const [zMin, zMax] = this.zRange
    const span = Math.max(1, zMax - zMin)
    return this.rasterCanvas((i) => ramp((heights[i] - zMin) / span, HYPSOMETRY))
  }

  // ---- The rain ---------------------------------------------------------------

  /**
   * Simulation grid: cells of at least 2 m (a 1 m grid oscillates at a
   * usable time step) and at most ~250,000 of them, so an hour of storm runs
   * in under a minute.
   */
  get simFactor(): number {
    const { cols, rows } = this.meta
    return Math.max(Math.ceil(2 / this.cell - 1e-9), Math.ceil(Math.sqrt((cols * rows) / 250_000)), 1)
  }

  private get rainGrid(): RainGrid { return { meta: this.meta, factor: this.simFactor } }

  get simDt(): number { return rainStep(this.rainGrid) }

  /** The land with what is designed on it, for its storm to be counted away from the page (relief/ideas). */
  rainLand(): RainLand | null {
    if (!this.full) return null
    const { landcoverClasses, soil, features } = this.options
    return {
      ...this.rainGrid, heights: this.full.heights, landcover: this.landcover, landcoverClasses, soil,
      designs: this.designs, footprints: this.footprints, strips: this.strips, effects: this.designEffects, features: features as never,
    }
  }

  /** The dug terrain, and the current terrain beside it to compare (when there are designs). */
  buildSimulations() {
    if (!this.full || !this.ground) return
    const works = this.worksInRain()
    const dug = this.footprints.length > 0 || (this.rain.dig && this.strips.length > 0)
    const { landcoverClasses, soil } = this.options
    const maps = rainSoil(this.rainGrid, this.landcover, landcoverClasses, soil)
    const options = rainOptions(this.rain, soil, maps)
    this.simulation = rainOnWorks(works, options, maps, dug ? designedSoil(this.rainGrid, works, { strips: this.strips, effects: this.designEffects }, maps.rate) : null)
    this.baseline = dug && !this.host ? new RainSimulation(works.land, works.cols, works.rows, works.cellSize, options) : null
    this.domainMask = null
    this.playing = false
    this.network?.reset()
    this.connectNetwork()
    this.lastRained = 0
    this.emitStats()
  }

  setRain(settings: Partial<RainSettings>) {
    const rebuild = settings.soilState !== undefined && settings.soilState !== this.rain.soilState
    Object.assign(this.rain, settings)
    if (rebuild && this.simulation) {
      this.buildSimulations()
      this.showStill()
      return
    }
    if (this.simulation) {
      const options = { intensity: this.rain.intensity, duration: this.rain.duration }
      this.simulation.setOptions(options)
      this.baseline?.setOptions(options)
    }
    this.emitStats()
  }

  play() {
    if (!this.scene) return
    if (!this.simulation) this.buildSimulations()
    this.playing = true
    // The scene draws on demand: the rain's steps run at its next frames.
    this.scene.loop.invalidate()
  }

  pause() { this.playing = false }

  resetRain() {
    this.playing = false
    this.simulation?.reset()
    this.baseline?.reset()
    this.network?.reset()
    this.lastRained = 0
    this.showStill()
    this.emitStats()
    this.emitDesigns()
  }

  /** Called on every frame by the scene: as many steps as the budget allows. */
  private tick() {
    if (this.drone && this.scene) this.drone.ground.look(this.scene.look())
    this.tickNiva()
    if (this.cold.on) this.scene?.updateColdMist()
    const sim = this.simulation
    if (!sim || !this.playing || !this.scene) return
    const start = performance.now()
    // Beside another land, the same minute of the same rain as there.
    const until = this.host?.simulation?.time
    const late = this.guest?.simulation && this.guest.playing ? sim.time - this.guest.simulation.time : 0
    const steps = until != null ? Math.round((until - sim.time) / this.simDt) : late > 10 * this.simDt ? 0 : this.rain.speed * 2
    let elapsed = 0
    for (let s = 0; s < steps; s++) {
      sim.step(this.simDt)
      this.baseline?.step(this.simDt)
      elapsed += this.simDt
      if (performance.now() - start > AXIS_FRAME_BUDGET_MS) break
    }
    this.stepNetwork(sim, elapsed)
    this.scene.setStillWater(waterSheets(this.worksInRain()))
    this.scene.updateWater(sim)
    this.scene.updateParticles(sim)
    const now = performance.now()
    if (now - this.lastStats > 250) {
      this.lastStats = now
      this.emitStats()
      if (this.footprints.length || this.network?.stores.size) this.emitDesigns()
    }
  }

  /** Simulation cells inside the map's boundary (the margin excluded). */
  private domain() {
    this.domainMask ??= polygonMask(this.meta, this.options.boundary, this.simFactor)
    return this.domainMask
  }

  private saturatedShare(sim: RainSimulation): number | null {
    const storage = sim.options.storageMap
    if (!storage) return null
    const mask = this.domain()
    let cells = 0
    let full = 0
    for (let i = 0; i < sim.soil.length; i++) {
      if (!mask[i]) continue
      cells++
      if (storage[i] > 0 && sim.soil[i] * 1000 >= storage[i] * 0.98) full++
    }
    return cells ? full / cells : 0
  }

  stats(): RainStats | null {
    const sim = this.simulation
    if (!sim) return null
    const works = this.worksInRain()
    const base = this.baseline
    const network = this.rain.dig ? this.network : null
    const comparison = base && this.footprints.length ? compareRain(works, sim, base, this.domain(), network) : null
    return {
      time: sim.time, raining: sim.raining, intensity: sim.intensity,
      ...rainFates(sim, network),
      deepest: deepestWater(works, sim), saturated: this.saturatedShare(sim), kept: rainKept(sim, this.domain()) + (network?.held ?? 0), comparison,
    }
  }

  private emitStats() {
    const stats = this.stats()
    if (stats) this.options.onStats?.(stats)
  }

  // ---- The sun ----------------------------------------------------------------

  get location(): [number, number] {
    const loc = this.options.location
    if (loc) return loc
    const t = this.options.terrain
    // Fallback: the grid's centre.
    const x = t.west + ((t.cols - 1) * t.step) / 2
    const y = t.north - ((t.rows - 1) * t.step) / 2
    const lng = (x / 6378137) * 180 / Math.PI
    const lat = (2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2) * 180 / Math.PI
    return [lng, lat]
  }

  /** Local midnight of the chosen day, in the map's time zone. */
  sunDayStart(date: SunDate = this.sun.date): Date {
    const tz = this.options.timezone
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date())
    const year = Number(parts.find((p) => p.type === 'year')?.value) || new Date().getFullYear()
    if (date === 'today') {
      const month = Number(parts.find((p) => p.type === 'month')?.value)
      const day = Number(parts.find((p) => p.type === 'day')?.value)
      return zonedTime(year, month, day, 0, 0, tz)
    }
    // Solstices and equinox, flipped south of the equator.
    const south = this.location[1] < 0
    const [month, day] = date === 'equinox' ? [3, 20] : (date === 'summer') !== south ? [6, 21] : [12, 21]
    return zonedTime(year, month, day, 0, 0, tz)
  }

  /**
   * The sun's day as a month of the leaves' calendar (relief/growth.ts,
   * northern seasons): south of the equator, December is their June.
   */
  sunLeafMonth(date: SunDate = this.sun.date): number {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: this.options.timezone, month: '2-digit', day: '2-digit' })
      .formatToParts(this.sunDayStart(date))
    const month = monthOfDay(Number(parts.find((p) => p.type === 'month')?.value), Number(parts.find((p) => p.type === 'day')?.value))
    return this.location[1] < 0 ? ((month + 5) % 12) + 1 : month
  }

  /** The hour slider's range for the chosen day: sunrise to sunset, by 5 min. */
  sunWindow(date: SunDate = this.sun.date): { min: number; max: number } {
    const [lng, lat] = this.location
    const window = daylightWindow(lat, lng, this.sunDayStart(date))
    if (!window) return { min: 0, max: 24 * 60 - 5 }
    return { min: Math.floor(window.rise / 5) * 5, max: Math.min(24 * 60 - 5, Math.ceil(window.set / 5) * 5) }
  }

  /** What the sun reads of this land and its plants, for its hours to be counted away from the page (relief/ideas). */
  sunLand(): SunLand | null {
    if (!this.full) return null
    const [lng, lat] = this.location
    const altitudes = this.plantAltitudes
    // An AI's draft is not on the map yet: it casts no shade.
    const kept = altitudes ? this.plants.flatMap((plant, i) => (plant.draft ? [] : [i])) : []
    const day = (date: 'summer' | 'winter') => ({ start: this.sunDayStart(date).valueOf(), month: this.sunLeafMonth(date) })
    return {
      meta: this.meta, base: this.sunBase(this.full.heights), lat, lng,
      plants: kept.map((i) => this.plants[i]), altitudes: Float32Array.from(kept, (i) => altitudes![i]),
      days: { summer: day('summer'), winter: day('winter') },
    }
  }

  sunInstant(): Date {
    return new Date(this.sunDayStart().valueOf() + this.sun.minutes * 60000)
  }

  async setSun(settings: Partial<{ mode: SunMode; date: SunDate; minutes: number }>) {
    Object.assign(this.sun, settings)
    await this.renderSun()
  }

  private tintBuffer(): Uint8Array {
    const size = this.meta.cols * this.meta.rows * 4
    if (this.tint?.length !== size) this.tint = new Uint8Array(size)
    return this.tint
  }

  private async renderSun() {
    const scene = this.scene
    if (!scene || !this.full) return
    const { cols, rows } = this.meta
    const [lng, lat] = this.location
    const mode = this.sun.mode
    if (mode !== 'day') this.sunAbort?.abort()
    if (mode !== 'instant') {
      scene.setPlantShade(null)
      scene.setShade(null)
    }
    if (mode === 'off') {
      scene.setSun(null)
      scene.setSunTint(null)
      this.lastMask = null
      this.options.onSun?.({ mode: 'off' })
      return
    }
    const { heights: surface, cover, plantYear } = this.sunSurface()
    if (mode === 'instant') {
      const sun: SunPosition = sunPosition(this.sunInstant(), lat, lng)
      scene.setSun(sun)
      scene.setSunTint(null)
      if (sun.altitude <= 0) {
        scene.setPlantShade(null)
        scene.setShade(null)
        this.lastMask = null
        this.options.onSun?.({ mode: 'instant', altitude: 0, azimuth: compassPoint(sun.azimuth), shadedShare: 1, set: true })
        return
      }
      this.maskBuffer ||= new Uint8Array(cols * rows)
      this.levelBuffer ||= new Float32Array(cols * rows)
      const mask = shadowMask(surface, cols, rows, this.cell, sun, this.maskBuffer, this.levelBuffer, cover)
      this.lastMask = mask
      let shaded = 0
      for (let i = 0; i < mask.length; i++) if (!mask[i]) shaded++
      if (scene.projectsShadows && plantYear != null) {
        // The plants project their own shadows, leaf by leaf: the grid gives
        // what the scene does not stand up, the relief and the trees around.
        const base = this.sunBase(this.full.heights)
        this.baseMaskBuffer ||= new Uint8Array(cols * rows)
        scene.setShade(shadowMask(base, cols, rows, this.cell, sun, this.baseMaskBuffer, this.levelBuffer), cols, rows)
        scene.setPlantShade(this.crownShadeAt(base, plantYear, sun))
      } else {
        scene.setShade(mask, cols, rows)
        scene.setPlantShade(plantYear != null ? this.crownShadeAt(surface, plantYear, sun) : null)
      }
      this.options.onSun?.({
        mode: 'instant', altitude: sun.altitude / (Math.PI / 180), azimuth: compassPoint(sun.azimuth),
        shadedShare: shaded / mask.length, set: false,
      })
      return
    }
    // Hours of sun of the day: computed once per date.
    scene.setSun(null, false)
    const key = `${this.sun.date}:${this.sunDayStart().toISOString()}:${plantYear ?? '-'}`
    if (this.dayHours?.key !== key) {
      this.sunAbort?.abort()
      const abort = new AbortController()
      this.sunAbort = abort
      this.options.onSun?.({ mode: 'day', computing: 0, daylight: null })
      try {
        const result = await sunHours(surface, cols, rows, this.cell, lat, lng, this.sunDayStart(), {
          signal: abort.signal,
          cover,
          onProgress: (f) => this.options.onSun?.({ mode: 'day', computing: f, daylight: null }),
        })
        this.dayHours = { key, ...result }
      } catch {
        return
      }
      if (this.sun.mode !== 'day' || this.disposed) return
    }
    const { hours, daylight } = this.dayHours!
    const tint = this.tintBuffer()
    for (let i = 0; i < hours.length; i++) {
      const [r, g, b] = ramp(daylight ? hours[i] / daylight : 0, SUN_RAMP)
      const o = i * 4
      tint[o] = r; tint[o + 1] = g; tint[o + 2] = b; tint[o + 3] = 175
    }
    scene.setSunTint(tint, cols, rows)
    this.options.onSun?.({ mode: 'day', computing: null, daylight })
  }

  // ---- The Niva: driven with the arrow keys ----------------------------------
  //
  // Take it, click where to set it down, drive. It drives on the real relief
  // (slope, side slope, buildings, water, undergrowth) and the scene sets it
  // on the exaggerated relief one sees. At night its headlights and roof bar
  // light the terrain.

  /** Take the Niva (then click to set it down), or put it away. */
  toggleNiva() {
    if (!this.scene) return
    if (this.walkMode !== 'off') this.stopWalk()
    if (this.niva || this.nivaPlacing) return this.parkNiva()
    this.nivaPlacing = true
    this.emitNiva()
  }

  /** Set it down elsewhere, without putting it away. */
  moveNiva() {
    if (!this.niva) return
    this.nivaPlacing = true
    this.emitNiva()
  }

  cancelPlacing() {
    if (!this.nivaPlacing) return
    if (this.niva) {
      this.nivaPlacing = false
      this.emitNiva()
    } else {
      this.parkNiva()
    }
  }

  /** A click while placing: sets the Niva down there, looking where the camera looks. */
  placeNiva(event: { clientX: number; clientY: number }): boolean {
    const scene = this.scene
    if (!scene || !this.nivaPlacing) return false
    const hit = scene.pick(event)
    if (!hit) return false
    const cell = this.cell * this.meshFactor
    const camera = scene.camera.position
    const target = scene.controls.target
    const heading = Math.atan2(target.x - camera.x, -(target.z - camera.z))
    this.niva = createNivaState(hit.col * cell, hit.row * cell, heading)
    this.nivaPlacing = false
    this.lastNivaTick = null
    if (scene.night) this.nivaLights = { ...this.nivaLights, low: true }
    scene.showNiva(true)
    scene.setNivaLights(this.nivaLights)
    this.emitNiva()
    return true
  }

  parkNiva() {
    this.niva = null
    this.nivaPlacing = false
    this.scene?.showNiva(false)
    this.resetNivaInput()
    this.emitNiva()
  }

  setNivaKey(key: NivaKey, down: boolean) {
    this.nivaInput[key] = down
  }

  resetNivaInput() {
    this.nivaInput = { up: false, down: false, left: false, right: false, brake: false }
  }

  setNivaLight(which: keyof NivaLights, on: boolean) {
    this.nivaLights = { ...this.nivaLights, [which]: on }
    this.scene?.setNivaLights(this.nivaLights)
  }

  /** Night: a dark sky, the headlights switch on by themselves. */
  setNight(on: boolean) {
    if (!this.scene) return
    this.scene.setNight(on)
    if (on && this.niva) this.setNivaLight('low', true)
  }

  // ---- Cold air at night (coldAir.ts) ----------------------------------------

  /** Shows (or hides) the cold air; `restoreNight`: the night setting to go back to. */
  setColdAir(on: boolean, restoreNight = false) {
    this.cold.on = on
    if (!this.scene) return
    if (on) {
      this.scene.setNight(true, true)
      this.showCold()
    } else {
      this.scene.setColdAir(null)
      this.scene.setNight(restoreNight)
    }
  }

  setColdNight(night: number) {
    this.cold.night = night
    if (!this.cold.on || !this.coldField || !this.scene) return
    this.coldDepth = coldLayer(this.coldField, night, this.coldDepth ?? undefined)
    this.scene.setColdLayer(this.coldDepth)
  }

  /** The thickest the cold layer gets on the terrain at the current night (m). */
  coldPeak(): number {
    let peak = 0
    if (this.coldDepth) for (const d of this.coldDepth) if (d > peak) peak = d
    return peak
  }

  private showCold() {
    if (!this.scene || !this.full || !this.ground || !this.drainage) return
    const { cols, rows } = this.full
    this.coldField ||= coldAirField(this.ground, this.surface, this.drainage, cols, rows, this.cell)
    this.scene.setColdAir(this.coldField)
    this.coldDepth = null
    this.setColdNight(this.cold.night)
  }

  setCameraMode(mode: CameraMode) {
    this.scene?.setCameraMode(mode)
  }

  private tickNiva() {
    if (!this.niva || this.nivaPlacing || !this.scene) return
    const now = performance.now()
    const dt = this.lastNivaTick ? (now - this.lastNivaTick) / 1000 : 0
    this.lastNivaTick = now
    const keys = this.nivaInput
    stepNiva(this.niva, {
      throttle: (keys.up ? 1 : 0) - (keys.down ? 1 : 0),
      steer: (keys.right ? 1 : 0) - (keys.left ? 1 : 0),
      brake: keys.brake,
    }, this.nivaTerrain(), dt)
    this.scene.updateNiva(this.niva, dt)
    if (now - this.lastNivaInfo > 120) {
      this.lastNivaInfo = now
      this.emitNiva()
    }
  }

  private emitNiva() {
    const state = this.niva
    if (this.nivaPlacing || !state) return this.options.onNiva?.({ mode: this.nivaPlacing ? 'placing' : 'off' })
    this.options.onNiva?.({
      mode: 'driving',
      speedKmh: Math.abs(state.speed) * 3.6,
      pitchPct: Math.round(state.pitch * 100),
      rollPct: Math.round(Math.abs(state.roll) * 100),
      altitude: state.ground,
      status: state.status,
      warning: state.warning,
    })
  }

  /** The relief the Niva reads: the bare terrain with the designs dug in, the land cover and what stands above the ground. */
  private nivaTerrain(): NivaTerrain {
    const full = this.full as NonNullable<typeof this.full>
    const ground = this.ground ?? full.heights
    if (this.nivaTerrainCache?.ground === ground) return this.nivaTerrainCache
    const { cols, rows, heights: original } = full
    const cell = this.cell
    const { surface, roles, fine } = this
    this.nivaTerrainCache = {
      ground,
      width: (cols - 1) * cell,
      depth: (rows - 1) * cell,
      height(x, z) {
        const drawn = fine && fineAt(fine, fine.ground, x, z)
        if (drawn != null) return drawn
        const fx = Math.min(cols - 1.001, Math.max(0, x / cell))
        const fz = Math.min(rows - 1.001, Math.max(0, z / cell))
        const c = Math.floor(fx)
        const r = Math.floor(fz)
        const tx = fx - c
        const tz = fz - r
        const i = r * cols + c
        const north = ground[i] * (1 - tx) + ground[i + 1] * tx
        const south = ground[i + cols] * (1 - tx) + ground[i + cols + 1] * tx
        return north * (1 - tz) + south * tz
      },
      cell(x, z) {
        const c = Math.round(x / cell)
        const r = Math.round(z / cell)
        if (c < 0 || r < 0 || c >= cols || r >= rows) return null
        const i = r * cols + c
        return { role: roles ? roles[i] : 0, above: surface ? surface[i] - original[i] : 0, dug: original[i] - ground[i] }
      },
    }
    return this.nivaTerrainCache
  }

  // ---- « Tracer l'eau »: swales, ponds and mounds traced on the slope ---------

  /** The terrain under a pointer, on the full grid, or null off the terrain. */
  groundPoint(event: { clientX: number; clientY: number }): GroundPoint | null {
    const hit = this.scene?.groundAt(event)
    if (!hit || !this.full) return null
    const col = Math.min(this.full.cols - 1, Math.max(0, hit.col * this.meshFactor))
    const row = Math.min(this.full.rows - 1, Math.max(0, hit.row * this.meshFactor))
    const x = col * this.cell
    const y = row * this.cell
    const [lng, lat] = toLngLat(this.meta, { x, y })
    return { col, row, x, y, lng, lat, altitude: this.groundHeight({ c: col, r: row }) }
  }

  get waterKind(): WaterToolKind | null { return this.waterTool?.kind ?? null }
  get waterPlacing(): boolean { return !!this.waterTool?.placing }

  /** Take a tool in hand (null puts it down). */
  setWaterTool(kind: WaterToolKind | null) {
    this.waterTool = null
    this.scene?.setSketch(null)
    if (!kind || !this.full) return
    this.contourField ??= new ContourField(this.full.heights, this.full.cols, this.full.rows, this.cell)
    this.waterTool = new WaterTool(kind, this.contourField, this.cell)
  }

  /** The first click undone: the tool waits for a new start. */
  resetWaterTool() {
    this.waterTool?.reset()
    this.scene?.setSketch(null)
  }

  /** The pointer moved: the sketch follows it. */
  waterHover(event: { clientX: number; clientY: number }): WaterSketch | null {
    const tool = this.waterTool
    if (!tool) return null
    const point = this.groundPoint(event)
    if (!point) return tool.sketch
    const sketch = tool.hover({ c: point.col, r: point.row })
    this.drawSketch(sketch)
    return sketch
  }

  /** A click while tracing: the start, then the work, done. */
  waterClick(event: { clientX: number; clientY: number }): { sketch: WaterSketch; work: TracedWork | null } | null {
    const tool = this.waterTool
    if (!tool) return null
    const point = this.groundPoint(event)
    if (!point) return { sketch: tool.sketch, work: null }
    const trace = tool.click({ c: point.col, r: point.row })
    const sketch = tool.sketch
    this.drawSketch(sketch)
    return { sketch, work: trace ? this.tracedWork(trace, sketch) : null }
  }

  /** Lay an outline on the terrain (the catchment of a work), or clear it. */
  setHighlight(geometry: Geometry | null) {
    this.highlight = geometry
    this.drawOverlay()
  }

  private tracedWork(trace: WaterTrace, sketch: WaterSketch): TracedWork {
    const coordinates = trace.points.map((p) => toLngLat(this.meta, { x: p.c * this.cell, y: p.r * this.cell }))
    if (trace.closed) coordinates[coordinates.length - 1] = coordinates[0]
    const geometry: Geometry = trace.closed ? { type: 'Polygon', coordinates: [coordinates] } : { type: 'LineString', coordinates }
    return { kind: trace.kind, geometry, level: trace.level, lengthM: sketch.lengthM, radiusM: sketch.radiusM }
  }

  private drawSketch(sketch: WaterSketch) {
    const scene = this.scene
    if (!scene) return
    const toScene = (points: CellPoint[]) => points.map((p) => ({ x: p.c * this.cell, z: p.r * this.cell, y: this.groundHeight(p) }))
    const lines: Parameters<ReliefScene['setSketch']>[0] = []
    if (sketch.guide) lines.push({ points: toScene(sketch.guide), color: GUIDE_COLOR, width: 2.5, opacity: 0.9, dashed: sketch.kind === 'swale' })
    if (sketch.trace) lines.push({ points: toScene(sketch.trace), color: SKETCH_COLORS[sketch.kind], width: 5 })
    scene.setSketch(lines)
  }

  /** Altitude of the ground shown (bilinear on the dug relief). */
  private groundHeight({ c, r }: CellPoint): number {
    const full = this.full
    const z = this.ground ?? full?.heights
    if (!full || !z) return 0
    const drawn = this.fine && fineAt(this.fine, this.fine.ground, c * this.cell, r * this.cell)
    if (drawn != null) return drawn
    const c0 = Math.min(full.cols - 2, Math.max(0, Math.floor(c)))
    const r0 = Math.min(full.rows - 2, Math.max(0, Math.floor(r)))
    const u = Math.min(1, Math.max(0, c - c0))
    const v = Math.min(1, Math.max(0, r - r0))
    const at = (cc: number, rr: number) => z[rr * full.cols + cc]
    const top = at(c0, r0) + (at(c0 + 1, r0) - at(c0, r0)) * u
    const bottom = at(c0, r0 + 1) + (at(c0 + 1, r0 + 1) - at(c0, r0 + 1)) * u
    return top + (bottom - top) * v
  }

  // ---- Any element's shape, drawn or changed on the terrain (shapeTool.ts) -------

  private shape: ShapeSession | null = null

  get shaping(): 'draw' | 'edit' | null {
    return this.shape ? (this.shape.tool instanceof DrawTool ? 'draw' : 'edit') : null
  }

  /** The next clicks draw a point, a line or an outline, in the element's colour. */
  startDrawing(shape: ShapeKind, color: string): ShapeState {
    this.shape = { tool: new DrawTool(shape), color, holes: [], start: null }
    return this.drawShape()
  }

  /** Change a shape already there: its points, or (`whole`) where it stands. Null: these tools cannot change it. */
  startReshaping(geometry: Geometry, color: string, whole = false): ShapeState | null {
    const shape = shapeOf(geometry)
    if (!shape) return null
    const grid = (p: number[]) => toGrid(this.meta, p)
    const points = pointsOf(geometry, grid)
    this.shape = {
      tool: new EditTool(shape, points, whole), color,
      holes: geometry.type === 'Polygon' ? geometry.coordinates.slice(1).map((ring) => ring.slice(0, -1).map(grid)) : [],
      start: points[0] ?? null,
      rounding: this.roundingOf(geometry),
    }
    return this.drawShape()
  }

  /** The studio hands over a geometry alone: the element it belongs to says whether its bends are rounded. */
  private roundingOf(geometry: Geometry): number | null {
    const own = this.options.features.find((f) => f.geometry === geometry) ?? this.options.features.find((f) => JSON.stringify(f.geometry) === JSON.stringify(geometry))
    return own && isRounded(own.properties) ? roundingLevel(own.properties) : null
  }

  /** The shape in hand as the map draws it: its points are its handles, its line goes softly from one to the next. */
  private drawnPoints({ tool, rounding }: ShapeSession): XY[] {
    const points = tool instanceof DrawTool ? tool.trace : tool.points
    if (rounding == null || points.length < 3) return points
    const soft = roundedGeometry(geometryOf(tool.shape, points, (p) => toLngLat(this.meta, p)), rounding)
    return pointsOf(soft, (p) => toGrid(this.meta, p))
  }

  stopShaping() {
    this.shape = null
    this.scene?.holdCamera(false)
    this.scene?.setSketch(null)
    this.scene?.setHandles(null)
    this.ghost = null
    this.placeGhost()
  }

  /** The pointer moved: the next point follows it, or the point held goes with it. */
  shapeMove(event: ShapePointer): ShapeState | null {
    const session = this.shape
    if (!session) return null
    const point = this.groundPoint(event)
    if (!point) return this.shapeState()
    if (session.tool instanceof DrawTool) session.tool.hover({ x: point.x, y: point.y })
    else if (session.tool.grabbing) session.tool.drag({ x: point.x, y: point.y })
    else return this.shapeState()
    return this.drawShape()
  }

  /** The pointer went down: true when it takes a point of the shape (the view then holds still). */
  shapeDown(event: ShapePointer): boolean {
    const session = this.shape
    if (!(session?.tool instanceof EditTool)) return false
    const point = this.groundPoint(event)
    if (!point || !session.tool.grab(point, this.reachFrom(event), event.pointerType === 'touch' ? TOUCH_GRAB_PX : GRAB_PX)) return false
    this.scene?.holdCamera(true)
    this.drawShape()
    return true
  }

  /** The point held is put down. */
  shapeUp(): ShapeState | null {
    const session = this.shape
    this.scene?.holdCamera(false)
    if (!(session?.tool instanceof EditTool)) return null
    session.tool.drop()
    return this.drawShape()
  }

  /** A click (not a drag): the next point of a drawing. `done`: that ends it. */
  shapeClick(event: ShapePointer): { state: ShapeState; done: boolean } | null {
    const session = this.shape
    const point = session && this.groundPoint(event)
    if (!session || !point) return null
    let done = false
    if (session.tool instanceof DrawTool) {
      done = session.tool.click({ x: point.x, y: point.y }, this.reachFrom(event), event.pointerType === 'touch' ? TOUCH_GRAB_PX : GRAB_PX)
    } else {
      session.tool.put({ x: point.x, y: point.y })
    }
    return { state: this.drawShape(), done }
  }

  /** The last point, or the last change, taken back. */
  shapeBack(): ShapeState | null {
    if (!this.shape) return null
    this.shape.tool.back()
    return this.drawShape()
  }

  shapeRemovePoint(): ShapeState | null {
    if (!(this.shape?.tool instanceof EditTool)) return null
    this.shape.tool.removePicked()
    return this.drawShape()
  }

  /** The shape as it stands, for the map; null while it has too few points. */
  shapeGeometry(): Geometry | null {
    const session = this.shape
    if (!session) return null
    const { tool } = session
    if (tool instanceof DrawTool && !tool.ready) return null
    let holes = session.holes
    if (tool instanceof EditTool && tool.whole && session.start) {
      const [dx, dy] = [tool.points[0].x - session.start.x, tool.points[0].y - session.start.y]
      holes = holes.map((hole) => hole.map((p) => ({ x: p.x + dx, y: p.y + dy })))
    }
    return geometryOf(tool.shape, tool.points, (p) => toLngLat(this.meta, p), holes)
  }

  private shapeState(): ShapeState {
    const session = this.shape as ShapeSession
    const { tool } = session
    const drawing = tool instanceof DrawTool
    const drawn = this.drawnPoints(session)
    return {
      mode: drawing ? 'draw' : 'edit', shape: tool.shape, whole: !drawing && tool.whole,
      points: tool.points.length,
      canUndo: drawing ? tool.points.length > 0 : tool.canUndo,
      canFinish: drawing ? tool.ready : true,
      canRemove: !drawing && !tool.whole && tool.picked != null && tool.points.length > (tool.shape === 'polygon' ? 3 : 2),
      ...this.measuredLine(tool.shape, drawn),
    }
  }

  /** A line's length is a tape's, on the ellipsoid as PostGIS and the stakes have it: the grid's metres are a hair off. */
  private measuredLine(shape: ShapeKind, drawn: XY[]): ShapeMeasure & Pick<ShapeState, 'ground'> {
    const measure = measured(shape, drawn)
    if (shape !== 'linestring') return { ...measure, ground: null }
    const ground = groundMeasure(drawn, Math.max(0.5, this.cell), (p) => this.heightAt(p))
    if (!measure.lengthM) return { ...measure, ground }
    const positions = drawn.map((p) => toLngLat(this.meta, p))
    const lengthM = positions.slice(1).reduce((sum, p, i) => sum + tapeBetween(positions[i], p), 0)
    return { ...measure, lengthM, ground: ground && { ...ground, alongM: (ground.alongM * lengthM) / measure.lengthM } }
  }

  /** The altitude of the ground (m) at a place of the grid, in metres. */
  heightAt(p: XY): number {
    return this.groundHeight({ c: p.x / this.cell, r: p.y / this.cell })
  }

  /** The altitude (m) of the land there before anything was dug: the same whichever plan one looks at. */
  landAt(p: XY): number | null {
    return this.full && heightAt(this.full.heights, this.meta.cols, this.meta.rows, this.cell, p.x, p.y)
  }

  // ---- Several elements at once: taken in a loop, ringed, carried together (arrange.ts) ----

  private group: { ids: ReadonlySet<number>; by: XY; grab: { at: XY; from: XY } | null } | null = null
  private groupFrame = 0

  /** One finger draws a loop instead of turning the view. */
  setLasso(on: boolean) {
    this.scene?.reserveDrag(on)
  }

  /** The elements shown that lie entirely inside a loop drawn on the page (px). AI drafts have their own review. */
  enclosedBy(loop: readonly XY[]): number[] {
    const scene = this.scene
    if (!scene) return []
    return this.options.features.flatMap((feature) => {
      const id = arrangeable(feature)
      if (id == null || !feature.geometry) return []
      const points = linesOf(feature.geometry, (p) => toGrid(this.meta, p)).flat()
      return enclosed(points.map((p) => scene.screenOf(p.x, p.y, this.heightAt(p))), loop) ? [id] : []
    })
  }

  /** Ring these elements, back where they stand; null: none. */
  setGroup(ids: readonly number[] | null) {
    const had = this.group != null
    this.scene?.holdCamera(false)
    this.group = ids?.length ? { ids: new Set(ids), by: { x: 0, y: 0 }, grab: null } : null
    if (this.group) this.drawGroup()
    else if (had) this.scene?.setSketch(null)
  }

  /** The pointer takes the group, from the ground of its elements or between them, or from one it is `over` (a crown stands away from its foot). */
  groupDown(event: ShapePointer, over = false): boolean {
    const point = this.group && this.groundPoint(event)
    if (!this.group || !point) return false
    const reach = this.reachFrom(event)
    const within = event.pointerType === 'touch' ? TOUCH_GRAB_PX : GRAB_PX
    const lines = this.groupLines()
    const taken = over || between(point, lines.flat()) || lines.some((line) => reach(closestOnLine(point, line)) <= within || (line.length > 3 && inside(point, line)))
    if (!taken) return false
    this.group.grab = { at: { x: point.x, y: point.y }, from: { ...this.group.by } }
    this.scene?.holdCamera(true)
    return true
  }

  groupMove(event: ShapePointer) {
    const grab = this.group?.grab
    const point = grab && this.groundPoint(event)
    if (!this.group || !grab || !point) return
    this.group.by = { x: grab.from.x + point.x - grab.at.x, y: grab.from.y + point.y - grab.at.y }
    cancelAnimationFrame(this.groupFrame)
    this.groupFrame = requestAnimationFrame(() => { if (!this.disposed) this.drawGroup() })
  }

  groupUp() {
    if (this.group) this.group.grab = null
    this.scene?.holdCamera(false)
  }

  /** A click away from the group: its middle goes there. */
  groupPut(event: ShapePointer) {
    const point = this.group && this.groundPoint(event)
    if (!this.group || !point) return
    const points = this.groupLines().flat()
    if (!points.length) return
    const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)]
    const middle = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
    this.group.by = { x: this.group.by.x + point.x - middle.x, y: this.group.by.y + point.y - middle.y }
    this.drawGroup()
  }

  /** Where an element of the group goes; the same geometry while nothing moved. */
  groupGeometry<G extends Geometry>(geometry: G): G {
    return this.group?.by.x || this.group?.by.y ? carried(geometry, this.group.by, (p) => toGrid(this.meta, p), (p) => toLngLat(this.meta, p)) : geometry
  }

  /** The outlines of the group where it is held: a plant by its crown at the year shown. */
  private groupLines(): XY[][] {
    const group = this.group
    if (!group) return []
    return this.options.features.flatMap((feature) => {
      const id = arrangeable(feature)
      if (id == null || !group.ids.has(id) || !feature.geometry) return []
      return linesOf(feature.geometry, (p) => toGrid(this.meta, p)).map((line) => {
        const moved = line.map((p) => ({ x: p.x + group.by.x, y: p.y + group.by.y }))
        return moved.length === 1 ? circle(moved[0], Math.max(0.8, this.crownOf(id) / 2), 24) : moved
      })
    })
  }

  /** The crown of a plant at the year shown (m), 0 for what is no plant. */
  private crownOf(id: number): number {
    const plant = this.plantOfFeature(id)?.plant
    return (plant && sizeAt(plant, this.plantYear - plant.start)?.spread) ?? 0
  }

  private drawGroup() {
    const lines = this.groupLines()
    // A white rim under each line, unless they are so many that drawing them would lag.
    const rims = lines.length <= 80
    this.scene?.setSketch(lines.flatMap((line) => {
      const points = densified(line, Math.max(1, this.cell)).map((p) => ({ x: p.x, z: p.y, y: this.heightAt(p) }))
      const own = { points, color: GROUP_COLOR, width: 3.5 }
      return rims ? [{ points, color: GUIDE_COLOR, width: 6.5, opacity: 0.85 }, own] : [own]
    }))
  }

  // ---- What stays drawn on the ground beside the tool in hand --------------------------

  /** Another variant laid over the one shown: its own elements, and its plants by their crowns. */
  private compared: { features: OverlayFeature[]; crowns: Map<number, ScenePlant>; color: string } | null = null
  /** What each teammate selected, in their colour. */
  private selected: Array<{ client: string; id: number; color: string }> = []

  setCompared(features: OverlayFeature[] | null, growing: GrowingPlantsData | null, color: string) {
    const crowns = new Map<number, ScenePlant>()
    if (features && growing) for (const plant of scenePlants(this.meta, growing)) if (plant.plant != null) crowns.set(growing.plants[plant.plant].id, plant)
    this.compared = features && { features, crowns, color }
    this.drawCompared()
  }

  private comparedLines(): Array<{ id: number; closed: boolean; line: XY[] }> {
    return (this.compared?.features ?? []).flatMap((feature) => {
      const id = (feature.properties as { id?: number } | null)?.id
      if (id == null || !feature.geometry) return []
      const plant = this.compared?.crowns.get(id)
      const spread = plant && sizeAt(plant, this.plantYear - plant.start)?.spread
      return linesOf(feature.geometry, (p) => toGrid(this.meta, p)).map((line) => (
        line.length === 1 ? { id, closed: true, line: circle(line[0], Math.max(0.8, (spread ?? 0) / 2), 20) } : { id, closed: !!feature.geometry?.type.endsWith('Polygon'), line }
      ))
    })
  }

  private onGround(line: XY[]) {
    return densified(line, Math.max(1, this.cell)).map((p) => ({ x: p.x, z: p.y, y: this.heightAt(p) }))
  }

  private drawCompared() {
    this.scene?.setOutlines('compared', this.compared && { lines: this.comparedLines().map(({ line }) => this.onGround(line)), color: this.compared.color, width: 3.5 })
  }

  /** The element of the variant laid over, under the pointer: the smallest one around it, or a line close by. */
  comparedAt(event: { clientX: number; clientY: number; pointerType?: string }): number | null {
    const point = this.compared && this.groundPoint(event)
    if (!point) return null
    const reach = this.reachFrom(event)
    const within = event.pointerType === 'touch' ? TOUCH_GRAB_PX : GRAB_PX
    const hits = this.comparedLines().flatMap(({ id, closed, line }) => {
      if (reach(closestOnLine(point, line)) <= within) return [{ id, area: 0 }]
      return closed && inside(point, line) ? [{ id, area: measured('polygon', line).areaM2 ?? 0 }] : []
    })
    return hits.sort((a, b) => a.area - b.area)[0]?.id ?? null
  }

  setSelected(selected: Array<{ client: string; id: number; color: string }>) {
    const gone = this.selected.filter((s) => !selected.some((n) => n.client === s.client))
    this.selected = selected
    for (const { client } of gone) this.scene?.setOutlines(`selected:${client}`, null)
    this.drawSelected()
  }

  private drawSelected() {
    for (const { client, id, color } of this.selected) {
      const feature = this.options.features.find((f) => (f.properties as { id?: number } | null)?.id === id)
      const lines = feature?.geometry ? linesOf(feature.geometry, (p) => toGrid(this.meta, p)) : []
      this.scene?.setOutlines(`selected:${client}`, {
        lines: lines.map((line) => this.onGround(line.length === 1 ? circle(line[0], Math.max(1.2, this.crownOf(id) / 2), 24) : line)), color, width: 4.5, opacity: 0.95,
      })
    }
  }

  /** What another part of the page has on the ground (relief/ideas), under its own name. */
  private readonly laid = new Map<string, GroundLines>()

  setLines(key: string, lines: GroundLines | null) {
    if (lines) this.laid.set(key, lines)
    else this.laid.delete(key)
    this.drawLaid(key)
  }

  private drawLaid(key: string) {
    const lines = this.laid.get(key)
    this.scene?.setOutlines(`laid:${key}`, lines ? { ...lines, lines: lines.of().map((line) => this.onGround(line)) } : null)
  }

  /** The outline of an element of this land where it stands: a plant by its crown at the year shown. */
  outlinesOf(feature: OverlayFeature): XY[][] {
    const id = (feature.properties as { id?: number } | null)?.id
    if (!feature.geometry || id == null) return []
    return linesOf(feature.geometry, (p) => toGrid(this.meta, p)).map((line) => (line.length === 1 ? circle(line[0], Math.max(0.8, this.crownOf(id) / 2), 20) : line))
  }

  /** The ground, the plants or their year changed: what is drawn on it follows. */
  private redrawOutlines() {
    for (const key of this.laid.keys()) this.drawLaid(key)
    if (this.compared) this.drawCompared()
    if (this.selected.length) this.drawSelected()
  }

  /** Where a teammate's name stands: over what they selected, null when it is not shown here. */
  selectedSpot(id: number): { x: number; y: number; altitude: number } | null {
    const feature = this.options.features.find((f) => (f.properties as { id?: number } | null)?.id === id)
    return (feature && this.anchorOf(feature)) ?? null
  }

  // ---- Names over the relief ---------------------------------------------------------

  /** Where the name of each element shown stands: over a crown, a roof, the middle of a line or a surface. */
  nameAnchors(): Array<{ id: number; x: number; y: number; altitude: number; crown: number }> {
    if (!this.scene) return []
    return this.options.features.flatMap((feature) => {
      const id = arrangeable(feature)
      const anchor = id == null ? null : this.anchorOf(feature)
      return id != null && anchor ? [{ id, ...anchor }] : []
    })
  }

  private anchorOf(feature: OverlayFeature): { x: number; y: number; altitude: number; crown: number } | null {
    const properties = feature.properties as { id?: number; kind?: string; height_m?: unknown } | null
    const line = feature.geometry ? linesOf(feature.geometry, (p) => toGrid(this.meta, p))[0] : null
    if (properties?.id == null || !line?.length) return null
    const closed = feature.geometry?.type.endsWith('Polygon')
    const at = closed ? middleOf(line.slice(0, -1)) : line[Math.floor(line.length / 2)]
    const plant = this.plantsView.on ? this.plantOfFeature(properties.id)?.plant : null
    const size = plant && sizeAt(plant, this.plantYear - plant.start)
    // Not planted yet, or already gone, at the year shown.
    if (plant && !size) return null
    if (properties.kind === 'plant' && !plant) return null
    const tall = size?.height ?? (Number(properties.height_m) || 0)
    return { x: at.x, y: at.y, altitude: this.heightAt(at) + tall + 0.4, crown: size?.spread ?? 0 }
  }

  /** Where a name shows on the page; null behind the eye. */
  nameOnScreen(spot: { x: number; y: number; altitude: number }): { x: number; y: number } | null {
    return this.scene?.screenOf(spot.x, spot.y, spot.altitude) ?? null
  }

  nameHidden(spot: { x: number; y: number; altitude: number }): boolean {
    return this.scene?.behindGround(spot.x, spot.y, spot.altitude) ?? true
  }

  /** How far, on screen, the pointer is from a point of the ground. */
  private reachFrom(event: { clientX: number; clientY: number }): (p: XY) => number {
    return (p) => {
      const at = this.scene?.screenOf(p.x, p.y, this.groundHeight({ c: p.x / this.cell, r: p.y / this.cell }))
      return at ? Math.hypot(at.x - event.clientX, at.y - event.clientY) : Infinity
    }
  }

  private drawShape(): ShapeState {
    const { tool, color } = this.shape as ShapeSession
    const scene = this.scene
    const drawing = tool instanceof DrawTool
    const points = drawing ? tool.trace : tool.points
    const drawn = this.drawnPoints(this.shape as ShapeSession)
    const lift = (p: XY) => ({ x: p.x, z: p.y, y: this.groundHeight({ c: p.x / this.cell, r: p.y / this.cell }) })
    if (scene) {
      const step = Math.max(0.5, this.cell)
      const lines: NonNullable<Parameters<ReliefScene['setSketch']>[0]> = []
      if (points.length > 1) {
        const line = densified(drawn, step).map(lift)
        lines.push({ points: line, color: GUIDE_COLOR, width: 7, opacity: 0.85 }, { points: line, color, width: 4 })
        if (tool.shape === 'polygon' && points.length > 2) {
          const closing = densified([drawn[drawn.length - 1], drawn[0]], step).map(lift)
          // Still open while drawing: the side to come is a hint.
          lines.push({ points: closing, color: drawing ? GUIDE_COLOR : color, width: drawing ? 2.5 : 4, opacity: 0.9, dashed: drawing })
        }
      }
      scene.setSketch(lines)
      const picked = drawing ? null : tool.picked
      scene.setHandles([
        ...points.map((p, i) => ({ ...lift(p), color, size: i === picked ? 17 : 11 })),
        ...(drawing ? [] : tool.midpoints.map((p) => ({ ...lift(p), color: GUIDE_COLOR, size: 6 }))),
      ])
      this.placeGhost()
    }
    return this.shapeState()
  }

  /** The element being drawn or moved: its model follows the shape. */
  private ghost: { kind: string; properties: Record<string, unknown> } | null = null
  private ghostFrame = 0

  setGhostElement(element: { kind: string; properties: Record<string, unknown> } | null) {
    this.ghost = element
    this.placeGhost()
  }

  /** Once per image at most: a pointer moves faster than that. */
  private placeGhost() {
    if (this.ghostFrame) return
    this.ghostFrame = requestAnimationFrame(() => {
      this.ghostFrame = 0
      const session = this.shape
      if (this.disposed || !this.scene || !this.full) return
      const tool = session?.tool
      const points = tool instanceof DrawTool ? tool.trace : tool?.points
      const enough = tool && points && points.length >= (tool.shape === 'point' ? 1 : tool.shape === 'linestring' ? 2 : 3)
      if (!this.ghost || !enough) return this.scene.setGhostFurnishings(null)
      const geometry = geometryOf(tool.shape, points, (p) => toLngLat(this.meta, p), [])
      const feature = { geometry, properties: { ...this.ghost.properties, kind: this.ghost.kind } }
      const terrain = this.nivaTerrain()
      this.scene.setGhostFurnishings(fixtures(this.meta, [feature]), (x, y) => terrain.height(x, y))
    })
  }

  /** Slides the view so that an element stays in sight above its sheet, on a phone. */
  bringAbove(id: number) {
    const feature = this.options.features.find((f) => (f.properties as { id?: number } | null)?.id === id)
    if (!feature?.geometry || !shapeOf(feature.geometry)) return
    const points = pointsOf(feature.geometry, (p) => toGrid(this.meta, p))
    const middle = points.reduce((sum, p) => ({ x: sum.x + p.x / points.length, y: sum.y + p.y / points.length }), { x: 0, y: 0 })
    this.scene?.bringAbove(middle.x, middle.y)
  }

  /** The element whose sheet is open, outlined on the terrain; null for none. */
  setMarked(id: number | null) {
    const scene = this.scene
    if (!scene || this.shape || this.waterTool || this.group) return
    const feature = id == null ? null : this.options.features.find((f) => (f.properties as { id?: number } | null)?.id === id)
    const shape = shapeOf(feature?.geometry)
    if (!feature?.geometry || !shape) return scene.setSketch(null)
    const points = pointsOf(feature.geometry, (p) => toGrid(this.meta, p))
    const outline = shape === 'point' ? circle(points[0], 1.2) : shape === 'polygon' ? [...points, points[0]] : points
    const line = densified(outline, Math.max(0.5, this.cell)).map((p) => ({ x: p.x, z: p.y, y: this.groundHeight({ c: p.x / this.cell, r: p.y / this.cell }) }))
    scene.setSketch([{ points: line, color: GUIDE_COLOR, width: 6, opacity: 0.9 }, { points: line, color: MARK_COLOR, width: 3 }])
  }

  /**
   * The elements of the map at a point of the ground, nearest first: points
   * and lines within reach of the pointer, then the surfaces around it, the
   * smallest first. Plants and buildings are picked by their own volume.
   */
  elementsAt(event: ShapePointer): { near: number[]; around: number[] } {
    const { near, around } = this.reached(event)
    // What stands under the pointer comes first: a mast is touched at its top, far from its foot.
    const first = [this.furnishingAt(event), this.hedgeNear(event, event.pointerType === 'touch' ? TOUCH_GRAB_PX : GRAB_PX)].filter((id) => id != null)
    return { near: [...new Set([...first, ...near.map((n) => n.id)])], around }
  }

  /** Points and lines within reach of the pointer, the nearest first (`within`: inside the width of a line); surfaces around it, the smallest first. */
  private reached(event: ShapePointer): { near: Array<{ id: number; far: number; within: boolean }>; around: number[] } {
    const point = this.groundPoint(event)
    if (!point) return { near: [], around: [] }
    const reach = this.reachFrom(event)
    const within = event.pointerType === 'touch' ? TOUCH_GRAB_PX : GRAB_PX
    const near: Array<{ id: number; far: number; within: boolean }> = []
    const around: Array<{ id: number; area: number }> = []
    for (const feature of this.options.features) {
      const id = (feature.properties as { id?: number } | null)?.id
      const shape = shapeOf(feature.geometry)
      if (typeof id !== 'number' || !shape) continue
      const points = pointsOf(feature.geometry, (p) => toGrid(this.meta, p))
      if (shape === 'polygon') {
        if (inside(point, points)) around.push({ id, area: measured('polygon', points).areaM2 ?? 0 })
        continue
      }
      // The nearest point of the line on the ground, then how far it shows from the pointer.
      const far = shape === 'point' ? reach(points[0]) : reach(closestOnLine(point, points))
      const width = Number((feature.properties as { width_m?: unknown } | null)?.width_m)
      const wide = shape === 'linestring' && width > 0 && distanceToLine(point, points) <= width / 2
      if (far <= within || wide) near.push({ id, far, within: wide })
    }
    return { near: near.sort((a, b) => a.far - b.far), around: around.sort((a, b) => a.area - b.area).map((s) => s.id) }
  }

  /**
   * The hedge under the pointer, touched between its plants: they are thin
   * and stand apart, above all in winter, yet one points at a hedge as a
   * whole, from the ground to its top.
   */
  private hedgeNear(event: ShapePointer, within: number): number | null {
    const hedges = this.options.growingPlants?.hedges
    if (!hedges?.length || !this.scene || !this.plantsView.on) return null
    let best: { id: number; far: number } | null = null
    for (const plant of this.plants) {
      const size = plant.hedge ? sizeAt(plant, this.plantYear - plant.start) : null
      if (!plant.hedge || !size) continue
      const ground = this.groundHeight({ c: plant.x / this.cell, r: plant.y / this.cell })
      const foot = this.scene.screenOf(plant.x, plant.y, ground)
      const top = this.scene.screenOf(plant.x, plant.y, ground + size.height)
      if (!foot || !top) continue
      const pointer = { x: event.clientX, y: event.clientY }
      const on = closestOnLine(pointer, [foot, top])
      const far = Math.hypot(on.x - pointer.x, on.y - pointer.y)
      if (far <= within && (!best || far < best.far)) best = { id: hedges[plant.hedge[0]].id, far }
    }
    return best?.id ?? null
  }

  // ---- The probe: what we know of the point touched ------------------------

  async probe(event: { clientX: number; clientY: number }): Promise<ProbeInfo | null> {
    const scene = this.scene
    if (!scene || !this.full || !this.ground) return null
    const hit = scene.pick(event)
    if (!hit) return null
    const station = await this.ensureStation()
    const { cols, rows } = this.full
    const col = Math.min(cols - 1, hit.col * this.meshFactor)
    const row = Math.min(rows - 1, hit.row * this.meshFactor)
    const i = row * cols + col
    const thresholds = wetnessThresholdsFor(this.cell)
    const classes = this.options.landcoverClasses
    const landcoverClass = this.landcover ? classes[String(this.landcover[i])] : null
    const factor = this.options.soil.rateFactor
    let sun: ProbeInfo['sun'] = null
    if (this.sun.mode === 'day' && this.dayHours) sun = { hours: this.dayHours.hours[i], daylight: this.dayHours.daylight }
    else if (this.sun.mode === 'instant' && this.lastMask) sun = { inSun: this.lastMask[i] === 1 }
    let water: ProbeInfo['water'] = null
    const sim = this.simulation
    if (sim && sim.time > 0) {
      const sc = Math.min(sim.cols - 1, Math.floor(col / this.simFactor))
      const sr = Math.min(sim.rows - 1, Math.floor(row / this.simFactor))
      const k = sr * sim.cols + sc
      // A film under half a millimetre is not water one sees, and the speed
      // of an almost dry cell (flux / depth) means nothing.
      const point = { x: col * this.cell, y: row * this.cell }
      const work = this.worksInRain().stores.find((store) => store.volume > 0 && inside(point, store.ring))
      const depth = Math.max(sim.depth[k], work ? work.levelAt(work.volume) - this.ground[i] : 0)
      if (depth >= 0.0005) water = { depth, speed: depth >= 0.002 ? Math.hypot(sim.velX[k], sim.velY[k]) : 0 }
    }
    return {
      altitude: this.ground[i],
      slopePct: station ? Math.tan(station.slope[i]) * 100 : 0,
      aspect: station ? compassPoint(station.aspect[i]) : 'n',
      wetness: station ? wetnessClass(station.wetness[i], thresholds) : 'fresh',
      frost: station ? frostClass(station.frost[i]) : 'low',
      landcover: landcoverClass
        ? { label: landcoverClass.label, rate: landcoverClass.rate * factor, storage: landcoverClass.storage * this.options.soil.storageFactor }
        : null,
      above: this.surface ? this.surface[i] - this.full.heights[i] : null,
      sun,
      // Spread flow says what really arrives on a slope; the single axis
      // only counts the cell itself outside the thalwegs.
      drained: (station?.spread[i] ?? this.drainage?.accumulation[i] ?? 0) / this.cell,
      hollow: this.drainage?.depression[i] ?? 0,
      water,
      cold: this.cold.on && this.coldField && this.coldDepth
        ? { depth: this.coldDepth[i], flowing: this.coldDepth[i] < 0.3 && this.coldField.slope[i] > 0.03 }
        : null,
    }
  }
}
