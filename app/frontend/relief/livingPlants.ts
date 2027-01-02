// The plants near the eye, drawn branch by branch with their leaves, flowers
// and fruits; the others keep the simple shapes of plantModels.ts, which
// hands this layer its plants and hides the shapes of those it draws.
//
// One mesh per model, one instance per plant. Models are made between two
// images, the largest on the screen first: a garden opens at once in simple
// shapes and comes to life in a second or two. Only scene-level modules
// import this file.

import * as THREE from 'three'
import { plantHeading, seasonLook, sizeAt, sizeJitter, type PlantStrata, type ScenePlant } from './growth.ts'
import { barkColor, flowerColor, fruitColor } from './plantLook.ts'
import { ATLAS_CELL, ATLAS_COLUMNS, ATLAS_ROWS, paintAtlas } from './livingAtlas.ts'
import { DetailGovernor, drawnSize, LEVELS, modelRequest, shareDetail, sunDetail, type Level, type ModelRequest } from './livingDetail.ts'
import { growModel, type LivingModel } from './livingModels.ts'
import { leafPaint, shadePaint, STRAW, TWIGS } from './plantPaint.ts'
import { SunCasters, type SunShelf } from './sunCasters.ts'

/** The choice is made again at most this often while the view moves (ms). */
const CHOOSE_MS = 90
/** The models just made are shown at most this often, while others are still being made (ms). */
const SHOW_MS = 120
/** Time taken at once to make models (ms): under one image. */
const WORK_MS = 7
/** Models kept in memory for the next scene, and on the GPU for this one. */
const KEPT_MODELS = 400
const KEPT_MESHES = 260

/** How many triangles this machine can afford: learnt once per page, whatever the scene. */
let governor: DetailGovernor | null = null
export function detailGovernor(): DetailGovernor {
  if (!governor) {
    const { phone, modest } = thisDevice()
    governor = new DetailGovernor(phone || modest)
  }
  return governor
}

/** A phone (small touch screen), or a computer with little memory or few cores. */
export function thisDevice(): { phone: boolean; modest: boolean } {
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600
  return { phone, modest: memory <= 4 || (navigator.hardwareConcurrency || 8) <= 4 }
}

/** Models already grown, oldest use first. */
const grown = new Map<string, LivingModel>()
function modelOf(request: ModelRequest): LivingModel {
  const known = grown.get(request.key)
  const model = known ?? growModel(request.spec)
  grown.delete(request.key)
  grown.set(request.key, model)
  if (grown.size > KEPT_MODELS) grown.delete(grown.keys().next().value!)
  return model
}

/** The buffers of a model, the same for every scene that draws it: two lands side by side send it once. */
const BUFFERS = new WeakMap<LivingModel, [string, THREE.BufferAttribute][]>()
function buffersOf(model: LivingModel): [string, THREE.BufferAttribute][] {
  const known = BUFFERS.get(model)
  if (known) return known
  const made: [string, THREE.BufferAttribute][] = [
    ['position', new THREE.BufferAttribute(model.position, 3)],
    ['normal', new THREE.BufferAttribute(model.normal, 4, true)],
    ['uv', new THREE.BufferAttribute(model.uv, 2, true)],
    ['aAnchor', new THREE.BufferAttribute(model.anchor, 3)],
    ['aInfo', new THREE.BufferAttribute(model.info, 4)],
    ['index', new THREE.BufferAttribute(model.index, 1)],
  ]
  BUFFERS.set(model, made)
  return made
}

/** What each plant wears this month, per instance. */
const PAINTS = ['aLeaf', 'aSeason', 'aFlower', 'aFruit', 'aBark'] as const
type Paint = (typeof PAINTS)[number]

type Drawn = {
  mesh: THREE.InstancedMesh
  request: ModelRequest
  capacity: number
  /** The choice it was last part of. */
  used: number
  /** The plants on its instances, as last written; null when they must be written again. */
  crowd: number[] | null
}

