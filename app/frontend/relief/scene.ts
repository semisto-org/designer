// Ported from Claudy (MIT, © 2022-2023 Fondation Les 4 Sources)
//
// The 3D scene of the relief: the terrain model as a mesh, draped with the
// ortho or a tint (altitude, station…), with contour lines, flow axes,
// depressions and the map's features as an overlay, the water of the rain
// simulation (a tinted water film + tracers following the current), and the
// sun (shadows at a time or hours of sun over a day, tinted on the terrain,
// with the scene's light where the sun is). Two extras from Claudy: the relief
// in blocks, and the Niva to drive on it, by day or by night.
//
// This module is the ONLY one importing three.js, and the page loads it with
// a dynamic `import()`: other pages don't pay its weight.
//
// Frame: x east, z south, y up, in metres, centred on the grid. Terrain,
// water and tracers live in one group whose vertical scale IS the
// exaggeration: changing it recomputes nothing.

import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { eyeOffset, poseOf, type SharedPose } from './sharedView.ts'
import { ATLAS_COLUMNS, ATLAS_ROWS, blockAtlas, buildBlocks, type BlocksInput } from './blocks.ts'
import { postsOf, type BuildingVolume } from './buildings.ts'
import { waterColor } from './colors.ts'
import { NIVA, type NivaState } from './niva.ts'
import { headingOf } from './heading.ts'
import { anyFlyKey, flyStep, noFlyKeys, type FlyKey } from './flyKeys.ts'
import { CLOSEST, liftAbove, nearPlane, orbitDistance, targetAhead } from './orbit.ts'
import { buildNivaModel, nivaParts, setNivaLights, type NivaLights } from './nivaModel.ts'
import type { ColdAirField } from './coldAir.ts'
import { todaysSeasonMonth, type PlantStrata, type ScenePlant } from './growth.ts'
import { detailGovernor, LivingPlants, thisDevice } from './livingPlants.ts'
import { BUDGETS } from './livingDetail.ts'
import { hazeRange, lightQuality, QUALITY, shadowSquare, skyLight, type LightQuality, type Rgb, type SkyLight } from './atmosphere.ts'
import { ContactShade } from './contactShade.ts'
import { nearestTurning, shadowDepth, shadowTarget, shadowTexels } from './shadowMap.ts'
import { letSunThrough } from './clearGlass.ts'
import { SunShelf } from './sunCasters.ts'
import { MotionSharpness } from './motionSharpness.ts'
import { StillImage } from './stillImage.ts'
import { fineAt, type FineGround } from './detail.ts'
import { EarthCut } from './earthCut.ts'
import { CarLayer } from './carModels.ts'
import { RoadLayer } from './roadModels.ts'
import type { Road } from './roads.ts'
import { SHADED_LIGHTS } from './shadedLights.ts'
import { SkyDome } from './skyDome.ts'
import { gridNormals } from './gridNormals.ts'
import { boundTiles, cutTiles, heightsOf, MOST_RUNS, MOST_RUNS_BESIDE, seenRuns, squareIndices, tileIndices, type TerrainTiles } from './terrainTiles.ts'
import type { Look, PatchName, PatchPlace } from './droneGround.ts'
import { DRONE_DECLARATIONS, DRONE_MIX, OVERLAY_DECLARATIONS, OVERLAY_MIX } from './terrainShader.ts'
import { installToneCurve } from './toneCurve.ts'
import { NATURAL_GREENS, PlantLayer, type PlantMove } from './plantModels.ts'
import { FenceLayer } from './fenceModels.ts'
import type { FenceRun } from './fences.ts'
import { PontoonLayer, type PlacedPontoon } from './pontoonModels.ts'
import { StillWater, type StillPond } from './stillWater.ts'
import { FigureLayer } from './figureModels.ts'
import type { FigureSpot } from './figures.ts'
import { FurnishingLayer } from './furnishingModels.ts'
import { groundStamp, loadGroundPicture, readAgain } from './groundPicture.ts'
import { HandKit } from './handKit.ts'
import type { Furnishing } from './furnishings.ts'
import { RenderLoop } from './renderLoop.ts'
import type { Traffic } from './traffic.ts'
import type { RainSimulation } from './hydro.ts'
import type { SunPosition } from './sun.ts'

/** Something lent to the scene (`setGuest`): in grid metres and altitudes, turned into the scene's by its frame. */
export type SceneGuest = { group: THREE.Group; place: (frame: { x0: number; z0: number; zBase: number; exaggeration: number }) => void }

/** What moves with the hand, in grid metres. */
export type CarriedAlong = {
  plants: PlantMove[]
  ids: ReadonlySet<number>
  place: (id: number, p: { x: number; y: number }) => { x: number; y: number }
  /** Degrees, clockwise. */
  turn: (id: number) => number
  groundAt: (x: number, y: number) => number
  shadows: boolean
}

/** Overlay canvas resolution, in pixels per grid cell. */
export const OVERLAY_SCALE = 2
const OVERLAY_MAX_PX = 4096
/** Methods that only read the scene (or draw it): they ask for no new image. */
const SCENE_READS = new Set([
  // What was replaced is thrown away once the image is drawn: nothing to see.
  'discard', 'retire',
  'constructor', 'frame', 'dispose', 'pick', 'pickBuilding', 'pickPlant', 'pickFigure', 'pickFurnishing', 'heightAt', 'groundAt',
  'cameraView', 'look', 'heading', 'pose', 'walkPosition', 'loadImageTexture', 'photoStamp', 'canvasTexture', 'plantsSettled', 'screenOf', 'eye', 'holdCamera', 'reserveDrag', 'behindGround',
  // The controller asks for the image itself, when a car is in view.
  'updateCars', 'roadGround', 'meshValue', 'drawnHeight',
  // Run while drawing an image: they must not ask for the next one.
  'fitShadow', 'shadowSize', 'sizeShadow', 'owesShadows', 'drawShadows', 'casterBox', 'setQuality', 'settleCamera', 'blockTop', 'showTiles', 'plantFrame', 'warmUp', 'updateWalk',
  // Slides the point the camera turns around along the line of sight: the image stays the same.
  'anchorOrbit',
  // Help the methods above, or those below: who changes the scene says so itself.
  'pointer', 'plantLayers', 'makeShade', 'smoothedDepth', 'spawnPuff',
  // One of the two halves of a picture, drawn within an image.
  'draw', 'half', 'canvasPlace', 'sides',
])
/**
 * Changes that move nothing the sun could cast a shadow of: the shadows
 * already drawn stay (a shadow map costs a second drawing of every plant).
 */
const KEEPS_SHADOWS = new Set([
  'updateWater', 'clearWater', 'updateParticles', 'updateColdMist', 'setColdAir', 'setSunTint', 'setShade', 'refreshOverlay',
  'setContourInterval', 'setBaseTexture', 'setDronePatch', 'setSketch', 'setOutlines', 'setHandles', 'setCameraView', 'setPose', 'topView', 'faceNorth', 'resize', 'setLift', 'setFlyKey', 'setWalkKey',
  'bringAbove', 'resetFlyKeys', 'resetWalkKeys', 'setCameraMode', 'setPlantShade',
  'setBeside', 'showRoads', 'showCars', 'setRoads', 'revealRoads', 'revealRibbons', 'placeRoads', 'disposeCold',
  // What the pointer carries is see-through, and its marks lie on the ground.
  'setGhostPlant', 'setGhostPlants', 'moveGhostPlant', 'setGhostMarks', 'setGhostFurnishings', 'carryAlong',
])
/** The usual light, before a day and an hour are chosen: a clear morning, from the south-east. */
const USUAL_SUN: SunPosition = { azimuth: (125 * Math.PI) / 180, altitude: (36 * Math.PI) / 180 }
const PARTICLES = 5000
/** Still for this long (ms), the view has time to prepare the gestures to come. */
const WARM_UP_AFTER_MS = 700
/** How much shows of what stands on the terrain in the X-ray view. */
const XRAY_OPACITY = 0.3

/** Whether an object and all that holds it are shown. */
function shown(object: THREE.Object3D): boolean {
  for (let at: THREE.Object3D | null = object; at; at = at.parent) if (!at.visible) return false
  return true
}

/** A white disc with a soft rim, tinted by its material. */
function disc(): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const g = canvas.getContext('2d')
  if (g) {
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.arc(32, 32, 30, 0, Math.PI * 2)
    g.fill()
  }
  return new THREE.CanvasTexture(canvas)
}

/** A material see-through for the X-ray view, or back as it was. */
function seeThrough(material: THREE.Material, on: boolean) {
  const kept = material.userData.xray as { transparent: boolean; opacity: number; depthWrite: boolean } | undefined
  if (on && !kept) {
    material.userData.xray = { transparent: material.transparent, opacity: material.opacity, depthWrite: material.depthWrite }
    material.transparent = true
    material.opacity = Math.min(material.opacity, XRAY_OPACITY)
    material.depthWrite = false
    material.needsUpdate = true
  } else if (!on && kept) {
    material.transparent = kept.transparent
    material.opacity = kept.opacity
    material.depthWrite = kept.depthWrite
    delete material.userData.xray
    material.needsUpdate = true
  }
}
// The roof of a building « En projet »: the plum of the brand, lightened.
const PLANNED_ROOF_COLOR = '#b9a9c9'
const WALL_COLOR = '#d8cfc0'
/** An open shelter: how thick its posts and beam are, and how far its floor stands out of the ground (m). */
const POST_M = 0.16
const BEAM_M = 0.2
const FLOOR_M = 0.06
const GLASS_COLOR = '#dfeee8'
const NIGHT_SKY = '#0a1220'
/** Cold-air mist: puffs, and fainter puffs trailing each one. */
const MIST_PUFFS = 900
const MIST_TRAIL = 5
/** At most this many vertices per side for the cold layer's sheets. */
const COLD_SHEET_MAX = 160
const COLD_SHEETS = [0.35, 0.7, 1]
const FROST_RGB = [226, 233, 240]

export type CameraMode = 'chase' | 'orbit'
export type WalkKey = 'up' | 'down' | 'left' | 'right' | 'run'

/** Eye height of a standing adult (m), walking and running speeds (m/s). */
const EYE_HEIGHT = 1.6
const WALK_SPEED = 1.4
const RUN_SPEED = 4
const TURN_SPEED = 1.6

export type SceneGrid = {
  heights: Float32Array
  cols: number
  rows: number
  cellSize: number
  /** Height subtracted from every vertex (keeps float precision). */
  zBase: number
  zMid: number
}

function dataTexture(data: Uint8Array, width: number, height: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, width, height)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

/** A soft round puff of mist. */
function puffTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  if (context) {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.4, 'rgba(255,255,255,0.45)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 64, 64)
  }
  return new THREE.CanvasTexture(canvas)
}

export class ReliefScene {
  container: HTMLElement
  grid: SceneGrid
  exaggeration = 2.5
  particlesOn = true
  size: { width: number; depth: number }
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  world: THREE.Group
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  overlayCanvas: HTMLCanvasElement
  /** Called before each image (simulations, Niva, mist). */
  onFrame: (() => void) | null = null
  /** Draws only when something changed (see `renderLoop.ts`). */
  readonly loop: RenderLoop
  night = false
  cameraMode: CameraMode = 'chase'

  private hemiLight: THREE.HemisphereLight
  private sunLight: THREE.DirectionalLight
  /** The sky and its light (atmosphere.ts), from the sun's altitude. */
  private light: SkyLight = skyLight(USUAL_SUN.altitude)
  /** The sun's direction in the scene (towards it). */
  private sunDirection = new THREE.Vector3(0, 1, 0)
  private sky = new SkyDome()
  private haze: THREE.Fog
  /** What this machine draws: shadows, contact shade (atmosphere.ts). */
  quality: LightQuality = 'high'
  private contactShade: ContactShade | null = null
  /** The scene is drawn off screen, smoothed there, then put on a bare canvas. */
  private offScreen: boolean
  /** The scene without its cars, kept while only they move. */
  private still = new StillImage()
  private pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  private sharpness = new MotionSharpness(this.pixelRatio)
  /** Something that casts a shadow changed since the shadow map was drawn. */
  private shadowsStale = true
  /** What casts the shadows drawn. */
  private casters = new THREE.Box3()
  /** The models the sun last cast the plants from (livingPlants.ts). */
  private plantsCast = -1
  /** The land whose shadows were drawn last, of two side by side: each has its turn. */
  private lastShaded: ReliefScene | null = null
  /** The sides of the terrain, down to the page it stands on. */
  private earth!: EarthCut
  private shadeData: Uint8Array = new Uint8Array(1)
  private shadeTexture!: THREE.DataTexture
  private terrain!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial[]>
  /** The photographs read for it. */
  private pictures: THREE.Texture[] = []
  /** The ground's triangles, tile after tile. */
  private tiles!: TerrainTiles
  /** The finer mesh around the works (detail.ts), in place of the terrain's squares there. */
  private fine: { ground: FineGround; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> } | null = null
  private material!: THREE.MeshStandardMaterial
  private overlayTexture!: THREE.CanvasTexture
  private waterData = new Uint8Array(4)
  private waterTexture!: THREE.DataTexture
  private sunData = new Uint8Array(4)
  private coldData = new Uint8Array(4)
  private coldTexture!: THREE.DataTexture
  private cold: {
    field: ColdAirField
    depth: Float32Array | null
    sheets: { mesh: THREE.Mesh; colors: Float32Array; cells: Int32Array; ground: Float32Array }[]
    mist: THREE.Points
    puffs: { x: Float32Array; z: Float32Array; vx: Float32Array; vz: Float32Array; age: Float32Array; life: Float32Array }
    lastFrame: number
  } | null = null
  private moonlit = false
  private sunTexture!: THREE.DataTexture
  private uniforms!: Record<string, THREE.IUniform>
  /** The drone view laid over the base (droneGround.ts): empty until one is shown. */
  private noDrone = dataTexture(new Uint8Array(4), 1, 1)
  private droneUniforms: Record<string, THREE.IUniform> = {
    uDroneWhole: { value: this.noDrone }, uDroneWholePlace: { value: new THREE.Vector4(0, 0, 1, 1) },
    uDroneNear: { value: this.noDrone }, uDroneNearPlace: { value: new THREE.Vector4(0, 0, 1, 1) },
  }
  private particles!: THREE.Points
  private particlePositions = new Float32Array(PARTICLES * 3)
  private particleAge = new Float32Array(PARTICLES)
  private smoothed: Float32Array | null = null
  private resizeObserver: ResizeObserver
  private lift = 0
  private stars: THREE.Points | null = null
  private orbitLimits: { near: number }
  private blocks: THREE.Mesh | null = null
  private blocksInput: BlocksInput | null = null
  private builtBlocks: { tops: Float32Array; cols: number; rows: number; size: number; cell: number } | null = null
  private blockData: { tops: Float32Array; cols: number; rows: number; size: number; cell: number } | null = null
  private niva: THREE.Group | null = null
  private nivaLights: NivaLights = { low: false, bar: false }
  private nivaBraking = false
  private chaseDistance = 14
  private lastNivaTarget: THREE.Vector3 | null = null
  private onWheel: ((event: WheelEvent) => void) | null = null
  private buildings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial[]> | null = null
  /** Per building vertex: the ground under it and its height above it (real metres). */
  private buildingFoot: Float32Array | null = null
  private buildingRise: Float32Array | null = null
  /** Per vertex of the buildings' mesh: the index of its volume (for a click). */
  private buildingOwner: Int32Array | null = null
  private buildingsOn = true
  /** The roads laid on the terrain, and the cars that pass on them. */
  private roads: RoadLayer | null = null
  private cars: CarLayer | null = null
  private roadsOn = true
  private carsOn = true
  /** The bare ground under the mesh (real altitudes), when it shows the trees and roofs of the surface model. */
  private bareGround: ((x: number, y: number) => number) | null = null
  private plants: PlantLayer | null = null
  /** The plants near the eye, branch by branch: kept from one list of plants to the next. */
  private living: LivingPlants
  /** The models the sun casts the plants from (sunCasters.ts), shared by two lands side by side. */
  private shelf: SunShelf | null = null
  private plantDetail = true
  /** The last image was part of a movement (the time between two says how fast this machine draws). */
  private wasMoving = false
  /** The fences drawn on the map, and whether the drawn elements are shown. */
  private fences: FenceLayer | null = null
  private fencesOn = true
  /** The ponds' water while no rain plays. */
  private stillWater: StillWater | null = null
  /** The pontoons drawn on the map. */
  private pontoons: PontoonLayer | null = null
  /** The silhouettes set down for scale. */
  private figures: FigureLayer | null = null
  /** The library's elements that stand: benches, yurts, steps… */
  private furnishings: FurnishingLayer | null = null
  /** The model carried by the pointer, before it is set down. */
  private ghostFurnishing: FurnishingLayer | null = null
  private guest: SceneGuest | null = null
  /** The paths, tracks and rivers drawn on the map. */
  private ribbons: RoadLayer | null = null
  /** The X-ray view: trees, people, fences and buildings see-through, in their colours. */
  private xray = false
  /** The AI's drafts, as ghosts, and the index in the list given to `setPlants` of each plant of both layers. */
  private draftPlants: PlantLayer | null = null
  private plantIndex: { active: number[]; drafts: number[] } = { active: [], drafts: [] }
  /** The plant carried by the pointer (placed or moved in 3D), and its marks on the ground. */
  private ghost: PlantLayer | null = null
  private ghostMarks: THREE.Group | null = null
  private plantYear = 0
  private plantMonth: number | null = null
  private plantColors: Record<PlantStrata, string> | null = null
  private plantDots = true
  private plantsOn = true
  private walk: {
    x: number
    z: number
    yaw: number
    pitch: number
    keys: Record<WalkKey, boolean>
    ground: (x: number, z: number) => number
    saved: { position: THREE.Vector3; target: THREE.Vector3; near: number; fov: number }
    drag: { id: number; x: number; y: number } | null
  } | null = null
  /** Arrows held in the overview (flyKeys.ts). */
  private fly = noFlyKeys()
  private lastFrame = performance.now()
  /** Lines drawn over the terrain while tracing a work (« Tracer l'eau »), by name. */
  private sketch: THREE.Group | null = null
  private sketchMaterials: LineMaterial[] = []
  /** Outlines that stay beside the sketch: another variant laid over, what teammates selected. */
  private outlines = new Map<string, LineSegments2>()
  private handles: THREE.Group | null = null
  private discTexture: THREE.Texture | null = null
  /** The shaders of what a hand brings, made ahead (`warmUp`), and the wait for a quiet moment. */
  private handKit: HandKit | null = null
  private warming: ReturnType<typeof setTimeout> | undefined
  private walkPointer: { down: (e: PointerEvent) => void; move: (e: PointerEvent) => void; up: (e: PointerEvent) => void } | null = null