/** Lays the simple shapes of the plants `skipped` leaves out, for the sun (kept by PlantLayer). */
export type SimpleShapes = (casters: SunCasters, skipped: Uint8Array) => void

/** Where, what and when the layer's plants are (kept by PlantLayer). */
export type LivingState = {
  year: number
  month: number
  colors: Record<PlantStrata, string>
  natural: boolean
  shade: Float32Array | null
  frame: { x0: number; z0: number; zBase: number; exaggeration: number }
}

export class LivingPlants {
  group = new THREE.Group()
  /** Its part of what this machine can draw: half of it when two lands are seen at once. */
  private share = 1
  /** Something new to draw (a model is ready): the scene asks for an image. */
  onReady: (() => void) | null = null
  /** Drawn at all: off for the X-ray view, or when the person prefers simple shapes. */
  private on = true
  private plants: ScenePlant[] = []
  private altitudes: Float32Array = new Float32Array()
  private state: LivingState | null = null
  private dots = true
  private hide: (hidden: Uint8Array) => void = () => {}
  private simple: SimpleShapes = () => {}
  /** Per plant: is its simple shape hidden, its level (-1: none), its size on the screen. */
  private hidden = new Uint8Array()
  private levels: Int8Array = new Int8Array()
  private pixels = new Float32Array()
  /** Per plant, for the year shown: middle, height, radius and half its depth (0 high: not there). */
  private places = new Float32Array()
  private requests: (ModelRequest | null)[] = []
  private paints: (Record<Paint, [number, number, number]> | null)[] = []
  private drawn = new Map<string, Drawn>()
  private waiting = new Map<string, { request: ModelRequest; pixels: number }>()
  private material: THREE.MeshLambertMaterial | null = null
  /** The leaves as the sun sees them (projected shadows), with the same season. */
  private depthMaterial: THREE.MeshDepthMaterial | null = null
  private work: ReturnType<typeof setTimeout> | null = null
  private turn = 0
  private chosenAt = -Infinity
  private dirty = true
  /** The plants themselves changed (size, colour, season), not just the eye's place: every instance is written again. */
  private restated = true
  private view = new THREE.Matrix4()
  private seen = new THREE.Matrix4()
  private lastHeight = 0
  private lastFrame = -Infinity
  private budget = -1
  private disposed = false
  /** What the sun sees of them (sunCasters.ts), whatever the eye looks at: nothing without a shelf. */
  private shelf: SunShelf | null = null
  private casters: SunCasters | null = null
  /** Per plant, for the sun: its level, the model it asks for, the one it last had. */
  private sunLevels: Int8Array = new Int8Array()
  private sunRequests: (ModelRequest | null)[] = []
  private sunModels: (ModelRequest | null)[] = []
  private sunWaiting = new Map<string, ModelRequest>()
  /** Models the shelf has no room for, this year: those plants are cast as their simple shape. */
  private sunRefused = new Set<string>()
  private sunCleared = false
  private sunStale = true
  private sunRound = 0

  private readonly lender: LivingPlants | null

  /** `lender`: the plants of the land on the other half of the picture, whose painted sheet and materials these share. */
  constructor(lender: LivingPlants | null = null) {
    this.lender = lender
  }

  /** The plants to draw, how to hide the simple shape of some of them, and how to have it cast a shadow. */
  attach(plants: ScenePlant[], altitudes: Float32Array, hide: (hidden: Uint8Array) => void, simple: SimpleShapes = () => {}) {
    this.plants = plants
    this.altitudes = altitudes
    this.hide = hide
    this.simple = simple
    this.sunLevels = new Int8Array(plants.length).fill(-1)
    this.sunRequests = plants.map(() => null)
    this.sunModels = plants.map(() => null)
    this.sunWaiting.clear()
    this.sunStale = true
    this.hidden = new Uint8Array(plants.length)
    this.levels = new Int8Array(plants.length).fill(-1)
    this.pixels = new Float32Array(plants.length)
    this.places = new Float32Array(plants.length * 6)
    this.requests = plants.map(() => null)
    this.paints = plants.map(() => null)
    this.state = null
    this.waiting.clear()
    this.restated = true
    this.dirty = true
  }