  /** The land drawn in the other half of the picture, or the one whose picture this shares (relief/ideas). */
  private beside: ReliefScene | null = null
  private readonly host: ReliefScene | null

  /**
   * `host`: this land takes the other half of that one's picture. One
   * renderer, one eye and one loop for both: moving in one half moves the
   * other, and an image of the two costs about what a whole one does.
   */
  constructor(container: HTMLElement, grid: SceneGrid, host: ReliefScene | null = null) {
    this.container = container
    this.grid = grid
    this.host = host
    const quality = host?.quality ?? lightQuality(thisDevice())
    // Where the image is smoothed off screen (contactShade.ts), the canvas has
    // no samples nor depth of its own: they weighed more than all the plants.
    this.offScreen = host?.offScreen ?? QUALITY[quality].contactShade
    if (host) {
      this.renderer = host.renderer
      this.contactShade = host.contactShade
      this.droneUniforms = host.droneUniforms
      this.living = new LivingPlants(host.living)
      this.living.shareWith(0.5)
    } else {
      this.living = new LivingPlants()
      // No `preserveDrawingBuffer`: nothing reads this canvas back, and keeping
      // the buffer costs a full copy of the image at every frame.
      this.renderer = new THREE.WebGLRenderer({ antialias: !this.offScreen, depth: !this.offScreen })
      this.renderer.setPixelRatio(this.pixelRatio)
      this.renderer.outputColorSpace = THREE.SRGBColorSpace
      installToneCurve(this.renderer)
      this.renderer.shadowMap.type = THREE.PCFShadowMap
      // Drawn again only when what casts them changes (`drawShadows`).
      this.renderer.shadowMap.autoUpdate = false
      container.appendChild(this.renderer.domElement)
      this.renderer.domElement.classList.add('block', 'h-full', 'w-full', 'touch-none')
    }

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(NIGHT_SKY)
    this.world = new THREE.Group()
    this.scene.add(this.world)

    const width = (grid.cols - 1) * grid.cellSize
    const depth = (grid.rows - 1) * grid.cellSize
    this.size = { width, depth }
    const span = Math.max(width, depth)
    this.camera = host?.camera ?? new THREE.PerspectiveCamera(40, 1, Math.max(0.5, span / 400), span * 8)
    this.controls = new OrbitControls(this.camera, host ? container : this.renderer.domElement)
    // Two hands on one camera: both turn around the same point.
    if (host) this.controls.target = host.controls.target
    this.controls.enableDamping = true
    this.controls.maxPolarAngle = Math.PI * 0.47
    this.controls.minDistance = CLOSEST
    // Towards what is under the cursor or between the fingers, not the middle of the screen.
    this.controls.zoomToCursor = true
    this.controls.maxDistance = span * 3
    this.orbitLimits = host?.orbitLimits ?? { near: this.camera.near }

    this.hemiLight = new THREE.HemisphereLight()
    this.sunLight = new THREE.DirectionalLight()
    this.scene.add(this.hemiLight, this.sunLight, this.sunLight.target, this.sky.mesh)
    // The plants as the sun sees them stand there for the time of the shadow map: the image then finds them gone.
    const { shadow } = this.sunLight
    const { updateMatrices } = shadow
    shadow.updateMatrices = (...seen) => {
      updateMatrices.apply(shadow, seen)
      this.living.showCasters(true)
    }
    this.scene.onAfterRender = () => this.living.showCasters(false)
    const { near, far } = hazeRange(span)
    this.haze = new THREE.Fog('#ffffff', near, far)
    this.setQuality(quality)
    this.setSun(null)

    this.overlayCanvas = document.createElement('canvas')
    this.buildTerrain()
    this.buildParticles()
    if (host) this.setExaggeration(host.exaggeration)
    else this.resetView()

    this.loop = host?.loop ?? new RenderLoop((changed) => this.frame(changed))
    this.living.onReady = () => this.loop.invalidate()
    // Every public method that changes the scene asks for a new image, so a
    // new one cannot forget to; the reads below do not.
    for (const name of Object.getOwnPropertyNames(ReliefScene.prototype)) {
      if (SCENE_READS.has(name)) continue
      const method = Object.getOwnPropertyDescriptor(ReliefScene.prototype, name)?.value
      if (typeof method !== 'function') continue
      ;(this as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => {
        const result = method.apply(this, args)
        if (!KEEPS_SHADOWS.has(name)) this.shadowsStale = true
        this.loop.invalidate()
        return result
      }
    }
    this.controls.addEventListener('change', this.onControlsChange)
    // On the container and in the capture phase: before OrbitControls reads the gesture.
    container.addEventListener('wheel', this.onGestureWheel, { capture: true, passive: true })
    container.addEventListener('pointerdown', this.onGestureDown, true)
    window.addEventListener('pointerup', this.onGestureUp, true)
    window.addEventListener('pointercancel', this.onGestureUp, true)
    if (host) container.addEventListener('pointerdown', this.onWalkBeside)
    else {
      document.addEventListener('visibilitychange', this.onVisibility)
      // After three.js's own, set when the renderer was made.
      this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored)
    }

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    if (host) host.setBeside(this)
    else this.resize()
    this.loop.invalidate()
  }

  private onControlsChange = () => this.loop.invalidate()
  private onVisibility = () => this.loop.resume()

  /**
   * The browser took the graphics card back (a tablet does, for a tab left
   * behind) and gives it again: three.js sends everything once more, but the
   * shadows have to be drawn and the photographs read.
   */
  private onContextRestored = () => {
    for (const side of this.sides()) side.shadowsStale = true
    this.still.forget()
    for (const picture of this.pictures) readAgain(picture).then(() => this.loop.invalidate(), () => {})
    this.loop.invalidate()
  }

  // ---- Two lands in one picture (relief/ideas) -------------------------------

  /** `other` has the other half of the picture; null: this one has it all again. */
  private setBeside(other: ReliefScene | null) {
    this.beside = other
    this.living.shareWith(other ? 0.5 : 1)
    // The hands work in the half one sees, not on a canvas that goes on under the other.
    this.controls.connect(other ? this.container : this.renderer.domElement)
    if (!other) {
      this.renderer.setScissorTest(false)
      Object.assign(this.renderer.domElement.style, { position: '', left: '', top: '', width: '', height: '', maxWidth: '' })
    }
    this.resize()
  }

  private veiled = false

  /** A half still being laid is not drawn: a veil covers it (relief/ideas), and the machine works for the other one. */
  veil(on: boolean) {
    this.veiled = on
  }

  /** The halves changed places without changing size: the canvas lies over both again. */
  halvesMoved() {
    this.resize()
    this.loop.invalidate()
  }

  private sides(): ReliefScene[] {
    return this.beside ? [this, this.beside] : [this]
  }

  /** Someone on foot looks around from either half. */
  private onWalkBeside = (event: PointerEvent) => this.host?.walkPointer?.down(event)

  /** Where the canvas lies, from the corner of this half (px): over the two of them. */
  private canvasPlace() {
    const own = this.container.getBoundingClientRect()
    const all = this.sides().map((side) => side.container.getBoundingClientRect())
    const left = Math.min(...all.map((rect) => rect.left))
    const top = Math.min(...all.map((rect) => rect.top))
    return {
      left: left - own.left, top: top - own.top,
      width: Math.round(Math.max(...all.map((rect) => rect.right)) - left), height: Math.round(Math.max(...all.map((rect) => rect.bottom)) - top),
    }
  }

  /** The part of the canvas this land is drawn on (CSS px, from its bottom left corner), null when it has it all. */
  private half(): { x: number; y: number; width: number; height: number } | null {
    if (!this.beside && !this.host) return null
    const canvas = this.renderer.domElement.getBoundingClientRect()
    const own = this.container.getBoundingClientRect()
    return { x: Math.round(own.left - canvas.left), y: Math.round(canvas.bottom - own.bottom), width: Math.round(own.width), height: Math.round(own.height) }
  }

  // ---- Coming close to the ground (orbit.ts) ---------------------------------

  /** Fingers on the screen, by pointer: a pinch aims between the two. */
  private fingers = new Map<number, { clientX: number; clientY: number }>()

  private onGestureWheel = (event: WheelEvent) => this.anchorOrbit(event)