  detach() {
    this.group.removeFromParent()
    this.attach([], new Float32Array(), () => {})
    for (const drawn of this.drawn.values()) drawn.mesh.visible = false
  }

  set enabled(on: boolean) {
    if (on === this.on) return
    this.on = on
    this.sunStale = true
    this.sunRound++
    this.restated = true
    this.dirty = true
  }

  shareWith(share: number) {
    this.share = share
    this.sunStale = true
  }

  setDots(on: boolean) {
    this.dots = on
    this.sunStale = true
    this.paints.fill(null)
    this.restated = true
    this.dirty = true
  }

  /** The year, the month, the colours or the frame changed. */
  setState(state: LivingState) {
    const before = this.state
    this.state = state
    this.restated = true
    this.dirty = true
    this.sunStale = true
    this.paints.fill(null)
    if (before && before.year === state.year && before.frame === state.frame) return
    this.requests.fill(null)
    this.sunRequests.fill(null)
    this.sunRefused.clear()
    this.sunCleared = false
    const { x0, z0, zBase, exaggeration } = state.frame
    this.plants.forEach((plant, i) => {
      const size = this.sizeOf(plant)
      const at = i * 6
      if (!size) {
        this.places[at + 3] = 0
        return
      }
      const { height, radius, depth } = drawnSize(plant, size)
      this.places[at] = plant.x - x0
      this.places[at + 1] = (this.altitudes[i] - zBase) * exaggeration
      this.places[at + 2] = plant.y - z0
      this.places[at + 3] = height
      this.places[at + 4] = radius
      this.places[at + 5] = depth
    })
  }

  /** The hand carries some plants: each keeps its model, only its place changes. */
  moved(indices: readonly number[]) {
    if (!this.state) return
    const { x0, z0, zBase, exaggeration } = this.state.frame
    const matrix = new THREE.Matrix4()
    const touched = new Set(indices)
    for (const i of indices) {
      const at = i * 6
      this.places[at] = this.plants[i].x - x0
      this.places[at + 1] = (this.altitudes[i] - zBase) * exaggeration
      this.places[at + 2] = this.plants[i].y - z0
    }
    this.sunStale = true
    for (const { mesh, crowd } of this.drawn.values()) {
      if (!mesh.visible || !crowd) continue
      crowd.forEach((i, slot) => {
        if (!touched.has(i)) return
        mesh.getMatrixAt(slot, matrix)
        mesh.setMatrixAt(slot, matrix.setPosition(this.places[i * 6], this.places[i * 6 + 1], this.places[i * 6 + 2]))
        mesh.instanceMatrix.needsUpdate = true
      })
    }
  }

  private sizeOf(plant: ScenePlant): { height: number; spread: number } | null {
    const size = sizeAt(plant, this.state!.year - plant.start)
    if (!size) return null
    const jitter = sizeJitter(plant)
    return { height: size.height * jitter, spread: size.spread * jitter }
  }

  /**
   * Before each image: chooses the plants to draw for what `camera` sees on
   * a canvas `height` CSS pixels high. `moving`: the last image was part of
   * the same movement, so the time since then says how fast the machine
   * draws. Returns true when a choice is still owed: another image is needed.
   */
  update(camera: THREE.PerspectiveCamera, height: number, now: number, moving: boolean): boolean {
    if (!this.state || !this.plants.length) return false
    if (moving && this.on && this.group.parent?.visible !== false) detailGovernor().frame(now - this.lastFrame)
    this.lastFrame = now
    const budget = this.on ? detailGovernor().budget * this.share : 0
    if (budget !== this.budget) {
      this.dirty = true
      this.sunStale = true
      // The machine gave up the leaves, or has them back: the shadows follow.
      if (!budget !== !this.budget) this.sunRound++
    }
    camera.updateMatrixWorld()
    this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (!this.dirty && height === this.lastHeight && this.view.equals(this.seen)) return false
    if (!this.dirty && now - this.chosenAt < CHOOSE_MS) return true
    this.budget = budget
    this.seen.copy(this.view)
    this.lastHeight = height
    this.chosenAt = now
    this.dirty = false
    this.choose(camera, height, budget)
    return false
  }

  private choose(camera: THREE.PerspectiveCamera, height: number, budget: number) {
    const { places, pixels } = this
    const frustum = new THREE.Frustum().setFromProjectionMatrix(this.view)
    const sphere = new THREE.Sphere()
    const perPixel = height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    for (let i = 0; i < this.plants.length; i++) {
      const at = i * 6
      const tall = places[at + 3]
      pixels[i] = 0
      if (!tall || !budget) continue
      const wide = places[at + 4] * 2
      sphere.center.set(places[at], places[at + 1] + tall / 2, places[at + 2])
      sphere.radius = Math.hypot(tall, wide) * 0.65
      if (!frustum.intersectsSphere(sphere)) continue
      const distance = Math.max(camera.near, sphere.center.distanceTo(camera.position))
      pixels[i] = (Math.max(tall, wide) / distance) * perPixel
    }
    this.levels = shareDetail(pixels, this.levels, budget)
    this.turn++
    this.waiting.clear()
    const crowds = new Map<Drawn, number[]>()
    for (let i = 0; i < this.levels.length; i++) {
      const drawn = this.levels[i] < 0 ? null : this.drawnFor(i, this.levels[i] as Level)
      this.hidden[i] = drawn ? 1 : 0
      if (!drawn) continue
      const crowd = crowds.get(drawn)
      if (crowd) crowd.push(i)
      else crowds.set(drawn, [i])
    }
    for (const drawn of this.drawn.values()) {
      if (this.restated) drawn.crowd = null
      drawn.mesh.visible = crowds.has(drawn)
    }
    this.restated = false
    for (const [drawn, crowd] of crowds) {
      drawn.used = this.turn
      // The eye moved a little and every plant keeps its model: nothing to send to the GPU again.
      if (drawn.crowd?.length === crowd.length && crowd.every((plant, slot) => plant === drawn.crowd![slot])) continue
      this.fill(drawn, crowd)
    }
    this.hide(this.hidden)
    this.prune()
    if (this.waiting.size) this.schedule()
  }

  /** The mesh plant `i` is drawn with, or null while none is ready; the one it asks for is queued. */
  private drawnFor(i: number, level: Level): Drawn | null {
    const plant = this.plants[i]
    const known = this.requests[i]
    const request = known && known.spec.detail === LEVELS[level].detail ? known
      : modelRequest(plant, this.sizeOf(plant)!, this.state!.year - plant.start, level)
    this.requests[i] = request
    const exact = this.drawn.get(request.key)
    if (exact) return exact
    const queued = this.waiting.get(request.key)
    if (!queued || queued.pixels < this.pixels[i]) this.waiting.set(request.key, { request, pixels: this.pixels[i] })
    // Meanwhile, the closest one of the same kind, stretched: years go by without a gap.
    let best: Drawn | null = null
    let gap = Infinity
    const kind = request.family.slice(0, -1)
    for (const drawn of this.drawn.values()) {
      if (!drawn.request.family.startsWith(kind)) continue
      const a = drawn.request.spec
      const b = request.spec
      const d = Math.abs(Math.log(a.height / b.height)) + Math.abs(Math.log(a.radius / a.height / (b.radius / b.height)))
        + Math.abs(a.trunk / a.height - b.trunk / b.height) * 3 + (drawn.request.family === request.family ? 0 : 0.6)
      if (d < gap) { gap = d; best = drawn }
    }
    return gap < 1.6 ? best : null
  }