  private onGestureDown = (event: PointerEvent) => {
    if (event.pointerType === 'touch') this.fingers.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY })
    const [a, b] = [...this.fingers.values()]
    this.anchorOrbit(b ? { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 } : undefined)
  }

  private onGestureUp = (event: PointerEvent) => { this.fingers.delete(event.pointerId) }

  /**
   * Puts the point the camera turns around at the distance of the ground
   * under `at` (the middle of the screen by default), so that zooming goes on
   * until that ground and turning or sliding follows it. The Niva keeps its own.
   */
  private anchorOrbit(at?: { clientX: number; clientY: number }) {
    if ((this.host ?? this).walk || this.niva?.parent) return
    const rect = this.container.getBoundingClientRect()
    const middle = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }
    // Under the sky, the ground in the middle of the screen gives the distance.
    const ground = (at && this.groundAt(at)) ?? this.groundAt(middle)
    if (!ground) return
    const { cellSize } = this.grid
    const x = ground.col * cellSize
    const z = ground.row * cellSize
    const { position } = this.camera
    const point = new THREE.Vector3(x - this.size.width / 2, this.drawnHeight(x, z) * this.exaggeration, z - this.size.depth / 2)
    const { x: tx, y: ty, z: tz } = targetAhead(position, this.controls.target, orbitDistance(position.distanceTo(point), this.controls.maxDistance))
    this.controls.target.set(tx, ty, tz)
  }

  /** Before an image of the overview: the camera out of the ground, and nothing cut in front of it. */
  private settleCamera() {
    if (this.walk || this.niva?.parent) return
    const { position } = this.camera
    const { target } = this.controls
    const x = position.x + this.size.width / 2
    const z = position.z + this.size.depth / 2
    const over = x >= 0 && z >= 0 && x <= this.size.width && z <= this.size.depth
    const lift = liftAbove(position.y, over ? Math.max(this.drawnHeight(x, z), this.blockTop(x, z) ?? -Infinity) * this.exaggeration : null)
    // Both rise together: the camera keeps looking the same way.
    position.y += lift
    target.y += lift
    const near = nearPlane(position.distanceTo(target), this.orbitLimits.near)
    if (near === this.camera.near) return
    this.camera.near = near
    this.camera.updateProjectionMatrix()
  }

  /** The mesh: one vertex per cell, two triangles per square. */
  private buildTerrain() {
    const { heights, cols, rows, cellSize, zBase } = this.grid
    const count = cols * rows
    const positions = new Float32Array(count * 3)
    const uvs = new Float32Array(count * 2)
    const elevation = new Float32Array(count)
    const x0 = ((cols - 1) * cellSize) / 2
    const z0 = ((rows - 1) * cellSize) / 2
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c
        positions[i * 3] = c * cellSize - x0
        positions[i * 3 + 1] = heights[i] - zBase
        positions[i * 3 + 2] = r * cellSize - z0
        uvs[i * 2] = c / (cols - 1)
        uvs[i * 2 + 1] = 1 - r / (rows - 1)
        elevation[i] = heights[i]
      }
    }
    this.tiles = cutTiles(cols, rows)
    boundTiles(this.tiles, positions)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('uv', this.host?.terrain.geometry.attributes.uv ?? new THREE.BufferAttribute(uvs, 2))
    geometry.setAttribute('elevation', new THREE.BufferAttribute(elevation, 1))
    geometry.setAttribute('normal', new THREE.BufferAttribute(gridNormals(positions, cols, rows, new Float32Array(count * 3)), 3))
    geometry.setIndex(new THREE.BufferAttribute(tileIndices(this.tiles), 1))
    geometry.computeBoundingSphere()

    // Overlays (axes, depressions, features): a canvas at 2× the grid.
    const scale = Math.max(1, Math.min(OVERLAY_SCALE, OVERLAY_MAX_PX / Math.max(cols, rows)))
    this.overlayCanvas.width = Math.round(cols * scale)
    this.overlayCanvas.height = Math.round(rows * scale)
    this.overlayTexture = new THREE.CanvasTexture(this.overlayCanvas)
    this.overlayTexture.colorSpace = THREE.SRGBColorSpace
    this.overlayTexture.anisotropy = 4

    // Water and sun: RGBA textures refreshed by `updateWater` / `setSunTint`.
    this.waterTexture = dataTexture(this.waterData, 1, 1)
    this.sunTexture = dataTexture(this.sunData, 1, 1)
    this.coldTexture = dataTexture(this.coldData, 1, 1)

    this.shadeTexture = this.makeShade(this.shadeData, 1, 1)

    this.uniforms = {
      uShade: { value: this.shadeTexture },
      uContour: { value: 5 },
      uOverlay: { value: this.overlayTexture },
      uWater: { value: this.waterTexture },
      uSun: { value: this.sunTexture },
      uCold: { value: this.coldTexture },
      ...this.droneUniforms,
    }
    const placeholder = new THREE.DataTexture(new Uint8Array([200, 200, 190, 255]), 1, 1)
    placeholder.needsUpdate = true
    this.material = new THREE.MeshStandardMaterial({ map: placeholder, roughness: 1, metalness: 0 })
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float elevation;\nvarying float vElevation;\nvarying vec2 vGridUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvElevation = elevation;\nvGridUv = uv;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${OVERLAY_DECLARATIONS}\n${DRONE_DECLARATIONS}`)
        .replace('#include <map_fragment>', `#include <map_fragment>\n${DRONE_MIX}\n${OVERLAY_MIX}`)
        .replace('#include <lights_fragment_begin>', SHADED_LIGHTS)
    }
    // A list of one: three.js then draws the groups of the geometry, here the tiles in sight (`showTiles`).
    this.terrain = new THREE.Mesh(geometry, [this.material])
    this.terrain.frustumCulled = false
    // It catches the shadows and casts none: the relief's own comes from the
    // grid (`setShade`), true to the real slopes, not to the exaggerated ones.
    this.terrain.receiveShadow = true
    this.earth = new EarthCut(cols, rows, this.size)
    this.world.add(this.terrain, this.earth.group)
    this.placeEarth()
  }

  private placeEarth() {
    const { heights, zBase } = this.grid
    this.earth.place(this.terrain.geometry.attributes.position.array, (i) => heights[i] - zBase, this.exaggeration)
  }

  private buildParticles() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3))
    geometry.setDrawRange(0, 0)
    this.particles = new THREE.Points(geometry, new THREE.PointsMaterial({
      color: '#e0f2fe', size: 2.5, sizeAttenuation: false, transparent: true, opacity: 0.9,
    }))
    this.particles.frustumCulled = false
    this.world.add(this.particles)
  }

  // ---- The relief in blocks -------------------------------------------------
  //
  // A second, cubic mesh (blocks.ts) replaces the terrain on screen. The
  // overlays (water, sun, axes, features) are read at the same grid
  // coordinates, derived from the position; the smooth terrain stays in
  // place, hidden, for the probe and placing the Niva.

  /** Build (or show again) the blocks; returns the number of faces. */
  showBlocks(input: BlocksInput): number {
    if (this.blocks && this.blocksInput === input) {
      this.revealBlocks()
      return 0
    }
    const g = this.grid
    const x0 = ((g.cols - 1) * g.cellSize) / 2
    const z0 = ((g.rows - 1) * g.cellSize) / 2
    const built = buildBlocks({ ...input, zBase: g.zBase, x0, z0 })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(built.positions, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(built.normals, 3, true))
    geometry.setAttribute('blockUv', new THREE.BufferAttribute(built.uvs, 2))
    geometry.setAttribute('tile', new THREE.BufferAttribute(built.tiles, 1))
    geometry.setIndex(new THREE.BufferAttribute(built.indices, 1))
    geometry.computeBoundingSphere()
    if (this.blocks) {
      this.blocks.geometry.dispose()
      this.blocks.geometry = geometry
    } else {
      this.blocks = new THREE.Mesh(geometry, this.blockMaterial())
      this.world.add(this.blocks)
    }
    this.blocksInput = input
    this.builtBlocks = { tops: built.groundTops, cols: built.cols, rows: built.rows, size: built.size, cell: input.cell }
    this.revealBlocks()
    return built.faces
  }

  private revealBlocks() {
    if (!this.blocks) return
    this.blockData = this.builtBlocks
    this.blocks.visible = true
    this.terrain.visible = false
    this.earth.group.visible = false
    if (this.buildings) this.buildings.visible = false
    this.revealRoads()
  }

  hideBlocks() {
    if (!this.blocks) return
    this.blocks.visible = false
    this.terrain.visible = true
    this.earth.group.visible = true
    this.blockData = null
    if (this.buildings) this.buildings.visible = this.buildingsOn
    this.revealRoads()
  }

  /** The top of the block ground (exaggerated group frame) under a point in metres from the north-west corner, or null outside blocks. */
  private blockTop(x: number, z: number): number | null {
    const data = this.blockData
    if (!data) return null
    const { cell } = data
    const i = Math.min(data.cols - 1, Math.max(0, Math.floor((x + cell / 2) / data.size)))
    const j = Math.min(data.rows - 1, Math.max(0, Math.floor((z + cell / 2) / data.size)))
    return data.tops[j * data.cols + i]
  }

  private blockMaterial(): THREE.MeshStandardMaterial {
    const { canvas, averages } = blockAtlas()
    const atlas = new THREE.CanvasTexture(canvas)
    atlas.colorSpace = THREE.SRGBColorSpace
    atlas.magFilter = THREE.NearestFilter
    atlas.minFilter = THREE.NearestFilter
    atlas.generateMipmaps = false
    atlas.flipY = false
    // The mean colours, linear like the decoded texels.
    const linear: THREE.Color[] = []
    for (let t = 0; t < averages.length / 3; t++) {
      linear.push(new THREE.Color().setRGB(averages[t * 3], averages[t * 3 + 1], averages[t * 3 + 2], THREE.SRGBColorSpace))
    }
    const g = this.grid
    const half = new THREE.Vector2(((g.cols - 1) * g.cellSize) / 2, ((g.rows - 1) * g.cellSize) / 2)
    const uniforms = {
      ...this.uniforms,
      uContour: { value: 0 },
      uAtlas: { value: atlas },
      uTileAverage: { value: linear },
      uHalf: { value: half },
      uSize: { value: half.clone().multiplyScalar(2) },
    }
    const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 })
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
attribute vec2 blockUv;
attribute float tile;
uniform vec2 uHalf;
uniform vec2 uSize;
varying float vElevation;
varying vec2 vGridUv;
varying vec2 vBlockUv;
flat varying int vTile;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vElevation = 0.0;
vGridUv = vec2((position.x + uHalf.x) / uSize.x, 1.0 - (position.z + uHalf.y) / uSize.y);
vBlockUv = blockUv;
vTile = int(tile + 0.5);`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
${OVERLAY_DECLARATIONS}
uniform sampler2D uAtlas;
uniform vec3 uTileAverage[${ATLAS_COLUMNS * ATLAS_ROWS}];
varying vec2 vBlockUv;
flat varying int vTile;`)
        .replace('#include <map_fragment>', `vec2 inTile = vec2(fract(vBlockUv.x), 1.0 - fract(vBlockUv.y));
vec2 cellOf = vec2(float(vTile % ${ATLAS_COLUMNS}), float(vTile / ${ATLAS_COLUMNS}));
vec3 texel = texture2D(uAtlas, (cellOf + inTile) / vec2(${ATLAS_COLUMNS}.0, ${ATLAS_ROWS}.0)).rgb;
// From afar, sixteen pixels per block fall under the pixel: the tile's mean
// colour replaces the shimmer.
vec2 spread = fwidth(vBlockUv) * 16.0;
texel = mix(texel, uTileAverage[vTile], smoothstep(0.6, 1.6, max(spread.x, spread.y)));
diffuseColor.rgb *= texel;
${OVERLAY_MIX}`)
        .replace('#include <lights_fragment_begin>', SHADED_LIGHTS)
    }
    return material
  }

  setBaseTexture(texture: THREE.Texture) {
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.material.map = texture
    this.material.needsUpdate = true
    if (this.buildings) {
      this.buildings.material[0].map = texture
      this.buildings.material[0].needsUpdate = true
    }
  }

  /** A patch of the drone view on the ground and the roofs (null: none). */
  setDronePatch(name: PatchName, canvas: HTMLCanvasElement | null, place: PatchPlace | null = null) {
    const picture = this.droneUniforms[name === 'whole' ? 'uDroneWhole' : 'uDroneNear']
    const at = this.droneUniforms[name === 'whole' ? 'uDroneWholePlace' : 'uDroneNearPlace']
    if (picture.value !== this.noDrone) (picture.value as THREE.Texture).dispose()
    picture.value = this.noDrone
    if (!canvas || !place) return
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    picture.value = texture
    const { width, depth } = this.size
    ;(at.value as THREE.Vector4).set(place.x / width, 1 - (place.y + place.height) / depth, place.width / width, place.height / depth)
  }

  /** Where the middle of the image falls on the ground, and how wide a piece is seen around it. */
  look(): Look {
    const { width, depth } = this.size
    const direction = this.camera.getWorldDirection(new THREE.Vector3())
    const { x, y, z } = this.camera.position
    const ground = (px: number, pz: number) => (this.heightAt(px + width / 2, pz + depth / 2) - this.grid.zBase) * this.exaggeration
    const above = Math.max(1, y - ground(x, z))
    // Towards the horizon, the ground at one's feet counts more than the far end.
    const farthest = Math.max(15, above * 6)
    let distance = farthest
    for (let k = 0, height = y - above; k < 3 && direction.y < -0.02; k++) {
      distance = Math.max(1, Math.min(farthest, (height - y) / direction.y))
      height = ground(x + direction.x * distance, z + direction.z * distance)
    }
    return { x: x + direction.x * distance + width / 2, y: z + direction.z * distance + depth / 2, span: Math.max(30, distance * 2.2) }
  }

  async loadImageTexture(url: string): Promise<THREE.Texture> {
    const texture = await loadGroundPicture(url)
    this.pictures.push(texture)
    return texture
  }

  /** The aerial photo laid on the ground, stamp-size; null until then. */
  photoStamp(): string | null {
    return groundStamp(this.pictures[0])
  }

  canvasTexture(canvas: HTMLCanvasElement): THREE.Texture {
    return new THREE.CanvasTexture(canvas)
  }

  setExaggeration(value: number) {
    this.exaggeration = value
    this.world.scale.y = value
    this.placeEarth()
    this.placeBuildings()
    this.placeRoads()
    this.placePlants()
  }

  // ---- The map's plants, grown to a year ------------------------------------

  /**
   * The plants (grid metres) and the real altitude of the ground under each;
   * null removes them. Drafts (`draft`) go to a see-through layer of their own.
   */
  setPlants(plants: ScenePlant[] | null, altitudes?: Float32Array) {
    for (const layer of [this.plants, this.draftPlants]) {
      if (!layer) continue
      this.scene.remove(layer.group)
      layer.leave()
      this.retire(layer)
    }
    this.plants = null
    this.draftPlants = null
    this.plantIndex = { active: [], drafts: [] }
    if (!plants?.length || !altitudes) return
    const active: number[] = []
    const drafts: number[] = []
    plants.forEach((plant, index) => (plant.draft ? drafts : active).push(index))
    const layer = (indices: number[], ghost: boolean) => {
      if (!indices.length) return null
      const made = new PlantLayer(indices.map((i) => plants[i]), Float32Array.from(indices, (i) => altitudes[i]), { ghost, pencil: ghost && this.draftsInPencil, living: ghost ? null : this.living })
      made.group.visible = this.plantsOn
      made.setDots(this.plantDots)
      this.scene.add(made.group)
      return made
    }
    this.plants = layer(active, false)
    this.draftPlants = layer(drafts, true)
    this.plantIndex = { active, drafts }
    for (const one of this.plantLayers()) one.place(this.plantFrame())
    if (this.xray) this.applyXray()
  }

  private plantLayers(): PlantLayer[] {
    return [this.plants, this.draftPlants, this.ghost].filter((layer): layer is PlantLayer => !!layer)
  }

  /** From the grid's metres to the scene's. */
  private plantFrame() {
    const g = this.grid
    return { x0: ((g.cols - 1) * g.cellSize) / 2, z0: ((g.rows - 1) * g.cellSize) / 2, zBase: g.zBase, exaggeration: this.exaggeration }
  }

  private placePlants() {
    const frame = this.plantFrame()
    for (const layer of this.plantLayers()) layer.place(frame)
    this.fences?.place(frame)
    this.stillWater?.place(frame)
    this.pontoons?.place(frame)
    this.figures?.place(frame)
    this.furnishings?.place(frame)
    this.ghostFurnishing?.place(frame)
    this.guest?.place(frame)
  }

  /**
   * What a part of the page fetched on its own stands on the land (the stakes
   * of relief/fieldDay): it places itself, given how the relief is drawn. The
   * same one given again is only placed again; null takes it away.
   */
  setGuest(guest: SceneGuest | null) {
    if (this.guest !== guest) {
      if (this.guest) this.scene.remove(this.guest.group)
      this.guest = guest
      if (guest) this.scene.add(guest.group)
    }
    guest?.place(this.plantFrame())
  }

  // ---- The fences drawn on the map ----------------------------------------------

  /**
   * The fences (grid metres) standing on the ground given by `groundAt`
   * (real altitudes); null or none removes them.
   */
  setFences(runs: readonly FenceRun[] | null, groundAt?: (x: number, y: number) => number) {
    if (this.fences) {
      this.scene.remove(this.fences.group)
      this.retire(this.fences)
      this.fences = null
    }
    if (!runs?.length || !groundAt) return
    const layer = new FenceLayer(runs, groundAt)
    if (layer.empty) return layer.dispose()
    layer.group.visible = this.fencesOn
    this.fences = layer
    this.scene.add(layer.group)
    layer.place(this.plantFrame())
    if (this.xray) this.applyXray()
  }

  /**
   * The X-ray view (as in SketchUp): what stands on the terrain turns
   * see-through but keeps its colours, so the strata behind a crown, a hedge
   * behind a shed, read through.
   */
  setXray(on: boolean) {
    this.xray = on
    this.applyXray()
  }

  private applyXray() {
    // See-through leaves by the thousand would read as fog: simple shapes there.
    this.living.enabled = this.plantDetail && !this.xray
    const materials: THREE.Material[] = []
    for (const layer of [this.plants, this.draftPlants]) if (layer) materials.push(...layer.materials())
    if (this.fences) materials.push(...this.fences.allMaterials())
    if (this.pontoons) materials.push(...this.pontoons.allMaterials())
    if (this.figures) materials.push(...this.figures.allMaterials())
    if (this.furnishings) materials.push(...this.furnishings.allMaterials())
    if (this.buildings) materials.push(...this.buildings.material)
    for (const material of materials) seeThrough(material, this.xray)
  }

  showFences(on: boolean) {
    this.fencesOn = on
    if (this.fences) this.fences.group.visible = on
    if (this.pontoons) this.pontoons.group.visible = on
    if (this.figures) this.figures.group.visible = on
    if (this.furnishings) this.furnishings.group.visible = on
    this.revealRibbons()
  }

  // ---- The ponds' still water, and the pontoons ----------------------------------

  /** The ponds, full, as flat sheets of water; null or none removes them. */
  setStillWater(ponds: readonly StillPond[] | null) {
    if (ponds?.length && this.stillWater?.follow(ponds)) return
    if (this.stillWater) {
      this.scene.remove(this.stillWater.group)
      this.retire(this.stillWater)
      this.stillWater = null
    }
    if (!ponds?.length) return
    this.stillWater = new StillWater(ponds)
    this.scene.add(this.stillWater.group)
    this.stillWater.place(this.plantFrame())
  }

  /** The pontoons, each at its water's level, on the bed given by `groundAt`; null or none removes them. */
  setPontoons(placed: readonly PlacedPontoon[] | null, groundAt?: (x: number, y: number) => number) {
    if (this.pontoons) {
      this.scene.remove(this.pontoons.group)
      this.retire(this.pontoons)
      this.pontoons = null
    }
    if (!placed?.length || !groundAt) return
    this.pontoons = new PontoonLayer(placed, groundAt)
    this.pontoons.group.visible = this.fencesOn
    this.scene.add(this.pontoons.group)
    this.pontoons.place(this.plantFrame())
    if (this.xray) this.applyXray()
  }

  // ---- The silhouettes set down for scale ------------------------------------------

  /** The silhouettes (grid metres) on the ground given by `groundAt`; null or none removes them. */
  setFigures(spots: readonly FigureSpot[] | null, groundAt?: (x: number, y: number) => number) {
    if (this.figures) {
      this.scene.remove(this.figures.group)
      this.retire(this.figures)
      this.figures = null
    }
    if (!spots?.length || !groundAt) return
    const layer = new FigureLayer(spots, groundAt)
    if (layer.empty) return layer.dispose()
    layer.group.visible = this.fencesOn
    this.figures = layer
    this.scene.add(layer.group)
    layer.place(this.plantFrame())
    if (this.xray) this.applyXray()
  }

  /** The map element (its id) of the silhouette under a pointer, or null. */
  pickFigure(event: { clientX: number; clientY: number }): number | null {
    if (!this.figures || !this.figures.group.visible) return null
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(this.pointer(event), this.camera)
    return this.figures.pick(raycaster)
  }

  // ---- The library's elements ------------------------------------------------------

  /** The elements that stand (grid metres) on the ground given by `groundAt`; null or none removes them. */
  setFurnishings(items: readonly Furnishing[] | null, groundAt?: (x: number, y: number) => number) {
    if (this.furnishings) {
      this.scene.remove(this.furnishings.group)
      this.retire(this.furnishings)
      this.furnishings = null
    }
    if (!items?.length || !groundAt) return
    const layer = new FurnishingLayer(items, groundAt)
    if (layer.empty) return layer.dispose()
    layer.group.visible = this.fencesOn
    this.furnishings = layer
    this.scene.add(layer.group)
    layer.place(this.plantFrame())
    if (this.xray) this.applyXray()
  }

  /** The model of an element not set down yet, see-through; null removes it. */
  setGhostFurnishings(items: readonly Furnishing[] | null, groundAt?: (x: number, y: number) => number) {
    if (this.ghostFurnishing) {
      this.scene.remove(this.ghostFurnishing.group)
      this.ghostFurnishing.dispose()
      this.ghostFurnishing = null
    }
    if (!items?.length || !groundAt) return
    const layer = new FurnishingLayer(items, groundAt)
    if (layer.empty) return layer.dispose()
    for (const material of layer.allMaterials()) {
      material.transparent = true
      material.opacity = 0.72
    }
    this.ghostFurnishing = layer
    this.scene.add(layer.group)
    layer.group.traverse((object) => { object.receiveShadow = true })
    layer.place(this.plantFrame())
  }

  /** The paths, tracks and rivers drawn on the map, laid on the ground; null or none removes them. */
  setRibbons(roads: readonly Road[] | null) {
    if (this.ribbons) {
      this.world.remove(this.ribbons.mesh)
      this.retire(this.ribbons)
      this.ribbons = null
    }
    if (!roads?.length) return
    this.ribbons = new RoadLayer(roads, this.size, this.uniforms)
    // Over the roads around the map.
    this.ribbons.mesh.renderOrder = -9
    this.world.add(this.ribbons.mesh)
    this.ribbons.place((x, y) => this.roadGround(x, y), this.exaggeration)
    this.revealRibbons()
  }

  private revealRibbons() {
    if (this.ribbons) this.ribbons.mesh.visible = this.fencesOn && this.terrain.visible
  }

  /** The map element (its id) standing under a pointer, or null. */
  pickFurnishing(event: { clientX: number; clientY: number }): number | null {
    if (!this.furnishings || !this.furnishings.group.visible) return null
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(this.pointer(event), this.camera)
    return this.furnishings.pick(raycaster)
  }

  setPlantYear(year: number) {
    this.plantYear = year
    for (const layer of this.plantLayers()) layer.setYear(year)
  }

  setPlantColors(colors: Record<PlantStrata, string>) {
    this.plantColors = colors
    for (const layer of this.plantLayers()) layer.setColors(colors)
  }

  /** The AI's proposals are drawn in pencil: seen from afar, none passes for a plant of the plan. */
  draftsInPencil = false

  /**
   * How much of each plant (index in the list given to `setPlants`) stands in
   * another's shadow at the sun's instant, 0 to 1; null lights them all.
   * The AI's drafts and the plant being carried stay as they are.
   */
  setPlantShade(shade: Float32Array | null) {
    if (!this.plants) return
    this.plants.setShade(shade ? Float32Array.from(this.plantIndex.active, (i) => shade[i] ?? 0) : null)
  }

  /** Flowers and fruits on the crowns, or sober trees without them. */
  setPlantDots(on: boolean) {
    this.plantDots = on
    for (const layer of this.plantLayers()) layer.setDots(on)
  }

  /** The plants as they look in `month` (1 = 1 January … 13 = 31 December). */
  setPlantMonth(month: number) {
    this.plantMonth = month
    for (const layer of this.plantLayers()) layer.setMonth(month)
  }

  /** The plants near the eye branch by branch, or all of them as simple shapes. */
  setPlantDetail(on: boolean) {
    // Asked for again: another chance, even on a machine that struggled with them.
    if (on && !this.plantDetail) detailGovernor().reset()
    this.plantDetail = on
    this.living.enabled = on && !this.xray
  }

  /** Whether every plant in sight has its final look (read by the captures). */
  plantsSettled(): boolean {
    return this.living.settled
  }

  showPlants(on: boolean) {
    this.plantsOn = on
    for (const layer of [this.plants, this.draftPlants]) if (layer) layer.group.visible = on
  }

  /**
   * The plant the pointer carries (placed or moved in 3D), see-through, at
   * the year shown; null takes it away with its marks.
   */
  setGhostPlant(plant: ScenePlant | null, altitude = 0) {
    this.setGhostPlants(plant ? [plant] : [], [altitude])
  }

  /**
   * Several of them at once: a row or a patch under the hand that draws
   * (relief/stroke). `vivid`: it must show among the trees of a grown garden
   * and over a bare winter one: brighter, less see-through, always in leaf.
   */
  setGhostPlants(plants: readonly ScenePlant[], altitudes: readonly number[], vivid = false) {
    if (this.ghost) {
      this.scene.remove(this.ghost.group)
      this.ghost.dispose()
      this.ghost = null
    }
    this.setGhostMarks(null)
    if (!plants.length) return
    this.ghost = new PlantLayer(plants.map((plant) => ({ ...plant })), Float32Array.from(altitudes), { ghost: true })
    if (this.plantColors) this.ghost.setColors(this.plantColors)
    const month = this.plantMonth ?? todaysSeasonMonth()
    if (vivid && (month < 5 || month > 11)) this.ghost.setMonth(7)
    else if (this.plantMonth != null) this.ghost.setMonth(month)
    this.ghost.setDots(this.plantDots)
    this.scene.add(this.ghost.group)
    this.ghost.group.traverse((object) => {
      object.receiveShadow = !vivid
      const material = vivid && object instanceof THREE.Mesh ? object.material : null
      if (material instanceof THREE.MeshStandardMaterial) {
        material.opacity = 0.86
        material.emissive.set(NATURAL_GREENS.shrub)
        material.emissiveIntensity = 0.45
      }
    })
    this.ghost.place(this.plantFrame())
    this.ghost.setYear(this.plantYear)
  }

  /**
   * What the empty hand carries (relief/repair) follows it: plants by their
   * rank in those given to `setPlants`, benches and figures by their element.
   * The shadows are drawn again when `shadows` asks: it costs a second
   * drawing of every plant.
   */
  carryAlong({ plants, ids, place, turn, groundAt, shadows }: CarriedAlong) {
    for (const [layer, ranks] of [[this.plants, this.plantIndex.active], [this.draftPlants, this.plantIndex.drafts]] as const) {
      if (!layer || !plants.length) continue
      const own = plants.flatMap((move) => { const index = ranks.indexOf(move.index); return index < 0 ? [] : [{ ...move, index }] })
      if (own.length) layer.moveMany(own)
    }
    this.furnishings?.carry(ids, place, turn, groundAt)
    this.figures?.carry(ids, place, groundAt)
    if (shadows) this.shadowsStale = true
  }

  moveGhostPlant(x: number, y: number, altitude: number, index = 0) {
    this.ghost?.moveTo(index, x, y, altitude)
  }

  /**
   * Marks on the ground under the carried plant: its crown's footprint
   * (a ring in the colour of how well the spot suits it) and its shadow at
   * noon in December. Points in grid metres with their real altitude.
   */
  setGhostMarks(marks: {
    ring: Array<{ x: number; y: number; z: number }>
    ringColor: string
    shadow: Array<{ x: number; y: number; z: number }>
  } | null) {
    if (this.ghostMarks) {
      this.scene.remove(this.ghostMarks)
      this.ghostMarks.traverse((object) => {
        const mesh = object as THREE.Mesh
        mesh.geometry?.dispose()
        ;(mesh.material as THREE.Material | undefined)?.dispose()
      })
      this.ghostMarks = null
    }
    if (!marks) return
    const g = this.grid
    const x0 = ((g.cols - 1) * g.cellSize) / 2
    const z0 = ((g.rows - 1) * g.cellSize) / 2
    // A few centimetres (times the exaggeration) above the ground, not to sink in it.
    const lift = 0.15
    const local = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x - x0, (p.z - g.zBase) * this.exaggeration + lift, p.y - z0)
    const group = new THREE.Group()
    group.renderOrder = 2
    if (marks.shadow.length > 2) {
      // A fan from the middle of the shadow, its rim draped on the relief.
      const centre = marks.shadow.reduce((sum, p) => ({ x: sum.x + p.x / marks.shadow.length, y: sum.y + p.y / marks.shadow.length, z: sum.z + p.z / marks.shadow.length }), { x: 0, y: 0, z: 0 })
      const vertices: number[] = []
      const c = local(centre)
      for (let i = 0; i < marks.shadow.length; i++) {
        const a = local(marks.shadow[i])
        const b = local(marks.shadow[(i + 1) % marks.shadow.length])
        vertices.push(c.x, c.y, c.z, b.x, b.y, b.z, a.x, a.y, a.z)
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
      const material = new THREE.MeshBasicMaterial({ color: '#2b2940', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide })
      group.add(new THREE.Mesh(geometry, material))
    }
    if (marks.ring.length > 2) {
      const geometry = new THREE.BufferGeometry().setFromPoints([...marks.ring, marks.ring[0]].map(local))
      const material = new THREE.LineBasicMaterial({ color: marks.ringColor, transparent: true, opacity: 0.95, depthTest: false })
      const line = new THREE.Line(geometry, material)
      line.renderOrder = 3
      group.add(line)
      const fill = new THREE.BufferGeometry()
      const c = local(marks.ring.reduce((sum, p) => ({ x: sum.x + p.x / marks.ring.length, y: sum.y + p.y / marks.ring.length, z: sum.z + p.z / marks.ring.length }), { x: 0, y: 0, z: 0 }))
      const vertices: number[] = []
      for (let i = 0; i < marks.ring.length; i++) {
        const a = local(marks.ring[i])
        const b = local(marks.ring[(i + 1) % marks.ring.length])
        vertices.push(c.x, c.y, c.z, b.x, b.y, b.z, a.x, a.y, a.z)
      }
      fill.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
      group.add(new THREE.Mesh(fill, new THREE.MeshBasicMaterial({ color: marks.ringColor, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })))
    }
    this.ghostMarks = group
    this.scene.add(group)
  }

  /** The building (index in the volumes given to `setBuildings`) under a pointer, or null. */
  pickBuilding(event: { clientX: number; clientY: number }): number | null {
    if (!this.buildings || !this.buildings.visible || !this.buildingOwner) return null
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(this.pointer(event), this.camera)
    const [hit] = raycaster.intersectObject(this.buildings, false)
    if (!hit?.face) return null
    return this.buildingOwner[hit.face.a] ?? null
  }

  /** The plant (index in the list given to `setPlants`) under a pointer, drafts included, or null. */
  pickPlant(event: { clientX: number; clientY: number }): number | null {
    if (!this.plantsOn || (!this.plants && !this.draftPlants)) return null
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(this.pointer(event), this.camera)
    const active = this.plants?.pick(raycaster) ?? null
    if (active != null) return this.plantIndex.active[active] ?? null
    const draft = this.draftPlants?.pick(raycaster) ?? null
    return draft != null ? this.plantIndex.drafts[draft] ?? null : null
  }

  private pointer(event: { clientX: number; clientY: number }): THREE.Vector2 {
    const rect = this.container.getBoundingClientRect()
    return new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
  }

  // ---- On foot, at eye level --------------------------------------------------
  //
  // The camera stands 1.6 m above the real ground (`ground`, altitude in
  // metres at a point of the local frame, x east and z south from the
  // north-west corner) and walks: arrows or W A S D (Z Q S D on a French
  // keyboard, same keys), Shift to run, a drag to look around.

  get walking(): boolean { return !!this.walk }

  startWalk(x: number, z: number, yaw: number, ground: (x: number, z: number) => number) {
    if (this.walk) this.stopWalk()
    this.walk = {
      x, z, yaw, pitch: -0.05, ground,
      keys: { up: false, down: false, left: false, right: false, run: false },
      saved: { position: this.camera.position.clone(), target: this.controls.target.clone(), near: this.camera.near, fov: this.camera.fov },
      drag: null,
    }
    this.controls.enabled = false
    this.camera.near = 0.1
    this.camera.fov = 60
    this.camera.updateProjectionMatrix()
    const canvas = this.container
    const walk = () => this.walk
    this.walkPointer = {
      down: (e) => {
        const w = walk()
        if (w) w.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
        this.loop.invalidate()
      },
      move: (e) => {
        const w = walk()
        if (!w?.drag || w.drag.id !== e.pointerId) return
        // Drag the view: the world follows the finger.
        w.yaw -= ((e.clientX - w.drag.x) / canvas.clientHeight) * 1.8
        w.pitch = Math.max(-1.2, Math.min(1.2, w.pitch + ((e.clientY - w.drag.y) / canvas.clientHeight) * 1.8))
        w.drag.x = e.clientX
        w.drag.y = e.clientY
      },
      up: (e) => { const w = walk(); if (w?.drag?.id === e.pointerId) w.drag = null },
    }
    canvas.addEventListener('pointerdown', this.walkPointer.down)
    window.addEventListener('pointermove', this.walkPointer.move)
    window.addEventListener('pointerup', this.walkPointer.up)
    window.addEventListener('pointercancel', this.walkPointer.up)
    this.updateWalk(0)
  }

  stopWalk() {
    const walk = this.walk
    if (!walk) return
    this.walk = null
    if (this.walkPointer) {
      this.container.removeEventListener('pointerdown', this.walkPointer.down)
      window.removeEventListener('pointermove', this.walkPointer.move)
      window.removeEventListener('pointerup', this.walkPointer.up)
      window.removeEventListener('pointercancel', this.walkPointer.up)
      this.walkPointer = null
    }
    this.camera.near = walk.saved.near
    this.camera.fov = walk.saved.fov
    this.camera.updateProjectionMatrix()
    this.camera.position.copy(walk.saved.position)
    this.controls.target.copy(walk.saved.target)
    this.controls.enabled = this.cameraMode !== 'chase' || !this.niva?.parent
    this.controls.update()
  }

  setWalkKey(key: WalkKey, down: boolean) {
    if (this.walk) this.walk.keys[key] = down
  }

  resetWalkKeys() {
    if (this.walk) for (const key of Object.keys(this.walk.keys) as WalkKey[]) this.walk.keys[key] = false
  }

  /** An arrow (or Shift) pressed or released in the overview: slide, turn, come closer. */
  setFlyKey(key: FlyKey, down: boolean) {
    if (down && !this.fly[key]) this.anchorOrbit()
    this.fly[key] = down
  }

  resetFlyKeys() {
    this.fly = noFlyKeys()
  }

  /** Where the walker stands and looks: metres from the north-west corner, heading clockwise from north. */
  walkPosition(): { x: number; z: number; heading: number } | null {
    return this.walk ? { x: this.walk.x, z: this.walk.z, heading: -this.walk.yaw } : null
  }

  private updateWalk(dt: number) {
    const w = this.walk
    if (!w) return
    const g = this.grid
    const width = (g.cols - 1) * g.cellSize
    const depth = (g.rows - 1) * g.cellSize
    const { keys } = w
    if (keys.left) w.yaw += TURN_SPEED * dt
    if (keys.right) w.yaw -= TURN_SPEED * dt
    const step = ((keys.up ? 1 : 0) - (keys.down ? 1 : 0)) * (keys.run ? RUN_SPEED : WALK_SPEED) * dt
    // yaw 0 looks north (−z); positive turns left (towards the west).
    w.x = Math.max(0, Math.min(width, w.x - Math.sin(w.yaw) * step))
    w.z = Math.max(0, Math.min(depth, w.z - Math.cos(w.yaw) * step))
    const x0 = width / 2
    const z0 = depth / 2
    const eye = (w.ground(w.x, w.z) - g.zBase) * this.exaggeration + EYE_HEIGHT
    this.camera.position.set(w.x - x0, eye, w.z - z0)
    const look = new THREE.Vector3(-Math.sin(w.yaw) * Math.cos(w.pitch), Math.sin(w.pitch), -Math.cos(w.yaw) * Math.cos(w.pitch))
    this.controls.target.copy(this.camera.position).add(look)
    this.camera.lookAt(this.controls.target)
  }

  // ---- Buildings ----------------------------------------------------------
  //
  // Clean volumes (footprint, walls and a roof read from the surface model:
  // flat, gable or single slope) standing on the exaggerated relief at
  // their real height: the group multiplies every height by the
  // exaggeration, so the rise is divided beforehand. Roofs are draped with
  // the terrain's base (the ortho shows the real roof), walls are plain.

  /** Build the buildings' mesh from their volumes (grid metres); null removes it. */
  setBuildings(volumes: BuildingVolume[] | null) {
    if (this.buildings) {
      this.world.remove(this.buildings)
      const { geometry, material } = this.buildings
      this.retire(geometry, ...material)
      this.buildings = null
    }
    if (!volumes?.length) return
    const { width, depth } = this.size
    const x0 = width / 2
    const z0 = depth / 2
    const positions: number[] = []
    const uvs: number[] = []
    const foot: number[] = []
    const rise: number[] = []
    const owner: number[] = []
    let current = 0
    const roofIndices: number[] = []
    const plannedRoofIndices: number[] = []
    const wallIndices: number[] = []
    const glassIndices: number[] = []
    const vertex = (x: number, y: number, base: number, up: number) => {
      positions.push(x - x0, 0, y - z0)
      uvs.push(x / width, 1 - y / depth)
      foot.push(base - this.grid.zBase)
      rise.push(up)
      owner.push(current)
      return positions.length / 3 - 1
    }
    const signedArea = (ring: Array<{ x: number; y: number }>) => {
      let area = 0
      for (let k = 0; k < ring.length; k++) {
        const a = ring[k]
        const b = ring[(k + 1) % ring.length]
        area += a.x * b.y - b.x * a.y
      }
      return area
    }
    for (const [index, volume] of volumes.entries()) {
      current = index
      // A building still in project: the ortho shows the ground there, so its roof is plain.
      // A greenhouse: glass or plastic, roof and walls see-through.
      const roofs = volume.glazing ? glassIndices : volume.planned || volume.unseen ? plannedRoofIndices : roofIndices
      const walls = volume.glazing ? glassIndices : wallIndices
      for (const shell of volume.shells) {
        if (shell.ring.length < 3) continue
        // Roof: planar faces (one, or two along a ridge), facing up.
        for (const face of shell.faces) {
          const contour = face.map((p) => new THREE.Vector2(p.x, p.y))
          if (Math.abs(signedArea(face)) < 1e-6) continue
          const first = positions.length / 3
          for (const p of face) vertex(p.x, p.y, volume.base, p.h)
          for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
            // Facing up: (b − a) × (c − a) points to +y.
            const [p, q, r] = [face[a], face[b], face[c]]
            const up = (q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y)
            if (up > 0) roofs.push(first + a, first + b, first + c)
            else roofs.push(first + a, first + c, first + b)
          }
        }
        // A building of the region's 3D model: its measured roof surfaces
        // (holes included), and a wall from the ground under each free edge.
        for (const { outer, holes } of shell.polygons ?? []) {
          if (Math.abs(signedArea(outer)) < 1e-6) continue
          const all = [outer, ...holes].flat()
          const first = positions.length / 3
          for (const p of all) vertex(p.x, p.y, volume.base, p.h)
          const contour = outer.map((p) => new THREE.Vector2(p.x, p.y))
          const holeContours = holes.map((hole) => hole.map((p) => new THREE.Vector2(p.x, p.y)))
          for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, holeContours)) {
            const [p, q, r] = [all[a], all[b], all[c]]
            const up = (q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y)
            if (up > 0) roofs.push(first + a, first + b, first + c)
            else roofs.push(first + a, first + c, first + b)
          }
        }
        if (shell.edges) {
          for (const [a, b] of shell.edges) {
            const a0 = vertex(a.x, a.y, volume.base, 0)
            const b0 = vertex(b.x, b.y, volume.base, 0)
            const a1 = vertex(a.x, a.y, volume.base, a.h)
            const b1 = vertex(b.x, b.y, volume.base, b.h)
            walls.push(a0, a1, b0, b0, a1, b1)
          }
          continue
        }
        // Walls up to the roof at each corner (gable ends included), one
        // winding for all rings so that they face outwards.
        const points = signedArea(shell.ring) > 0 ? shell.ring : [...shell.ring].reverse()
        if (volume.open) {
          this.standOnPosts(points, volume, vertex, wallIndices)
          continue
        }
        for (let k = 0; k < points.length; k++) {
          const a = points[k]
          const b = points[(k + 1) % points.length]
          const a0 = vertex(a.x, a.y, volume.base, Math.min(volume.bottom, a.top))
          const b0 = vertex(b.x, b.y, volume.base, Math.min(volume.bottom, b.top))
          const a1 = vertex(a.x, a.y, volume.base, a.top)
          const b1 = vertex(b.x, b.y, volume.base, b.top)
          walls.push(a0, a1, b0, b0, a1, b1)
        }
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2))
    geometry.setIndex([...roofIndices, ...wallIndices, ...plannedRoofIndices, ...glassIndices])
    geometry.addGroup(0, roofIndices.length, 0)
    geometry.addGroup(roofIndices.length, wallIndices.length, 1)
    geometry.addGroup(roofIndices.length + wallIndices.length, plannedRoofIndices.length, 2)
    geometry.addGroup(roofIndices.length + wallIndices.length + plannedRoofIndices.length, glassIndices.length, 3)
    const roof = new THREE.MeshStandardMaterial({ map: this.material.map, roughness: 1, metalness: 0, side: THREE.DoubleSide })
    roof.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.droneUniforms)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${DRONE_DECLARATIONS}`)
        .replace('#include <map_fragment>', `#include <map_fragment>\n${DRONE_MIX}`)
    }
    const walls = new THREE.MeshStandardMaterial({ color: WALL_COLOR, roughness: 1, metalness: 0, side: THREE.DoubleSide })
    const plannedRoof = new THREE.MeshStandardMaterial({ color: PLANNED_ROOF_COLOR, roughness: 1, metalness: 0, side: THREE.DoubleSide })
    // Glass catches a little sky; plastic and polycarbonate are milkier. One
    // shared pane colour keeps a single material for all greenhouses.
    const glass = new THREE.MeshStandardMaterial({
      color: GLASS_COLOR, roughness: 0.15, metalness: 0, side: THREE.DoubleSide,
      transparent: true, opacity: 0.32, depthWrite: false,
    })
    this.buildings = new THREE.Mesh(geometry, [roof, walls, plannedRoof, glass])
    if (glassIndices.length) letSunThrough(this.buildings, 3)
    this.buildingFoot = new Float32Array(foot)
    this.buildingRise = new Float32Array(rise)
    this.buildingOwner = Int32Array.from(owner)
    this.buildings.visible = this.buildingsOn && this.terrain.visible
    this.world.add(this.buildings)
    this.placeBuildings()
    if (this.xray) this.applyXray()
  }

  /** An open shelter: its posts, the beam its roof rests on, and the level floor under it. */
  private standOnPosts(
    ring: ReadonlyArray<{ x: number; y: number; top: number }>, { base, foot = 0, unseen }: BuildingVolume,
    vertex: (x: number, y: number, base: number, up: number) => number, walls: number[],
  ) {
    const wall = (a: { x: number; y: number }, b: { x: number; y: number }, from: [number, number], to: [number, number]) => {
      const [a0, b0, a1, b1] = [vertex(a.x, a.y, base, from[0]), vertex(b.x, b.y, base, from[1]), vertex(a.x, a.y, base, to[0]), vertex(b.x, b.y, base, to[1])]
      walls.push(a0, a1, b0, b0, a1, b1)
    }
    ring.forEach((a, k) => {
      const b = ring[(k + 1) % ring.length]
      wall(a, b, [Math.max(0, a.top - BEAM_M), Math.max(0, b.top - BEAM_M)], [a.top, b.top])
      if (unseen) wall(a, b, [-FLOOR_M, -FLOOR_M], [FLOOR_M, FLOOR_M])
    })
    const half = POST_M / 2
    for (const { x, y, top } of postsOf(ring)) {
      const feet = [{ x: x - half, y: y - half }, { x: x + half, y: y - half }, { x: x + half, y: y + half }, { x: x - half, y: y + half }]
      feet.forEach((a, k) => wall(a, feet[(k + 1) % 4], [foot, foot], [top, top]))
    }
    // Drawn on the 3D view, the ground under it is levelled: its floor shows.
    if (!unseen) return
    const first = ring.map((p) => vertex(p.x, p.y, base, FLOOR_M))[0]
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring.map((p) => new THREE.Vector2(p.x, p.y)), [])) walls.push(first + a, first + c, first + b)
  }

  showBuildings(on: boolean) {
    this.buildingsOn = on
    if (this.buildings) this.buildings.visible = on && this.terrain.visible
  }

  private placeBuildings() {
    if (!this.buildings || !this.buildingFoot || !this.buildingRise) return
    const positions = this.buildings.geometry.attributes.position.array as Float32Array
    const ex = this.exaggeration || 1
    for (let i = 0; i < this.buildingFoot.length; i++) positions[i * 3 + 1] = this.buildingFoot[i] + this.buildingRise[i] / ex
    this.buildings.geometry.attributes.position.needsUpdate = true
    // No vertex is shared between two faces: flat shading, recomputed for
    // the slopes of the exaggeration at hand.
    this.buildings.geometry.computeVertexNormals()
    this.buildings.geometry.computeBoundingSphere()
  }

  // ---- Roads and cars --------------------------------------------------------

  /** The roads (grid metres) laid on the terrain; null or none removes them, and their cars. */
  setRoads(roads: readonly Road[] | null) {
    if (this.roads) {
      this.world.remove(this.roads.mesh)
      this.roads.dispose()
      this.roads = null
    }
    if (this.cars) {
      this.scene.remove(this.cars.group)
      this.cars.dispose()
      this.cars = null
    }
    if (!roads?.length) return
    this.roads = new RoadLayer(roads, this.size, this.uniforms)
    this.cars = new CarLayer()
    this.world.add(this.roads.mesh)
    this.scene.add(this.cars.group)
    this.placeRoads()
    this.revealRoads()
  }

  showRoads(on: boolean) {
    this.roadsOn = on
    this.revealRoads()
  }

  showCars(on: boolean) {
    this.carsOn = on
    this.revealRoads()
  }

  /** The relief in blocks has its own paths. */
  private revealRoads() {
    const on = this.roadsOn && this.terrain.visible
    if (this.roads) this.roads.mesh.visible = on
    this.revealRibbons()
    if (this.cars) this.cars.group.visible = on && this.carsOn
  }

  private placeRoads() {
    this.roads?.place((x, y) => this.roadGround(x, y), this.exaggeration)
    this.ribbons?.place((x, y) => this.roadGround(x, y), this.exaggeration)
  }

  /** The height of the ground a road lies on (above `zBase`): the drawn triangles themselves, so that it never sinks into them. */
  private roadGround(x: number, y: number): number {
    const g = this.grid
    if (this.bareGround) return this.bareGround(x, y) - g.zBase
    return this.drawnHeight(x, y)
  }

  /** The cars where they are at `now` (seconds); true when that changes the image. */
  updateCars(traffic: Traffic, now: number): boolean {
    if (!this.cars || !this.roads) return false
    const { roads, exaggeration, size } = this
    return this.roads.mesh.visible && this.cars.update(traffic.cars, now, this.camera, {
      place: (x, y) => new THREE.Vector3(x - size.width / 2, (roads.deck(x, y) ?? this.roadGround(x, y)) * exaggeration, y - size.depth / 2),
      sun: this.night || this.sunDirection.y < 0.02 ? null : this.sunDirection,
      lit: this.night || this.sunDirection.y < 0.12,
    })
  }

  /**
   * Replace the mesh heights (bare terrain ↔ trees and roofs) without
   * rebuilding; `bareGround` when they are not the ground's. `fine` is the
   * ground around the works at a finer step, and `rise` what stands on it.
   */
  setHeights(heights: ArrayLike<number>, bareGround: ((x: number, y: number) => number) | null = null,
    fine: FineGround | null = null, rise: ((x: number, y: number) => number) | null = null) {
    this.bareGround = bareGround
    const { zBase } = this.grid
    const geometry = this.terrain.geometry
    const positions = geometry.attributes.position.array as Float32Array
    const elevation = geometry.attributes.elevation.array as Float32Array
    for (let i = 0; i < heights.length; i++) {
      positions[i * 3 + 1] = heights[i] - zBase
      elevation[i] = heights[i]
    }
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.elevation.needsUpdate = true
    // The whole mesh gives the normals; the refined squares leave it after.
    if (this.fine) this.fillSquares(this.fine.ground.squares, true)
    gridNormals(positions, this.grid.cols, this.grid.rows, geometry.attributes.normal.array as Float32Array)
    geometry.attributes.normal.needsUpdate = true
    geometry.computeBoundingSphere()
    boundTiles(this.tiles, positions)
    this.layFine(fine, rise)
    this.placeEarth()
    this.placeRoads()
  }

  /** Draws the terrain's squares, or leaves them to the finer mesh. */
  private fillSquares(squares: ArrayLike<number>, drawn: boolean) {
    const { cols } = this.grid
    const index = this.terrain.geometry.index!
    const array = index.array as Uint32Array
    for (let k = 0; k < squares.length; k++) {
      const vertices = squareIndices(cols, squares[k])
      const at = this.tiles.ranks[squares[k]] * 6
      // Six times the same vertex: triangles without area, drawn as nothing.
      if (drawn) array.set(vertices, at)
      else array.fill(vertices[0], at, at + 6)
    }
    index.needsUpdate = true
  }

  /** Has the ground drawn where `seen` says so, and nowhere else (terrainTiles.ts). */
  private showTiles(seen: (box: THREE.Box3) => boolean) {
    const scale = this.world.scale.y
    const box = new THREE.Box3()
    const { geometry } = this.terrain
    geometry.clearGroups()
    for (const { start, count } of seenRuns(this.tiles, (at, boxes) => {
      box.min.set(boxes[at], boxes[at + 1] * scale, boxes[at + 2])
      box.max.set(boxes[at + 3], boxes[at + 4] * scale, boxes[at + 5])
      return seen(box)
    }, this.beside || this.host ? MOST_RUNS_BESIDE : MOST_RUNS)) geometry.addGroup(start, count, 0)
  }

  /** The finer mesh, its heights joined to the terrain's along the seam. */
  private layFine(ground: FineGround | null, rise: ((x: number, y: number) => number) | null) {
    if (this.fine && this.fine.ground !== ground) {
      this.terrain.remove(this.fine.mesh)
      this.fine.mesh.geometry.dispose()
      this.fine = null
    }
    if (!ground) return
    const g = this.grid
    const { x, y, weight, ids, cuts, squares } = ground
    const count = x.length
    if (!this.fine) {
      const side = cuts + 1
      const indices = new Uint32Array(squares.length * cuts * cuts * 6)
      let at = 0
      for (let k = 0; k < squares.length; k++) {
        for (let j = 0; j < cuts; j++) {
          for (let i = 0; i < cuts; i++) {
            const slot = (k * side + j) * side + i
            const [a, b, d, e] = [ids[slot], ids[slot + 1], ids[slot + side], ids[slot + side + 1]]
            indices[at++] = a; indices[at++] = d; indices[at++] = b
            indices[at++] = b; indices[at++] = d; indices[at++] = e
          }
        }
      }
      const uvs = new Float32Array(count * 2)
      for (let i = 0; i < count; i++) {
        uvs[i * 2] = x[i] / this.size.width
        uvs[i * 2 + 1] = 1 - y[i] / this.size.depth
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
      geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
      geometry.setAttribute('elevation', new THREE.BufferAttribute(new Float32Array(count), 1))
      geometry.setIndex(new THREE.BufferAttribute(indices, 1))
      const mesh = new THREE.Mesh(geometry, this.material)
      mesh.receiveShadow = true
      this.fine = { ground, mesh }
      // Shown and hidden with the terrain.
      this.terrain.add(mesh)
    }
    const { geometry } = this.fine.mesh
    const coarse = this.terrain.geometry.attributes
    const position = geometry.attributes.position.array as Float32Array
    const elevation = geometry.attributes.elevation.array as Float32Array
    for (let i = 0; i < count; i++) {
      const own = ground.ground[i] + (rise ? rise(x[i], y[i]) : 0) - g.zBase
      const height = weight[i] === 1 ? own : own * weight[i] + this.meshValue(coarse.position.array, 1, x[i], y[i]) * (1 - weight[i])
      position[i * 3] = x[i] - this.size.width / 2
      position[i * 3 + 1] = height
      position[i * 3 + 2] = y[i] - this.size.depth / 2
      elevation[i] = height + g.zBase
    }
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.elevation.needsUpdate = true
    geometry.computeVertexNormals()
    // The terrain's own light along the seam.
    const normal = geometry.attributes.normal
    for (let i = 0; i < count; i++) {
      if (weight[i] > 0) continue
      const [nx, ny, nz] = [0, 1, 2].map((axis) => this.meshValue(coarse.normal.array, axis, x[i], y[i]))
      const length = Math.hypot(nx, ny, nz) || 1
      normal.setXYZ(i, nx / length, ny / length, nz / length)
    }
    normal.needsUpdate = true
    geometry.computeBoundingSphere()
    this.fillSquares(squares, false)
  }

  /** A component of the terrain mesh's vertices at a point (m), on its own triangles. */
  private meshValue(values: ArrayLike<number>, component: number, x: number, y: number): number {
    const g = this.grid
    const fc = Math.min(g.cols - 1, Math.max(0, x / g.cellSize))
    const fr = Math.min(g.rows - 1, Math.max(0, y / g.cellSize))
    const c = Math.min(g.cols - 2, Math.floor(fc))
    const r = Math.min(g.rows - 2, Math.floor(fr))
    const u = fc - c
    const v = fr - r
    const at = (cc: number, rr: number) => values[(rr * g.cols + cc) * 3 + component]
    const right = at(c + 1, r)
    const below = at(c, r + 1)
    if (u + v <= 1) return at(c, r) * (1 - u - v) + right * u + below * v
    return at(c + 1, r + 1) * (u + v - 1) + below * (1 - u) + right * (1 - v)
  }

  /** The height drawn at a point (m, above `zBase`): the finer mesh where there is one. */
  private drawnHeight(x: number, y: number): number {
    const fine = this.fine && fineAt(this.fine.ground, this.fine.mesh.geometry.attributes.position.array, x, y, 3, 1)
    return fine ?? this.meshValue(this.terrain.geometry.attributes.position.array, 1, x, y)
  }

  /**
   * The scene's light comes from the real sun (azimuth from north), below the
   * horizon included; without one, from the usual clear morning. `shadows`:
   * false under a map of the analyses, whose colours a shadow would falsify.
   */
  setSun(sun: SunPosition | null, shadows = true) {
    const { azimuth, altitude } = sun ?? USUAL_SUN
    this.light = skyLight(altitude)
    // Never under the ground: once set, it gives no light anyway.
    const up = Math.max(altitude, 0.01)
    this.sunDirection.set(Math.sin(azimuth) * Math.cos(up), Math.sin(up), -Math.cos(azimuth) * Math.cos(up))
    this.sunLight.position.copy(this.sunDirection).add(this.sunLight.target.position)
    this.sunLight.shadow.intensity = shadows ? 1 : 0
    this.applyLighting()
  }

  /** Whether the plants and buildings project their own shadows here: the grid's shade then leaves them out. */
  get projectsShadows(): boolean {
    return QUALITY[this.quality].shadows
  }

  /** Shadows and contact shade as this machine affords them (atmosphere.ts). */
  setQuality(quality: LightQuality) {
    this.quality = quality
    const { shadows, contactShade } = QUALITY[quality]
    this.renderer.shadowMap.enabled = shadows
    this.sunLight.castShadow = shadows
    this.shadowsStale = true
    if (shadows) this.shelf ??= this.host?.shelf ?? new SunShelf()
    this.living.castFrom(shadows ? this.shelf : null)
    // Without the contact shade the image still goes through it: nothing else smooths it on this canvas.
    if (this.offScreen) (this.contactShade ??= new ContactShade()).shaded = contactShade
    this.beside?.setQuality(quality)
  }

  /** What stands on the terrain, solid enough to cast a shadow: not the AI's drafts nor a greenhouse's glass. */
  private casterBox(): THREE.Box3 {
    const box = new THREE.Box3()
    const one = new THREE.Box3()
    const matrix = new THREE.Matrix4()
    const plants = this.plantsOn ? this.living.castShadows() : null
    if (plants) box.copy(plants.box)
    this.scene.updateMatrixWorld()
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh & { isLineSegments2?: boolean }
      if (!mesh.isMesh || mesh.userData.sun) return
      if (mesh === this.terrain || mesh === this.blocks) {
        mesh.receiveShadow = true
        return
      }
      const drawn = mesh !== this.sky.mesh && mesh.parent !== this.earth.group && !mesh.isLineSegments2 && !mesh.userData.passing
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      // Seen through in the X-ray view, a crown still shades the ground.
      const solid = materials.some((m) => !m.transparent || m.userData.xray?.transparent === false)
      mesh.castShadow = drawn && solid && !(plants && mesh.userData.plant)
      mesh.receiveShadow = drawn
      if (!mesh.castShadow || !shown(mesh)) return
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      const shape = mesh.geometry.boundingBox!
      const { count, instanceMatrix } = mesh as unknown as THREE.InstancedMesh
      if (!instanceMatrix) {
        box.union(one.copy(shape).applyMatrix4(mesh.matrixWorld))
        return
      }
      for (let i = 0; i < count; i++) {
        // A hidden instance has a matrix of zeros (plantModels.ts).
        if (instanceMatrix.array[i * 16 + 15]) box.union(one.copy(shape).applyMatrix4(matrix.fromArray(instanceMatrix.array, i * 16).premultiply(mesh.matrixWorld)))
      }
    })
    return box
  }

  /**
   * The sun's shadow camera wraps what casts shadows, seen from the sun, and
   * nothing more: on a large terrain the garden's shadows stay as fine as on
   * a small one. The ground around only receives them; the camera looks as
   * deep as its lowest point, no further: its depth is counted in few steps.
   */
  private fitShadow(box: THREE.Box3) {
    const { shadow } = this.sunLight
    const toLight = new THREE.Matrix4().lookAt(this.sunDirection, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).invert()
    const seen = box.clone().expandByScalar(2).applyMatrix4(toLight)
    const { width, depth } = this.size
    const { low, high } = heightsOf(this.tiles)
    const scale = this.world.scale.y
    const ground = new THREE.Box3(new THREE.Vector3(-width / 2, low * scale - 2, -depth / 2), new THREE.Vector3(width / 2, high * scale, depth / 2)).applyMatrix4(toLight)
    const { x, y, half } = shadowSquare({ minX: seen.min.x, maxX: seen.max.x, minY: seen.min.y, maxY: seen.max.y })
    const top = seen.max.z
    const range = top - Math.min(seen.min.z, ground.min.z)
    this.sunLight.target.position.set(x, y, top - 1).applyMatrix4(toLight.invert())
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(2).add(this.sunLight.target.position)
    const camera = shadow.camera
    camera.left = camera.bottom = -half
    camera.right = camera.top = half
    camera.near = 1
    camera.far = 1 + range
    camera.updateProjectionMatrix()
    // 10 cm along the light: what keeps a surface from shading itself, with a texel on the ground (`sizeShadow`).
    shadow.bias = -0.1 / range
  }

  /** How fine a shadow map this machine affords and this distance shows (texels per side). */
  private shadowSize(): number {
    // Two lands share what one was allowed: each half of the picture, half the width.
    const most = QUALITY[this.quality].shadowSize / (this.beside || this.host ? 2 : 1)
    const { camera, controls: { target } } = this
    // On foot, the eye turns where it stands; else around its target: turning never asks for another map.
    const nearest = Math.max(1, this.onFoot ? this.casters.distanceToPoint(camera.position) : nearestTurning(this.casters, target, camera.position.distanceTo(target)))
    const pixel = (2 * nearest * Math.tan((camera.fov * Math.PI) / 360)) / (this.container.clientHeight * this.renderer.getPixelRatio())
    const { map, camera: { top: half } } = this.sunLight.shadow
    return shadowTexels(most, half * 2, pixel, map?.width ?? 0)
  }

  private get onFoot(): boolean {
    return !!(this.host ?? this).walk
  }

  /** The shadow map at its size, made anew when that is another one. */
  private sizeShadow() {
    const { shadow } = this.sunLight
    const { top: half, far } = shadow.camera
    const size = this.shadowSize()
    shadow.normalBias = ((half * 2) / size) * 1.5
    // As soft on the ground whatever the map: two texels of the finest.
    shadow.radius = (2 * size) / QUALITY[this.quality].shadowSize
    const depth = shadowDepth(far)
    if (shadow.map?.width === size && shadow.map.depthTexture!.type === depth) return
    shadow.map?.depthTexture?.dispose()
    shadow.map?.dispose()
    shadow.mapSize.set(size, size)
    shadow.map = shadowTarget(size, depth)
  }

  /** What casts the shadows changed, or they are looked at from another distance. */
  private owesShadows(): boolean {
    if (!this.projectsShadows) return false
    return this.shadowsStale || this.living.castings !== this.plantsCast || this.shadowSize() !== this.sunLight.shadow.map?.width
  }

  private drawShadows() {
    if (this.shadowsStale || this.living.castings !== this.plantsCast) {
      this.shadowsStale = false
      this.plantsCast = this.living.castings
      this.casters = this.casterBox()
      if (!this.casters.isEmpty()) this.fitShadow(this.casters)
    }
    this.sizeShadow()
    this.renderer.shadowMap.needsUpdate = true
  }

  /**
   * The shade computed on the grid: one value per cell (rows north → south),
   * 1 in the sun and 0 in the shade; null when all is open to the sun.
   */
  setShade(mask: Uint8Array | null, cols = 1, rows = 1) {
    if (!mask) {
      this.shadeData.fill(0)
      this.shadeTexture.needsUpdate = true
      return
    }
    if (this.shadeTexture.image.width !== cols || this.shadeTexture.image.height !== rows) {
      this.shadeTexture.dispose()
      this.shadeData = new Uint8Array(cols * rows)
      this.shadeTexture = this.makeShade(this.shadeData, cols, rows)
      this.uniforms.uShade.value = this.shadeTexture
    }
    // Softened over 3 × 3 cells, and bottom-up as a DataTexture is read.
    for (let r = 0; r < rows; r++) {
      const out = (rows - 1 - r) * cols
      const r0 = Math.max(0, r - 1) * cols
      const r1 = r * cols
      const r2 = Math.min(rows - 1, r + 1) * cols
      for (let c = 0; c < cols; c++) {
        const a = c > 0 ? c - 1 : c
        const b = c + 1 < cols ? c + 1 : c
        const lit = mask[r0 + a] + mask[r0 + c] + mask[r0 + b] + mask[r1 + a] + mask[r1 + c] + mask[r1 + b] + mask[r2 + a] + mask[r2 + c] + mask[r2 + b]
        this.shadeData[out + c] = 255 - Math.round((lit * 255) / 9)
      }
    }
    this.shadeTexture.needsUpdate = true
  }

  private makeShade(data: Uint8Array, cols: number, rows: number): THREE.DataTexture {
    const texture = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, cols, rows, THREE.RedFormat)
    texture.magFilter = THREE.LinearFilter
    texture.minFilter = THREE.LinearFilter
    texture.unpackAlignment = 1
    texture.needsUpdate = true
    return texture
  }

  /** One RGBA tint per grid cell (rows north → south) laid on the terrain; null clears it. */
  setSunTint(rgba: Uint8Array | null, cols = 1, rows = 1) {
    if (!rgba) {
      this.sunData.fill(0)
      this.sunTexture.needsUpdate = true
      return
    }
    if (this.sunTexture.image.width !== cols || this.sunTexture.image.height !== rows) {
      this.sunTexture.dispose()
      this.sunData = new Uint8Array(cols * rows * 4)
      this.sunTexture = dataTexture(this.sunData, cols, rows)
      this.uniforms.uSun.value = this.sunTexture
    }
    // A DataTexture reads bottom-up: the north row goes last.
    for (let r = 0; r < rows; r++) {
      this.sunData.set(rgba.subarray(r * cols * 4, (r + 1) * cols * 4), (rows - 1 - r) * cols * 4)
    }
    this.sunTexture.needsUpdate = true
  }

  setContourInterval(meters: number) {
    this.uniforms.uContour.value = meters
  }

  refreshOverlay() {
    this.overlayTexture.needsUpdate = true
  }

  /** Starting view: three quarters from the south-west, the terrain in the centre. */
  resetView() {
    const { width, depth } = this.size
    this.setExaggeration(this.exaggeration)
    this.controls.target.set(0, (this.grid.zMid - this.grid.zBase) * this.exaggeration * 0.6, 0)
    this.camera.position.set(-width * 0.42, Math.max(width, depth) * 0.68, depth * 1.05)
    this.controls.update()
  }

  /** Where the camera stands and looks, in scene metres (a presentation step keeps it); `overview`: on foot, where it stood before the walk. */
  cameraView(overview = false): { position: [number, number, number]; target: [number, number, number] } {
    const r = (v: number) => Math.round(v * 100) / 100
    const { position, target } = (overview && this.walk?.saved) || { position: this.camera.position, target: this.controls.target }
    return { position: [r(position.x), r(position.y), r(position.z)], target: [r(target.x), r(target.y), r(target.z)] }
  }

  setCameraView(position: [number, number, number], target: [number, number, number]) {
    this.controls.target.set(...target)
    this.camera.position.set(...position)
    this.controls.update()
  }

  /** Where the eye looks, on the grid (m), from how far and which side: a view to share. */
  pose(): SharedPose {
    const { position } = this.camera
    const { target } = this.controls
    return {
      x: target.x + this.size.width / 2, y: target.z + this.size.depth / 2,
      ...poseOf({ x: position.x - target.x, y: position.y - target.y, z: position.z - target.z }),
    }
  }

  /** Looks as someone else does (`pose`), at the height of the ground here. */
  setPose(pose: SharedPose) {
    const offset = eyeOffset(pose)
    const target = new THREE.Vector3(pose.x - this.size.width / 2, this.drawnHeight(pose.x, pose.y) * this.exaggeration, pose.y - this.size.depth / 2)
    this.controls.target.copy(target)
    this.camera.position.set(target.x + offset.x, target.y + offset.y, target.z + offset.z)
    this.controls.update()
  }

  /** Slides the view, without turning it, so that a spot of the grid shows in the upper part of the screen (a sheet covers the rest on a phone). */
  bringAbove(x: number, y: number) {
    const { position } = this.camera
    const { target } = this.controls
    const spot = new THREE.Vector3(x - this.size.width / 2, this.drawnHeight(x, y) * this.exaggeration, y - this.size.depth / 2)
    const ahead = new THREE.Vector3(target.x - position.x, 0, target.z - position.z)
    if (ahead.lengthSq() > 1e-6) spot.addScaledVector(ahead.normalize(), -position.distanceTo(target) * 0.28)
    const by = spot.sub(target)
    target.add(by)
    position.add(by)
    this.controls.update()
  }

  /** Look straight down, north up. */
  topView() {
    const span = Math.max(this.size.width, this.size.depth)
    this.controls.target.set(0, 0, 0)
    this.camera.position.set(0, span * 1.25, 0.001)
    this.controls.update()
  }

  /** Where the camera looks, in radians clockwise from north (x east, z south). */
  heading(): number {
    return headingOf(this.camera.position, this.controls.target)
  }

  /** Turns the camera around its target until it faces north, keeping its height and distance. */
  faceNorth() {
    if (this.walk) {
      this.walk.yaw = 0
      return
    }
    const { position } = this.camera
    const { target } = this.controls
    const flat = Math.hypot(position.x - target.x, position.z - target.z)
    position.x = target.x
    position.z = target.z + Math.max(flat, 0.001)
    this.controls.update()
  }

  private resize(): void {
    if (this.host) return this.host.resize()
    const { clientWidth, clientHeight } = this.container
    if (!clientWidth || !clientHeight) return
    const { left, top, width, height } = this.canvasPlace()
    this.renderer.setSize(this.beside ? width : clientWidth, this.beside ? height : clientHeight, false)
    if (this.beside) Object.assign(this.renderer.domElement.style, { position: 'absolute', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, maxWidth: 'none' })
    for (const side of this.sides()) {
      for (const material of side.sketchMaterials) material.resolution.set(clientWidth, clientHeight)
      for (const lines of side.outlines.values()) lines.material.resolution.set(clientWidth, clientHeight)
    }
    this.camera.aspect = clientWidth / clientHeight
    // Also updates the projection. The camera itself does not move: picking and gestures follow.
    if (this.lift) this.camera.setViewOffset(clientWidth, clientHeight, 0, this.lift * clientHeight, clientWidth, clientHeight)
    else this.camera.clearViewOffset()
  }

  /** Draws the scene higher, by a share of the view's height: the terrain stays in sight above a phone's sheet. */
  setLift(share: number) {
    if (this.lift === share) return
    this.lift = share
    this.resize()
  }

  /**
   * The water film of the simulation in colours: a barely tinted millimetre
   * film, a light blue rill of a few centimetres, a deep blue pond. Smoothed
   * over 3 × 3 cells with a progressive opacity: on a thin film the pipe
   * model wets one cell out of two from one step to the next.
   */
  updateWater(sim: RainSimulation) {
    const { cols, rows } = sim
    const depth = this.smoothedDepth(sim)
    if (this.waterTexture.image.width !== cols || this.waterTexture.image.height !== rows) {
      this.waterTexture.dispose()
      this.waterData = new Uint8Array(cols * rows * 4)
      this.waterTexture = dataTexture(this.waterData, cols, rows)
      this.uniforms.uWater.value = this.waterTexture
    }
    const data = this.waterData
    for (let r = 0; r < rows; r++) {
      const out = (rows - 1 - r) * cols
      for (let c = 0; c < cols; c++) {
        const [red, green, blue, alpha] = waterColor(depth[r * cols + c])
        const o = (out + c) * 4
        data[o] = red
        data[o + 1] = green
        data[o + 2] = blue
        data[o + 3] = alpha
      }
    }
    this.waterTexture.needsUpdate = true
  }

  private smoothedDepth(sim: RainSimulation): Float32Array {
    const { cols, rows, depth } = sim
    if (this.smoothed?.length !== depth.length) this.smoothed = new Float32Array(depth.length)
    const out = this.smoothed
    for (let r = 0; r < rows; r++) {
      const r0 = r > 0 ? r - 1 : r
      const r1 = r + 1 < rows ? r + 1 : r
      for (let c = 0; c < cols; c++) {
        const c0 = c > 0 ? c - 1 : c
        const c1 = c + 1 < cols ? c + 1 : c
        let sum = 0
        let n = 0
        for (let rr = r0; rr <= r1; rr++) {
          for (let cc = c0; cc <= c1; cc++) { sum += depth[rr * cols + cc]; n++ }
        }
        // The cell itself counts double: a pond keeps a crisp shore.
        out[r * cols + c] = (sum + depth[r * cols + c]) / (n + 1)
      }
    }
    return out
  }

  clearWater() {
    this.waterData.fill(0)
    this.waterTexture.needsUpdate = true
    this.particles.geometry.setDrawRange(0, 0)
  }

  /**
   * Tracers follow the water velocity (simulation grid). They are born in a
   * random wet cell and die dry, off the grid or after ~4 s. Their screen
   * speed is proportional to the current, not to simulated time.
   */
  updateParticles(sim: RainSimulation) {
    if (!this.particlesOn) {
      this.particles.geometry.setDrawRange(0, 0)
      return
    }
    const { cols, rows, depth, velX, velY, cellSize } = sim
    const g = this.grid
    const x0 = ((g.cols - 1) * g.cellSize) / 2
    const z0 = ((g.rows - 1) * g.cellSize) / 2
    const pos = this.particlePositions
    const wetFloor = 0.002
    let spawnTries = 0
    for (let p = 0; p < PARTICLES; p++) {
      let x = pos[p * 3] + x0
      let z = pos[p * 3 + 2] + z0
      let c = Math.floor(x / cellSize)
      let r = Math.floor(z / cellSize)
      const alive = this.particleAge[p] > 0 && c >= 0 && r >= 0 && c < cols && r < rows && depth[r * cols + c] > wetFloor
      if (!alive) {
        this.particleAge[p] = 0
        if (spawnTries > 4000) { pos[p * 3 + 1] = -1e6; continue }
        let found = false
        for (let t = 0; t < 8 && !found; t++) {
          spawnTries++
          const i = Math.floor(Math.random() * cols * rows)
          if (depth[i] > wetFloor * 2) {
            c = i % cols
            r = (i - c) / cols
            x = (c + Math.random()) * cellSize
            z = (r + Math.random()) * cellSize
            this.particleAge[p] = 200 + Math.random() * 60
            found = true
          }
        }
        if (!found) { pos[p * 3 + 1] = -1e6; continue }
      }
      const i = r * cols + c
      const vx = velX[i]
      const vz = velY[i]
      const speed = Math.hypot(vx, vz)
      const stepLength = Math.min(speed, 3) * 0.6
      if (speed > 1e-6) {
        x += (vx / speed) * stepLength
        z += (vz / speed) * stepLength
      }
      this.particleAge[p] -= 1
      pos[p * 3] = x - x0
      pos[p * 3 + 2] = z - z0
      pos[p * 3 + 1] = this.heightAt(x, z) - g.zBase + depth[i] + 0.15 / this.exaggeration
    }
    this.particles.geometry.setDrawRange(0, PARTICLES)
    this.particles.geometry.attributes.position.needsUpdate = true
  }

  // ---- The night -------------------------------------------------------------
  //
  // A starry night-blue sky, a haze swallowing the distance, a cold moon: the
  // terrain hardly shows but in the headlights.

  /** `moonlit`: a clear night under the moon, light enough to read the terrain (cold air). */
  setNight(on: boolean, moonlit = false) {
    this.night = on
    this.moonlit = on && moonlit
    ;(this.scene.background as THREE.Color).set(NIGHT_SKY)
    this.scene.fog = on ? new THREE.FogExp2(NIGHT_SKY, 0.0016) : this.haze
    this.sky.mesh.visible = !on
    this.earth.setNight(on)
    if (on && !this.stars) this.buildStars()
    if (this.stars) this.stars.visible = on
    this.applyLighting()
    this.setNivaLights(this.nivaLights)
  }

  private applyLighting() {
    if (this.night) {
      this.hemiLight.intensity = this.moonlit ? 0.55 : 0.07
      this.hemiLight.color.set('#8fa6d6')
      this.hemiLight.groundColor.set('#5b5140')
      this.sunLight.intensity = this.moonlit ? 0.6 : 0.14
      this.sunLight.color.set('#9db4ff')
      return
    }
    const light = this.light
    const set = (color: THREE.Color, rgb: Rgb) => color.setRGB(...rgb, THREE.SRGBColorSpace)
    this.hemiLight.intensity = light.skyIntensity
    set(this.hemiLight.color, light.sky)
    set(this.hemiLight.groundColor, light.ground)
    this.sunLight.intensity = light.sunIntensity
    set(this.sunLight.color, light.sun)
    this.sky.paint(light, this.sunDirection)
    set(this.haze.color, light.horizon)
    this.scene.fog = this.haze
  }

  // ---- Cold air at night -----------------------------------------------------
  //
  // Not water: no blue and no shore. Milky puffs slide down the slopes and
  // fray, the cold layer is a misty volume (stacked sheets fading at their
  // edge), and frost whitens the ground under it.

  /** Shows the cold air of `field` (coldAir.ts, rows north → south), or removes it. */
  setColdAir(field: ColdAirField | null) {
    this.disposeCold()
    if (!field) return
    const g = this.grid
    const x0 = ((g.cols - 1) * g.cellSize) / 2
    const z0 = ((g.rows - 1) * g.cellSize) / 2
    const step = Math.max(1, Math.ceil(Math.max(field.cols, field.rows) / COLD_SHEET_MAX))
    const sheetCols = Math.floor((field.cols - 1) / step) + 1
    const sheetRows = Math.floor((field.rows - 1) / step) + 1
    const cells = new Int32Array(sheetCols * sheetRows)
    const ground = new Float32Array(sheetCols * sheetRows)
    const positions = new Float32Array(sheetCols * sheetRows * 3)
    for (let r = 0; r < sheetRows; r++) {
      for (let c = 0; c < sheetCols; c++) {
        const k = r * sheetCols + c
        const fc = c * step
        const fr = r * step
        cells[k] = fr * field.cols + fc
        const x = fc * field.cellSize
        const z = fr * field.cellSize
        ground[k] = this.heightAt(x, z) - g.zBase
        positions.set([x - x0, ground[k], z - z0], k * 3)
      }
    }
    const indices = new Uint32Array((sheetCols - 1) * (sheetRows - 1) * 6)
    let n = 0
    for (let r = 0; r < sheetRows - 1; r++) {
      for (let c = 0; c < sheetCols - 1; c++) {
        const a = r * sheetCols + c
        const d = a + sheetCols
        indices[n++] = a; indices[n++] = d; indices[n++] = a + 1
        indices[n++] = a + 1; indices[n++] = d; indices[n++] = d + 1
      }
    }
    const puff = puffTexture()
    const sheets = COLD_SHEETS.map(() => {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(positions.slice(), 3))
      const colors = new Float32Array(sheetCols * sheetRows * 4)
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4))
      geometry.setIndex(new THREE.BufferAttribute(indices, 1))
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }))
      mesh.frustumCulled = false
      mesh.renderOrder = 2
      this.world.add(mesh)
      return { mesh, colors, cells, ground }
    })

    const count = MIST_PUFFS * MIST_TRAIL
    const mistGeometry = new THREE.BufferGeometry()
    mistGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    mistGeometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 4), 4))
    const span = Math.max(this.size.width, this.size.depth)
    const mist = new THREE.Points(mistGeometry, new THREE.PointsMaterial({
      size: Math.min(40, Math.max(5, span * 0.06)), map: puff, vertexColors: true, transparent: true, depthWrite: false,
    }))
    mist.frustumCulled = false
    mist.renderOrder = 3
    this.world.add(mist)
    const puffs = {
      x: new Float32Array(MIST_PUFFS), z: new Float32Array(MIST_PUFFS), vx: new Float32Array(MIST_PUFFS),
      vz: new Float32Array(MIST_PUFFS), age: new Float32Array(MIST_PUFFS), life: new Float32Array(MIST_PUFFS),
    }
    this.cold = { field, depth: null, sheets, mist, puffs, lastFrame: performance.now() }
    for (let p = 0; p < MIST_PUFFS; p++) {
      this.spawnPuff(p)
      puffs.age[p] = Math.random() * puffs.life[p]
    }
  }

  /** The cold layer's thickness per field cell (m) and the frost it leaves. */
  setColdLayer(depth: Float32Array) {
    const cold = this.cold
    if (!cold) return
    cold.depth = depth
    const { cols, rows } = cold.field
    if (this.coldTexture.image.width !== cols || this.coldTexture.image.height !== rows) {
      this.coldTexture.dispose()
      this.coldData = new Uint8Array(cols * rows * 4)
      this.coldTexture = dataTexture(this.coldData, cols, rows)
      this.uniforms.uCold.value = this.coldTexture
    }
    // A DataTexture reads bottom-up: the north row goes last.
    for (let r = 0; r < rows; r++) {
      const out = (rows - 1 - r) * cols
      for (let c = 0; c < cols; c++) {
        const d = depth[r * cols + c]
        const o = (out + c) * 4
        this.coldData[o] = FROST_RGB[0]
        this.coldData[o + 1] = FROST_RGB[1]
        this.coldData[o + 2] = FROST_RGB[2]
        // Hoarfrost under the layer, thicker where it is deep.
        this.coldData[o + 3] = d > 0.05 ? Math.round(255 * Math.min(0.85, 0.3 + d / 4)) : 0
      }
    }
    this.coldTexture.needsUpdate = true
    for (const sheet of cold.sheets) {
      const index = cold.sheets.indexOf(sheet)
      const fraction = COLD_SHEETS[index]
      const top = index === cold.sheets.length - 1
      const position = sheet.mesh.geometry.attributes.position as THREE.BufferAttribute
      for (let k = 0; k < sheet.cells.length; k++) {
        const d = depth[sheet.cells[k]]
        position.setY(k, sheet.ground[k] + Math.max(0, d) * fraction + 0.05)
        // Faint at the edge: a cold layer has no shore.
        const alpha = d <= 0.05 ? 0 : Math.min(1, d / 2.5) * (top ? 0.26 : 0.11)
        sheet.colors.set([0.9, 0.93, 0.96, alpha], k * 4)
      }
      position.needsUpdate = true
      sheet.mesh.geometry.attributes.color.needsUpdate = true
    }
  }

  private spawnPuff(p: number) {
    const cold = this.cold
    if (!cold) return
    const { field, depth, puffs } = cold
    // Born on the slopes: cold air forms everywhere, but shows where it moves.
    for (let t = 0; t < 8; t++) {
      const i = Math.floor(Math.random() * field.cols * field.rows)
      puffs.x[p] = ((i % field.cols) + Math.random()) * field.cellSize
      puffs.z[p] = (Math.floor(i / field.cols) + Math.random()) * field.cellSize
      if (field.slope[i] > 0.03 && (!depth || depth[i] < 0.5)) break
    }
    puffs.vx[p] = 0
    puffs.vz[p] = 0
    puffs.age[p] = 0
    puffs.life[p] = 10 + Math.random() * 10
  }

  /** One frame of mist: puffs follow the slope, slow down in the layer, fade in and out. */
  updateColdMist() {
    const cold = this.cold
    if (!cold) return
    const now = performance.now()
    const dt = Math.min(0.05, (now - cold.lastFrame) / 1000)
    cold.lastFrame = now
    const { field, depth, puffs, mist } = cold
    const g = this.grid
    const x0 = ((g.cols - 1) * g.cellSize) / 2
    const z0 = ((g.rows - 1) * g.cellSize) / 2
    const width = (field.cols - 1) * field.cellSize
    const height = (field.rows - 1) * field.cellSize
    // The puffs cross a large terrain as fast, on screen, as a small one.
    const pace = Math.min(4, Math.max(1, Math.max(width, height) / 250))
    const positions = mist.geometry.attributes.position.array as Float32Array
    const colors = mist.geometry.attributes.color.array as Float32Array
    const lift = 1.2 / this.exaggeration
    const time = now / 1000
    for (let p = 0; p < MIST_PUFFS; p++) {
      const c = Math.min(field.cols - 1, Math.max(0, Math.floor(puffs.x[p] / field.cellSize)))
      const r = Math.min(field.rows - 1, Math.max(0, Math.floor(puffs.z[p] / field.cellSize)))
      const i = r * field.cols + c
      const slope = field.slope[i]
      const pooled = depth ? depth[i] > 0.3 : false
      const speed = (0.8 + 7 * Math.sqrt(slope)) * pace * (pooled ? 0.15 : 1)
      // A slow sideways sway, so the mist frays instead of running in lines.
      const sway = 0.45 * Math.sin(time * 0.5 + p)
      const dx = field.dirX[i]
      const dz = field.dirZ[i]
      const vx = (dx - sway * dz) * speed
      const vz = (dz + sway * dx) * speed
      puffs.vx[p] = puffs.vx[p] * 0.9 + vx * 0.1
      puffs.vz[p] = puffs.vz[p] * 0.9 + vz * 0.1
      puffs.x[p] += vx * dt
      puffs.z[p] += vz * dt
      puffs.age[p] += dt
      if (puffs.age[p] > puffs.life[p] || puffs.x[p] < 0 || puffs.z[p] < 0 || puffs.x[p] > width || puffs.z[p] > height) this.spawnPuff(p)
      const fade = Math.sin(Math.PI * Math.min(1, puffs.age[p] / puffs.life[p]))
      // Brightest where the air runs down a slope, faint once it lies in the layer.
      const strength = fade * 0.2 * (pooled ? 0.35 : 0.55 + 0.45 * Math.min(1, slope * 4))
      for (let k = 0; k < MIST_TRAIL; k++) {
        const x = puffs.x[p] - puffs.vx[p] * k * 0.45
        const z = puffs.z[p] - puffs.vz[p] * k * 0.45
        const j = p * MIST_TRAIL + k
        positions[j * 3] = x - x0
        positions[j * 3 + 1] = this.heightAt(x, z) - g.zBase + lift
        positions[j * 3 + 2] = z - z0
        colors[j * 4] = 0.95
        colors[j * 4 + 1] = 0.97
        colors[j * 4 + 2] = 1
        colors[j * 4 + 3] = strength * (1 - k / MIST_TRAIL)
      }
    }
    mist.geometry.attributes.position.needsUpdate = true
    mist.geometry.attributes.color.needsUpdate = true
  }

  private disposeCold() {
    const cold = this.cold
    this.coldData.fill(0)
    this.coldTexture.needsUpdate = true
    if (!cold) return
    for (const sheet of cold.sheets) {
      sheet.mesh.removeFromParent()
      sheet.mesh.geometry.dispose()
      ;(sheet.mesh.material as THREE.Material).dispose()
    }
    cold.mist.removeFromParent()
    cold.mist.geometry.dispose()
    const material = cold.mist.material as THREE.PointsMaterial
    material.map?.dispose()
    material.dispose()
    this.cold = null
  }

  private buildStars() {
    const count = 1500
    const radius = Math.max(this.size.width, this.size.depth) * 3
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const azimuth = Math.random() * Math.PI * 2
      const height = 0.08 + Math.random() * 0.92
      const ring = Math.sqrt(1 - height * height)
      positions.set([Math.cos(azimuth) * ring * radius, height * radius, Math.sin(azimuth) * ring * radius], i * 3)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    this.stars = new THREE.Points(geometry, new THREE.PointsMaterial({
      color: '#dbe4ff', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false,
    }))
    this.stars.frustumCulled = false
    this.scene.add(this.stars)
  }

  // ---- The Niva ----------------------------------------------------------------
  //
  // The car lives outside the exaggerated group: it keeps its real size, set
  // at the height of the exaggerated relief and tilted on its exaggerated
  // slope, to stick to the terrain one sees. The camera follows it ("chase")
  // or turns around it with the mouse ("orbit").

  showNiva(on: boolean) {
    if (on) {
      this.niva ||= buildNivaModel()
      this.scene.add(this.niva)
      this.setNivaLights(this.nivaLights)
      this.camera.near = 0.3
      this.controls.minDistance = 4
      this.controls.zoomToCursor = false
      this.setCameraMode(this.cameraMode)
      if (!this.onWheel) {
        this.onWheel = (event: WheelEvent) => {
          if (this.cameraMode !== 'chase' || !this.niva?.parent) return
          event.preventDefault()
          this.chaseDistance = Math.min(80, Math.max(6, this.chaseDistance * (event.deltaY > 0 ? 1.12 : 0.89)))
        }
        this.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: false })
      }
    } else if (this.niva) {
      this.scene.remove(this.niva)
      this.camera.near = this.orbitLimits.near
      this.controls.minDistance = CLOSEST
      this.controls.zoomToCursor = true
      this.controls.enabled = true
    }
    this.camera.updateProjectionMatrix()
  }

  setCameraMode(mode: CameraMode) {
    this.cameraMode = mode
    this.controls.enabled = mode !== 'chase' || !this.niva?.parent
    this.lastNivaTarget = null
  }

  setNivaLights(lights: NivaLights) {
    this.nivaLights = lights
    if (this.niva) setNivaLights(this.niva, { ...lights, night: this.night, braking: this.nivaBraking })
  }

  /** `state`: the driving state (niva.ts), in metres from the north-west corner and real heights. */
  updateNiva(state: NivaState, dt: number) {
    const model = this.niva
    if (!model?.parent || !state.wheels) return
    const g = this.grid
    const x0 = ((g.cols - 1) * g.cellSize) / 2
    const z0 = ((g.rows - 1) * g.cellSize) / 2
    const ex = this.exaggeration
    const [fl, fr, rl, rr] = state.wheels
    const forward = new THREE.Vector3(Math.sin(state.heading), 0, -Math.cos(state.heading))
    const along = forward.clone().multiplyScalar(NIVA.wheelbase).setY((((fl + fr) - (rl + rr)) / 2) * ex).normalize()
    const left = new THREE.Vector3(-Math.cos(state.heading), 0, -Math.sin(state.heading))
      .multiplyScalar(NIVA.track).setY((((fl + rl) - (fr + rr)) / 2) * ex).normalize()
    const up = new THREE.Vector3().crossVectors(along, left).normalize()
    left.crossVectors(up, along).normalize()
    model.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(left, up, along))
    // In blocks, the Niva drives on the real relief but stands on the
    // highest of the blocks under its wheels: never sunk into a step.
    let base = (state.ground - g.zBase) * ex
    if (this.blockData) {
      const a = NIVA.wheelbase / 2
      const b = NIVA.track / 2
      base = -Infinity
      for (const [f, l] of [[a, b], [a, -b], [-a, b], [-a, -b]]) {
        const x = state.x + Math.sin(state.heading) * f - Math.cos(state.heading) * l
        const z = state.z - Math.cos(state.heading) * f - Math.sin(state.heading) * l
        base = Math.max(base, (this.blockTop(x, z) ?? 0) * ex)
      }
    }
    model.position.set(state.x - x0, base, state.z - z0)

    const { wheels, steering } = nivaParts(model)
    for (const wheel of wheels) wheel.rotation.x = state.wheelSpin
    for (const pivot of steering) pivot.rotation.y = -state.steer
    if (state.braking !== this.nivaBraking) {
      this.nivaBraking = state.braking
      this.setNivaLights(this.nivaLights)
    }

    const target = model.position.clone().add(new THREE.Vector3(0, 1.4, 0))
    if (this.cameraMode === 'chase') {
      const desired = target.clone().addScaledVector(forward, -this.chaseDistance)
      desired.y += this.chaseDistance * 0.38
      // Never under the terrain, even behind a mound.
      const ground = (this.heightAt(desired.x + x0, desired.z + z0) - g.zBase) * ex + 1.5
      if (desired.y < ground) desired.y = ground
      const k = this.lastNivaTarget ? 1 - Math.exp(-dt * 4) : 1
      this.camera.position.lerp(desired, k)
      this.controls.target.lerp(target.clone().addScaledVector(forward, 4), Math.min(1, k * 2))
    } else if (this.lastNivaTarget) {
      const delta = target.clone().sub(this.lastNivaTarget)
      this.camera.position.add(delta)
      this.controls.target.add(delta)
    } else {
      this.controls.target.copy(target)
    }
    this.lastNivaTarget = target
  }

  // ---- Tracing a work over the terrain ----------------------------------------

  /**
   * Lines over the terrain (x east and z south from the north-west corner, in
   * metres, `y` the altitude), a few pixels wide whatever the distance: the
   * level line under the cursor, the swale or the pond being traced. Drawn
   * over the relief, so a crest never hides the trace. Null clears them.
   */
  setSketch(lines: Array<{ points: Array<{ x: number; y: number; z: number }>; color: string; width: number; opacity?: number; dashed?: boolean }> | null) {
    if (this.sketch) {
      this.world.remove(this.sketch)
      for (const child of this.sketch.children) (child as Line2).geometry.dispose()
      for (const material of this.sketchMaterials) material.dispose()
      this.sketch = null
      this.sketchMaterials = []
    }
    if (!lines?.length) return
    const g = this.grid
    const x0 = ((g.cols - 1) * g.cellSize) / 2
    const z0 = ((g.rows - 1) * g.cellSize) / 2
    const group = new THREE.Group()
    group.renderOrder = 10
    const { clientWidth, clientHeight } = this.container
    for (const line of lines) {
      if (line.points.length < 2) continue
      const positions: number[] = []
      for (const p of line.points) positions.push(p.x - x0, p.y - g.zBase + 0.15, p.z - z0)
      const geometry = new LineGeometry()
      geometry.setPositions(positions)
      const material = new LineMaterial({
        color: line.color, linewidth: line.width, transparent: true, opacity: line.opacity ?? 1,
        depthTest: false, depthWrite: false, dashed: !!line.dashed, dashSize: 1.2, gapSize: 0.8, worldUnits: false,
      })
      material.resolution.set(clientWidth || 1, clientHeight || 1)
      const mesh = new Line2(geometry, material)
      if (line.dashed) mesh.computeLineDistances()
      mesh.renderOrder = 10
      group.add(mesh)
      this.sketchMaterials.push(material)
    }
    this.sketch = group
    this.world.add(group)
  }

  /**
   * Outlines in one colour over the relief, under a name of their own
   * (same frame as setSketch), drawn at once however many they are.
   */
  setOutlines(key: string, look: { lines: Array<Array<{ x: number; y: number; z: number }>>; color: string; width: number; opacity?: number; dashed?: boolean } | null) {
    const before = this.outlines.get(key)
    if (before) {
      this.world.remove(before)
      before.geometry.dispose()
      before.material.dispose()
      this.outlines.delete(key)
    }
    const g = this.grid
    const x0 = ((g.cols - 1) * g.cellSize) / 2
    const z0 = ((g.rows - 1) * g.cellSize) / 2
    const positions: number[] = []
    for (const line of look?.lines ?? []) {
      for (let i = 1; i < line.length; i++) {
        for (const p of [line[i - 1], line[i]]) positions.push(p.x - x0, p.y - g.zBase + 0.15, p.z - z0)
      }
    }
    if (!look || !positions.length) return
    const geometry = new LineSegmentsGeometry()
    geometry.setPositions(positions)
    const material = new LineMaterial({
      color: look.color, linewidth: look.width, transparent: true, opacity: look.opacity ?? 1,
      depthTest: false, depthWrite: false, dashed: !!look.dashed, dashSize: 0.8, gapSize: 0.5, worldUnits: false,
    })
    const { clientWidth, clientHeight } = this.container
    material.resolution.set(clientWidth || 1, clientHeight || 1)
    const mesh = new LineSegments2(geometry, material)
    if (look.dashed) mesh.computeLineDistances()
    mesh.renderOrder = 9
    this.outlines.set(key, mesh)
    this.world.add(mesh)
  }

  /**
   * The points of the shape being drawn or changed: discs of a few pixels,
   * whatever the distance, over the relief (same frame as setSketch).
   */
  setHandles(handles: ReadonlyArray<{ x: number; y: number; z: number; color: string; size: number }> | null) {
    if (this.handles) {
      this.world.remove(this.handles)
      for (const child of this.handles.children as THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>[]) {
        child.geometry.dispose()
        child.material.dispose()
      }
      this.handles = null
    }
    if (!handles?.length) return
    const g = this.grid
    const x0 = ((g.cols - 1) * g.cellSize) / 2
    const z0 = ((g.rows - 1) * g.cellSize) / 2
    this.discTexture ??= disc()
    const group = new THREE.Group()
    const sheet = (points: typeof handles, color: string, size: number, order: number) => {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p.x - x0, p.y - g.zBase + 0.15, p.z - z0]), 3))
      const dots = new THREE.Points(geometry, new THREE.PointsMaterial({
        color, size: size * this.pixelRatio, sizeAttenuation: false, map: this.discTexture, transparent: true, alphaTest: 0.05, depthTest: false, depthWrite: false, fog: false,
      }))
      dots.renderOrder = order
      group.add(dots)
    }
    // One white rim under each colour and size.
    const kinds = new Map<string, Array<(typeof handles)[number]>>()
    for (const handle of handles) {
      const key = `${handle.color} ${handle.size}`
      kinds.set(key, [...(kinds.get(key) ?? []), handle])
    }
    for (const points of kinds.values()) {
      sheet(points, '#ffffff', points[0].size + 5, 11)
      sheet(points, points[0].color, points[0].size, 12)
    }
    this.handles = group
    this.world.add(group)
  }

  /** Where a point of the terrain (grid metres, real altitude) shows on the page (px), or null behind the camera. */
  screenOf(x: number, y: number, altitude: number): { x: number; y: number } | null {
    const g = this.grid
    const at = new THREE.Vector3(x - ((g.cols - 1) * g.cellSize) / 2, (altitude - g.zBase) * this.world.scale.y, y - ((g.rows - 1) * g.cellSize) / 2)
    at.project(this.camera)
    if (at.z > 1) return null
    const rect = this.container.getBoundingClientRect()
    return { x: rect.left + ((at.x + 1) / 2) * rect.width, y: rect.top + ((1 - at.y) / 2) * rect.height }
  }

  /** The eye of the view: from (x, y in grid metres, real altitude, 1) to clip space, the size of the picture (px), how much heights are stretched. */
  eye(): { matrix: number[]; width: number; height: number; rise: number } {
    const g = this.grid
    const scale = this.world.scale.y
    this.camera.updateMatrixWorld()
    const matrix = new THREE.Matrix4().set(
      1, 0, 0, -((g.cols - 1) * g.cellSize) / 2,
      0, 0, scale, -g.zBase * scale,
      0, 1, 0, -((g.rows - 1) * g.cellSize) / 2,
      0, 0, 0, 1,
    ).premultiply(this.camera.matrixWorldInverse).premultiply(this.camera.projectionMatrix)
    const { clientWidth: width, clientHeight: height } = this.container
    return { matrix: matrix.elements, width, height, rise: scale }
  }

  /** Whether the relief stands between the eye and a point (grid metres, real altitude): the far side of a hill. */
  behindGround(x: number, y: number, altitude: number): boolean {
    const at = this.screenOf(x, y, altitude)
    const hit = at && this.groundAt({ clientX: at.x, clientY: at.y })
    if (!hit) return false
    const g = this.grid
    const far = (px: number, py: number) => Math.hypot(px - ((g.cols - 1) * g.cellSize) / 2 - this.camera.position.x, py - ((g.rows - 1) * g.cellSize) / 2 - this.camera.position.z)
    const spot = far(x, y)
    return far(hit.col * g.cellSize, hit.row * g.cellSize) < spot - Math.max(3, spot * 0.03)
  }

  /** One finger or the left button draws instead of turning the view; two fingers, the wheel and the right button still move it. */
  reserveDrag(on: boolean) {
    this.controls.mouseButtons.LEFT = on ? null : THREE.MOUSE.ROTATE
    this.controls.touches.ONE = on ? null : THREE.TOUCH.ROTATE
  }

  /** The view holds still while a point is dragged over the terrain. */
  holdCamera(on: boolean) {
    if (!this.walk) this.controls.enabled = !on
  }

  /**
   * The terrain point under a pointer, as fractional { col, row } of the mesh
   * grid, or null off the terrain. A march along the ray over the mesh's
   * current heights (dug works and all), cheap enough for every move of
   * the mouse, where a raycast through a million triangles is not.
   */
  groundAt(event: { clientX: number; clientY: number }): { col: number; row: number } | null {
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(this.pointer(event), this.camera)
    const g = this.grid
    const x0 = ((g.cols - 1) * g.cellSize) / 2
    const z0 = ((g.rows - 1) * g.cellSize) / 2
    const scale = this.world.scale.y
    // World → mesh frame: the world group only scales y.
    const origin = raycaster.ray.origin.clone()
    const direction = raycaster.ray.direction.clone()
    origin.y /= scale
    direction.y /= scale
    direction.normalize()
    const surface = (x: number, z: number): number | null => {
      const fc = (x + x0) / g.cellSize
      const fr = (z + z0) / g.cellSize
      if (fc < 0 || fr < 0 || fc > g.cols - 1 || fr > g.rows - 1) return null
      return this.drawnHeight(x + x0, z + z0)
    }
    const step = g.cellSize * 0.75
    const maxDistance = Math.max(this.size.width, this.size.depth) * 8
    let previous = 0
    let entered = false
    for (let t = 0; t < maxDistance; t += step) {
      const x = origin.x + direction.x * t
      const z = origin.z + direction.z * t
      const ground = surface(x, z)
      if (ground == null) {
        if (entered) return null
        previous = t
        continue
      }
      entered = true
      if (origin.y + direction.y * t <= ground) {
        // Between the last step above and this one below: halve the interval.
        let low = previous
        let high = t
        for (let k = 0; k < 12; k++) {
          const mid = (low + high) / 2
          const h = surface(origin.x + direction.x * mid, origin.z + direction.z * mid)
          if (h != null && origin.y + direction.y * mid <= h) high = mid
          else low = mid
        }
        const x1 = origin.x + direction.x * high
        const z1 = origin.z + direction.z * high
        return { col: (x1 + x0) / g.cellSize, row: (z1 + z0) / g.cellSize }
      }
      previous = t
    }
    return null
  }

  /** Height (m) under a point of the local frame (x east, z south, origin north-west), nearest vertex. */
  heightAt(x: number, z: number): number {
    const g = this.grid
    const c = Math.min(g.cols - 1, Math.max(0, Math.round(x / g.cellSize)))
    const r = Math.min(g.rows - 1, Math.max(0, Math.round(z / g.cellSize)))
    return g.heights[r * g.cols + c]
  }

  /** The terrain point under a pointer event: { col, row } of the mesh grid, or null. */
  pick(event: { clientX: number; clientY: number }): { col: number; row: number } | null {
    const rect = this.container.getBoundingClientRect()
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    )
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(pointer, this.camera)
    // Only the tiles the ray goes through, then those the next image needs again.
    const { geometry } = this.terrain
    const { groups } = geometry
    this.showTiles((box) => raycaster.ray.intersectsBox(box))
    const hit = raycaster.intersectObject(this.terrain)[0]
    geometry.groups = groups
    if (!hit?.uv) return null
    const g = this.grid
    return { col: Math.round(hit.uv.x * (g.cols - 1)), row: Math.round((1 - hit.uv.y) * (g.rows - 1)) }
  }

  /** One image; true while the scene keeps moving by itself (damped camera, walk). */
  private frame(changed: boolean): boolean {
    if (!changed && this.cars) {
      this.still.pass(this.renderer, this.scene, this.camera, this.cars.group, this.contactShade, this.cars.around)
      return false
    }
    this.still.forget()
    const now = performance.now()
    const since = now - this.lastFrame
    const dt = Math.min(0.1, since / 1000)
    this.lastFrame = now
    const sides = this.sides()
    for (const side of sides) side.onFrame?.()
    let moving = false
    // The camera glides to its stop in the same time on every machine, not in the same number of images.
    for (const side of sides) side.controls.dampingFactor = 1 - 0.95 ** ((this.wasMoving ? Math.min(1000, since) : 16) * 0.06)
    if (this.walk) {
      this.updateWalk(dt)
      // Standing still, nothing is drawn: a key or a finger wakes the view.
      const { keys, drag } = this.walk
      moving = !!drag || keys.up || keys.down || keys.left || keys.right
    } else {
      if (anyFlyKey(this.fly) && this.controls.enabled) {
        const { width, depth } = this.size
        const next = flyStep(this.camera.position, this.controls.target, this.fly, dt, {
          minDistance: this.controls.minDistance,
          maxDistance: this.controls.maxDistance,
          halfWidth: width / 2,
          halfDepth: depth / 2,
        })
        this.camera.position.set(next.camera.x, next.camera.y, next.camera.z)
        this.controls.target.set(next.target.x, next.target.y, next.target.z)
        this.controls.update()
        moving = true
      } else {
        for (const side of sides) moving = side.controls.update() || moving
      }
      this.settleCamera()
    }
    const owed = sides.map((side) => side.plantsOn && side.living.update(this.camera, side.container.clientHeight, now, side === this && this.wasMoving && this.sharpness.spent)).some(Boolean)
    const ratio = this.pixelRatio * this.sharpness.frame(moving, now, this.wasMoving ? since : null)
    if (ratio !== this.renderer.getPixelRatio()) this.renderer.setPixelRatio(ratio)
    this.wasMoving = moving
    // A machine found too slow for the detailed plants also drops the contact shade.
    if (this.quality === 'high' && detailGovernor().budget < BUDGETS[1]) this.setQuality('medium')
    // One shadow map per image: of two lands that owe theirs, each has its turn.
    const due = sides.filter((side) => !side.veiled && side.owesShadows())
    const shaded = due.find((side) => side !== this.lastShaded) ?? due[0]
    if (shaded) this.lastShaded = shaded
    for (const side of sides) if (!side.veiled) side.draw(side === shaded)
    this.handKit?.group.removeFromParent()
    if (!this.handKit && !this.beside) {
      clearTimeout(this.warming)
      this.warming = setTimeout(() => this.warmUp(), WARM_UP_AFTER_MS)
    }
    return moving || owed || due.length > 1 || this.sharpness.owes(now)
  }

  /** This land as the eye sees it, on the canvas or on its half of it. */
  private draw(shaded: boolean) {
    const { renderer, camera } = this
    this.sky.follow(camera)
    if (shaded) this.drawShadows()
    this.particles.visible = this.particles.geometry.drawRange.count > 0
    camera.updateMatrixWorld()
    const sight = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    this.showTiles((box) => sight.intersectsBox(box))
    const half = this.half()
    if (half) {
      const { x, y, width, height } = half
      renderer.setViewport(x, y, width, height)
      renderer.setScissor(x, y, width, height)
      renderer.setScissorTest(true)
    }
    if (this.contactShade) this.contactShade.render(renderer, this.scene, camera, half)
    else renderer.render(this.scene, camera)
    this.discard()
  }

  /** Has the shaders of the gestures to come made (handKit.ts), once the scene has been still for a moment. */
  private warmUp() {
    this.discTexture ??= disc()
    this.handKit = new HandKit(this.discTexture)
    this.renderer.setRenderTarget(this.contactShade?.target ?? null)
    this.renderer.compile(this.handKit.group, this.camera, this.scene)
    this.renderer.setRenderTarget(null)
    // The driver works on its own meanwhile; then one image with them.
    this.warming = setTimeout(() => {
      this.scene.add(this.handKit!.group)
      this.loop.invalidate()
    }, WARM_UP_AFTER_MS)
  }

  /** Layers laid again since the last image: what they were made of. */
  private retired: { dispose(): void }[] = []

  /**
   * Thrown away once the next image is drawn, with what takes its place: a
   * shader nobody holds any more is forgotten, and made again it holds the
   * hand up for a tenth of a second.
   */
  private retire(...old: { dispose(): void }[]) {
    this.retired.push(...old)
  }

  private discard() {
    for (const one of this.retired.splice(0)) one.dispose()
  }

  dispose() {
    const { host } = this
    clearTimeout(this.warming)
    this.handKit?.dispose()
    if (host) {
      this.container.removeEventListener('pointerdown', this.onWalkBeside)
      host.setBeside(null)
      // Its shapes are thrown away, not what the two lands had in common.
      this.contactShade = null
      this.droneUniforms = {}
      this.terrain.geometry.deleteAttribute('uv')
    } else {
      this.beside?.dispose()
      this.loop.stop()
    }
    this.controls.removeEventListener('change', this.onControlsChange)
    this.container.removeEventListener('wheel', this.onGestureWheel, true)
    this.container.removeEventListener('pointerdown', this.onGestureDown, true)
    window.removeEventListener('pointerup', this.onGestureUp, true)
    window.removeEventListener('pointercancel', this.onGestureUp, true)
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored)
    this.resizeObserver.disconnect()
    this.controls.dispose()
    if (this.onWheel) this.renderer.domElement.removeEventListener('wheel', this.onWheel)
    this.blocks?.geometry.dispose()
    this.setBuildings(null)
    this.setRoads(null)
    this.stopWalk()
    this.setPlants(null)
    this.living.dispose()
    if (!host) this.shelf?.dispose()
    this.setFences(null)
    this.setStillWater(null)
    this.setPontoons(null)
    this.setFigures(null)
    this.setFurnishings(null)
    this.setGhostFurnishings(null)
    this.setRibbons(null)
    this.setGhostPlant(null)
    this.setSketch(null)
    for (const key of [...this.outlines.keys()]) this.setOutlines(key, null)
    this.setHandles(null)
    this.discard()
    this.discTexture?.dispose()
    this.stars?.geometry.dispose()
    this.contactShade?.dispose()
    this.still.dispose()
    this.sky.dispose()
    this.earth.dispose()
    this.shadeTexture.dispose()
    this.sunLight.shadow.map?.depthTexture?.dispose()
    this.sunLight.dispose()
    this.fine?.mesh.geometry.dispose()
    this.terrain.geometry.dispose()
    if (!host) {
      this.setDronePatch('whole', null)
      this.setDronePatch('near', null)
      this.material.map?.dispose()
    }
    this.noDrone.dispose()
    for (const picture of this.pictures) picture.dispose()
    this.material.dispose()
    this.particles.geometry.dispose()
    this.overlayTexture.dispose()
    this.waterTexture.dispose()
    this.sunTexture.dispose()
    this.disposeCold()
    this.coldTexture.dispose()
    if (host) return
    this.renderer.dispose()
    // Hand the GPU context back to Chrome now, not at the next garbage collection.
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