  /** Puts plants `crowd` on the instances of a mesh. */
  private fill(drawn: Drawn, crowd: number[]) {
    drawn.crowd = crowd
    if (crowd.length > drawn.capacity) this.grow(drawn, crowd.length)
    const { mesh, request: { spec } } = drawn
    const matrix = new THREE.Matrix4()
    const buffers = PAINTS.map((name) => mesh.geometry.getAttribute(name) as THREE.InstancedBufferAttribute)
    crowd.forEach((i, slot) => {
      mesh.setMatrixAt(slot, this.standing(i, spec, matrix))
      const paint = (this.paints[i] ??= this.paintOf(i))
      PAINTS.forEach((name, k) => buffers[k].setXYZ(slot, ...paint[name]))
    })
    mesh.count = crowd.length
    mesh.instanceMatrix.needsUpdate = true
    for (const buffer of buffers) buffer.needsUpdate = true
  }

  /** Where plant `i` stands and how a model of `spec` is stretched to its size. */
  private standing(i: number, spec: { height: number; radius: number }, matrix: THREE.Matrix4): THREE.Matrix4 {
    const at = i * 6
    return matrix.compose(
      POSITION.set(this.places[at], this.places[at + 1], this.places[at + 2]),
      TURN.setFromAxisAngle(UP, plantHeading(this.plants[i])),
      SCALE.set(this.places[at + 4] / spec.radius, this.places[at + 3] / spec.height, this.places[at + 5] / spec.radius),
    )
  }

  private paintOf(i: number): Record<Paint, [number, number, number]> {
    const plant = this.plants[i]
    const { month, colors, natural, shade } = this.state!
    const season = seasonLook(plant, month)
    const look = plant.look
    const shaded = shade?.[i] ?? 0
    const woody = plant.form === 'tree' || plant.form === 'bush' || plant.form === 'climber'
    const leaf = leafPaint(new THREE.Color(), plant, season, colors, natural)
    // Fresh leaves are lighter and yellower.
    if (natural && month < 6 && season.leaf < 1) leaf.lerp(new THREE.Color('#b9cf5a').multiplyScalar(0.75), 0.4 * (1 - season.leaf))
    const bark = woody ? new THREE.Color(barkColor(look)).lerp(new THREE.Color(TWIGS), 0.2)
      : plant.genus === 'rheum' ? new THREE.Color('#b8485a')
      : new THREE.Color(STRAW)
    const flower = new THREE.Color(flowerColor(look, plant.seed))
    const fruit = new THREE.Color(fruitColor(look, plant.form === 'tree'))
    // What the painted greys of the sheet take away is given back.
    const rgb = (color: THREE.Color, gain: number): [number, number, number] => shadePaint(color, shaded).multiplyScalar(gain).toArray() as [number, number, number]
    return {
      aLeaf: rgb(leaf, 2.45),
      aFlower: rgb(flower, 1.15),
      aFruit: rgb(fruit, 1.15),
      aBark: rgb(bark, woody ? 1.9 : 2.5),
      aSeason: [season.leaf, this.dots && season.blossom ? 1 : 0, this.dots && season.fruit ? 1 : 0],
    }
  }

  // ---- Models, made between two images -------------------------------------------

  private schedule() {
    if (this.work != null || this.disposed) return
    this.work = setTimeout(() => {
      this.work = null
      this.make()
    }, 0)
  }

  /** The painted sheet and what is drawn with it, made piece by piece until `until`; the lender's where there is one. */
  private paint(until: number): boolean {
    if (this.material) return true
    if (this.lender) {
      if (!this.lender.paint(until)) return false
      this.material = this.lender.material
      this.depthMaterial = this.lender.depthMaterial
      return true
    }
    while (!this.material && performance.now() < until) {
      const sheet = paintAtlas()
      if (!sheet) continue
      this.material = livingMaterial(sheet, 4)
      this.depthMaterial = livingDepthMaterial(this.material.map)
    }
    return !!this.material
  }

  private make() {
    if (this.disposed || (!this.waiting.size && !this.sunWaiting.size)) return
    const until = performance.now() + WORK_MS
    if (!this.paint(until)) return this.schedule()
    if (!this.waiting.size) return this.makeForSun(until)
    const queue = [...this.waiting.values()].sort((a, b) => b.pixels - a.pixels)
    for (const { request } of queue) {
      this.drawn.set(request.key, this.meshOf(request))
      this.waiting.delete(request.key)
      if (performance.now() > until) break
    }
    // Shown a few at a time: an image for each would keep the machine busy drawing the same garden.
    if (!this.waiting.size || performance.now() - this.chosenAt > SHOW_MS) {
      this.dirty = true
      this.onReady?.()
    }
    if (this.waiting.size || this.sunWaiting.size) this.schedule()
  }

  // ---- What the sun sees ------------------------------------------------------------

  /** Has the plants cast their shadows from `shelf`, or each from the mesh the eye sees (null). */
  castFrom(shelf: SunShelf | null) {
    if (shelf === this.shelf) return
    this.shelf = shelf
    this.casters?.dispose()
    this.casters = null
    this.sunStale = true
    this.sunRound++
  }

  /** They stand there for the shadow map only (scene.ts). */
  showCasters(on: boolean) {
    if (this.casters) this.casters.group.visible = on
  }

  /** Grows each time the sun sees other models of the plants: their shadows are drawn again. */
  get castings(): number {
    return this.sunRound
  }

  /**
   * The plants as the sun sees them, laid if anything about them changed;
   * null while their own meshes cast (no sheet yet, or simple shapes only,
   * which are the same from everywhere).
   */
  castShadows(): SunCasters | null {
    if (!this.shelf || !this.on || !this.state || !this.plants.length || !detailGovernor().budget) return null
    if (!this.material) {
      this.sunStale = true
      this.askForSun()
      return null
    }
    this.casters ??= new SunCasters(this.shelf, this.material)
    if (this.casters.group.parent !== this.group) this.group.add(this.casters.group)
    if (!this.sunStale && this.casters.fresh) return this.casters
    this.askForSun()
    this.sunStale = false
    const { casters, places } = this
    const matrix = new THREE.Matrix4()
    const cast = new Uint8Array(this.plants.length)
    casters.begin()
    for (let i = 0; i < this.plants.length; i++) {
      if (!places[i * 6 + 3] || this.sunLevels[i] < 0) continue
      // Until its model is made, the last one it had, stretched; the first time, its simple shape.
      const wanted = this.sunRequests[i]!
      const request = this.shelf.get(wanted.key) ? wanted : this.sunModels[i]
      if (!request) continue
      const season = seasonLook(this.plants[i], this.state.month)
      if (!casters.add(request.key, this.standing(i, request.spec, matrix), [season.leaf, this.dots && season.blossom ? 1 : 0, this.dots && season.fruit ? 1 : 0])) continue
      this.sunModels[i] = request
      cast[i] = 1
    }
    this.simple(casters, cast)
    casters.lay()
    return casters
  }

  /** The models the sun wants of the plants at the year shown, by their size alone: those not on the shelf are made between two images. */
  private askForSun() {
    const { plants, places } = this
    const sizes = Float32Array.from(plants, (_, i) => (places[i * 6 + 3] ? Math.max(places[i * 6 + 3], places[i * 6 + 4] * 2) : 0))
    this.sunLevels = sunDetail(sizes, this.sunLevels, detailGovernor().budget * this.share)
    this.sunWaiting.clear()
    plants.forEach((plant, i) => {
      const level = this.sunLevels[i]
      if (level < 0) return
      const known = this.sunRequests[i]
      const request = known && known.spec.detail === LEVELS[level].detail ? known
        : modelRequest(plant, this.sizeOf(plant)!, this.state!.year - plant.start, level as Level)
      this.sunRequests[i] = request
      if (!this.shelf!.get(request.key) && !this.sunRefused.has(request.key)) this.sunWaiting.set(request.key, request)
    })
    if (this.sunWaiting.size) this.schedule()
  }

  /** The sun's models, once the eye has all of its own; the shadows are drawn again when the last one is there. */
  private makeForSun(until: number) {
    for (const [key, request] of this.sunWaiting) {
      if (!this.shelf) return
      if (this.shelf.put(key, modelOf(request))) this.sunWaiting.delete(key)
      else if (this.sunCleared) {
        this.sunRefused.add(key)
        this.sunWaiting.delete(key)
      } else {
        // No room: the models of other years leave, and those of this one are set again.
        this.sunCleared = true
        this.shelf.clear()
        this.askForSun()
        break
      }
      if (performance.now() > until) break
    }
    if (this.sunWaiting.size) return this.schedule()
    this.sunStale = true
    this.sunRound++
    this.onReady?.()
  }

  private meshOf(request: ModelRequest): Drawn {
    const model = modelOf(request)
    const geometry = new THREE.BufferGeometry()
    for (const [name, buffer] of buffersOf(model)) name === 'index' ? geometry.setIndex(buffer) : geometry.setAttribute(name, buffer)
    const drawn: Drawn = { mesh: null as unknown as THREE.InstancedMesh, request, capacity: 0, used: this.turn, crowd: null }
    this.grow(drawn, 1, geometry)
    return drawn
  }

  /** Room for `count` plants on a mesh. */
  private grow(drawn: Drawn, count: number, fresh?: THREE.BufferGeometry) {
    const capacity = Math.max(4, Math.ceil(count * 1.5))
    let geometry = fresh
    if (!geometry) {
      // Same model, new instance buffers: the old ones leave the GPU with their geometry.
      const old = drawn.mesh.geometry
      geometry = new THREE.BufferGeometry()
      for (const name of ['position', 'normal', 'uv', 'aAnchor', 'aInfo']) geometry.setAttribute(name, old.getAttribute(name))
      geometry.setIndex(old.index)
      this.drop(drawn)
    }
    for (const name of PAINTS) {
      geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage))
    }
    const mesh = new THREE.InstancedMesh(geometry, this.material!, capacity)
    mesh.userData.plant = true
    // Made as the eye moves, between two drawings of the shadows it stands in.
    mesh.receiveShadow = true
    mesh.customDepthMaterial = this.depthMaterial ?? undefined
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    // Its plants are chosen for what the camera sees.
    mesh.frustumCulled = false
    mesh.visible = false
    drawn.mesh = mesh
    drawn.capacity = capacity
    this.group.add(mesh)
    if (!fresh) mesh.visible = true
  }

  private drop(drawn: Drawn) {
    this.group.remove(drawn.mesh)
    drawn.mesh.geometry.dispose()
    drawn.mesh.dispose()
  }

  /** The models unused for the longest time leave the GPU. */
  private prune() {
    if (this.drawn.size <= KEPT_MESHES) return
    const idle = [...this.drawn].filter(([, drawn]) => drawn.used !== this.turn).sort(([, a], [, b]) => a.used - b.used)
    for (const [key, drawn] of idle.slice(0, this.drawn.size - KEPT_MESHES)) {
      this.drop(drawn)
      this.drawn.delete(key)
    }
  }

  /** Whether every plant in sight has its model (the captures wait for it). */
  get settled(): boolean {
    return !this.plants.length || (!this.dirty && !this.waiting.size && !this.sunWaiting.size)
  }

  dispose() {
    this.disposed = true
    if (this.work != null) clearTimeout(this.work)
    this.detach()
    for (const drawn of this.drawn.values()) this.drop(drawn)
    this.drawn.clear()
    this.casters?.dispose()
    if (this.lender) return
    this.material?.map?.dispose()
    this.material?.dispose()
    this.depthMaterial?.dispose()
  }
}

const UP = new THREE.Vector3(0, 1, 0)
const POSITION = new THREE.Vector3()
const SCALE = new THREE.Vector3()
const TURN = new THREE.Quaternion()

/** The season of each part, shared by the colour and the shadow: a bare winter tree casts no leaves. */
const SEASON_ATTRIBUTES = `#include <common>
        attribute vec3 aAnchor;
        attribute vec4 aInfo;
        attribute vec3 aLeaf;
        attribute vec3 aSeason;
        attribute vec3 aFlower;
        attribute vec3 aFruit;
        attribute vec3 aBark;
        varying vec3 vPaint;
        varying float vThin;`
const SEASON_VERTEX = `
        float part = aInfo.x;
        float share = 1.0;
        vPaint = aBark;
        vThin = 0.3;
        if (part < 0.5) { share = aSeason.x; vPaint = aLeaf; }
        else if (part < 1.5) { share = aSeason.y; vPaint = aFlower; }
        else if (part < 2.5) { share = aSeason.z; vPaint = aFruit; vThin = 0.1; }
        else if (part < 3.5) { share = clamp(1.25 - aSeason.x * 2.4, 0.0, 1.0); vThin = 0.65; }
        else { vThin = 0.0; if (part > 4.5) share = aSeason.x; }
        if (aInfo.w > 0.5) vThin = 0.0;
        vPaint *= aInfo.z / 200.0;
        // Each spray opens and falls at its own moment.
        float order = aInfo.y / 255.0 * 0.72;
        float open = share >= 0.999 ? 1.0 : smoothstep(order, order + 0.28, share);
        vec3 transformed = aAnchor + (position - aAnchor) * open;`

/** The one material of every living plant: its colours and its season come with each plant. */
function livingMaterial(sheet: { data: Uint8Array; width: number; height: number }, anisotropy: number): THREE.MeshLambertMaterial {
  const map = new THREE.DataTexture(sheet.data, sheet.width, sheet.height, THREE.RGBAFormat)
  map.colorSpace = THREE.SRGBColorSpace
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = anisotropy
  map.needsUpdate = true
  const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', SEASON_ATTRIBUTES)
      .replace('#include <begin_vertex>', SEASON_VERTEX)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaint;\nvarying float vThin;')
      // Lit as a volume from both sides: a leaf has no dark back.
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <map_fragment>', `#include <map_fragment>
        // Mipmaps wear thin shapes away: their alpha is given back with distance.
        vec2 texel = vMapUv * vec2(${ATLAS_COLUMNS * ATLAS_CELL}.0, ${ATLAS_ROWS * ATLAS_CELL}.0);
        float away = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
        diffuseColor.a *= 1.0 + min(away, 5.0) * vThin;
        if (vThin > 0.0) {
          // What the neighbouring cells of the sheet let through at the edges.
          vec2 inCell = fract(vMapUv * vec2(${ATLAS_COLUMNS}.0, ${ATLAS_ROWS}.0));
          vec2 edge = min(inCell, 1.0 - inCell) * ${ATLAS_CELL}.0;
          if (min(edge.x, edge.y) < 2.5 + 1.2 * exp2(min(away, 6.0))) diffuseColor.a = 0.0;
        }
        diffuseColor.rgb *= vPaint;`)
  }
  material.customProgramCacheKey = () => 'living-plants'
  return material
}

/** What the sun sees of a living plant: the same leaves, opened or fallen with the season. */
function livingDepthMaterial(map: THREE.Texture | null): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', SEASON_ATTRIBUTES)
      .replace('#include <begin_vertex>', SEASON_VERTEX)
  }
  material.customProgramCacheKey = () => 'living-plants-depth'
  return material
}
