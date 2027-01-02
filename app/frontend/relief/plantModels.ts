// The map's plants as volumes in the 3D view, at their size of a given year
// (growth.ts): a tree is a trunk and a low-poly crown in its silhouette (a
// ball, a cluster of lobes for a spreading tree, a cone, a weeping skirt, a
// crown on many stems), a bush a crown on the ground, a perennial a dome, a
// ground cover a flat mat, a climber a column.
// One instanced mesh per shape, so a few thousand plants cost a handful of
// draw calls and a year is a matrix update.
//
// The month shown (setMonth) dresses them for the season: a deciduous tree
// opens its leaves in April, turns in October and stands bare in winter on
// its branches; perennials die back to a tuft; flowers and fruits are dots
// on the crown in their months (from the plant's sheet).
//
// Each species wears its own look (plantLook.ts): the tone of its foliage,
// its bark, the colour of its flowers, fruits and autumn leaves, a crown a
// little airier or fuller, and facets that say how big its leaves are
// (chunky for a walnut, finer for a birch). The shapes stay shared, so a
// species costs a colour, not a mesh.
//
// Plants live outside the exaggerated group of the terrain: they keep their
// real size and stand on the exaggerated relief, like the Niva. Only
// scene-level modules (scene.ts, window/windowScene.ts) import this module.
//
// Near the eye, livingPlants.ts draws the plants branch by branch instead;
// these shapes stay for the others, for a modest machine, for the X-ray view
// and for the pointer.

import * as THREE from 'three'
import { foliageOf, graftTrunk, plantHeading, plantShape, seasonLook, sizeAt, sizeJitter, todaysSeasonMonth, trunkRadius, type CrownLook, type PlantStrata, type ScenePlant } from './growth.ts'
import { gatherInstances } from './instances.ts'
import { barkColor, densityOf, flowerColor, fruitColor, type LeafTexture } from './plantLook.ts'
import { blend, leafPaint, NATURAL_GREENS, PENCILLED, shadePaint, STRAW, TWIGS } from './plantPaint.ts'
import type { LivingPlants } from './livingPlants.ts'
import type { SunCasters } from './sunCasters.ts'

export { NATURAL_GREENS }

type Shape = 'trunk' | 'stems' | 'branches' | 'crown' | 'crownFine' | 'crownCoarse' | 'lobed' | 'lobedFine' | 'lobedCoarse'
  | 'cone' | 'weep' | 'panel' | 'dome' | 'column' | 'dots'
const SHAPES: Shape[] = ['trunk', 'stems', 'branches', 'crown', 'crownFine', 'crownCoarse', 'lobed', 'lobedFine', 'lobedCoarse', 'cone', 'weep', 'panel', 'dome', 'column', 'dots']

/**
 * The leafy shape of a crown: its silhouette, faceted after its leaves
 * (big chunky facets for big leaves, small ones for fine leaves).
 */
function leafShape(look: CrownLook, texture: LeafTexture | undefined): Shape {
  if (look === 'cone' || look === 'weep' || look === 'panel') return look
  const base = look === 'lobed' ? 'lobed' : 'crown'
  return texture === 'fine' ? `${base}Fine` : texture === 'coarse' ? `${base}Coarse` : base
}

/** Several geometries as one (positions and normals only, non-indexed). */
function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g))
  const count = flat.reduce((n, g) => n + g.attributes.position.count, 0)
  const position = new Float32Array(count * 3)
  const normal = new Float32Array(count * 3)
  let offset = 0
  for (const g of flat) {
    position.set(g.attributes.position.array as Float32Array, offset * 3)
    normal.set(g.attributes.normal.array as Float32Array, offset * 3)
    offset += g.attributes.position.count
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  return geometry
}

/** A cylinder of radius `r` from `a` to `b`. */
function limb(a: THREE.Vector3, b: THREE.Vector3, r: number): THREE.BufferGeometry {
  const length = a.distanceTo(b)
  const geometry = new THREE.CylinderGeometry(r * 0.6, r, length, 4).translate(0, length / 2, 0)
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
  return geometry.applyQuaternion(turn).translate(a.x, a.y, a.z)
}

/** Points spread over the unit sphere, from the top down to `lowest` (y). */
function spherePoints(count: number, lowest: number): THREE.Vector3[] {
  const points: THREE.Vector3[] = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * (1 - lowest)
    const r = Math.sqrt(1 - y * y)
    points.push(new THREE.Vector3(Math.cos(i * golden) * r, y, Math.sin(i * golden) * r))
  }
  return points
}

function lobed(detail: number): THREE.BufferGeometry {
  return merged([
    new THREE.IcosahedronGeometry(0.78, detail).translate(0, 0.05, 0),
    new THREE.IcosahedronGeometry(0.5, detail).translate(-0.48, -0.18, 0.2),
    new THREE.IcosahedronGeometry(0.48, detail).translate(0.5, -0.12, -0.2),
    new THREE.IcosahedronGeometry(0.46, detail).translate(0.08, 0.45, 0.12),
    new THREE.IcosahedronGeometry(0.42, detail).translate(-0.12, -0.35, -0.48),
  ])
}

/** A unit ball pushed out towards its cube (a superellipsoid). */
function squared(ball: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = ball.attributes.position
  const out = (v: number) => Math.sign(v) * Math.abs(v) ** 0.45
  for (let i = 0; i < position.count; i++) position.setXYZ(i, out(position.getX(i)), out(position.getY(i)), out(position.getZ(i)))
  ball.computeVertexNormals()
  return ball
}

function shapeGeometry(shape: Shape): THREE.BufferGeometry {
  switch (shape) {
    case 'trunk': return new THREE.CylinderGeometry(0.7, 1, 1, 6).translate(0, 0.5, 0)
    // Five leaning stems from one stool, in a unit cylinder (radius 1, height 1).
    case 'stems': return merged([0, 1, 2, 3, 4].map((i) => {
      const a = (i / 5) * Math.PI * 2
      return new THREE.CylinderGeometry(0.05, 0.09, 1, 5).translate(0, 0.5, 0)
        .applyMatrix4(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), 0.45))
        .translate(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15)
    }))
    // A leader and six limbs inside the unit sphere: what a deciduous crown shows in winter.
    case 'branches': {
      const base = new THREE.Vector3(0, -1, 0)
      const parts = [limb(base, new THREE.Vector3(0, 0.85, 0), 0.05)]
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.4
        const from = new THREE.Vector3(0, -0.55 + (i % 3) * 0.3, 0)
        parts.push(limb(from, new THREE.Vector3(Math.cos(a) * 0.8, from.y + 0.55, Math.sin(a) * 0.8), 0.035))
      }
      return merged(parts)
    }
    // Flowers or fruits: small balls on the surface of the unit sphere.
    case 'dots': return merged(spherePoints(18, -0.5).map((p) => new THREE.IcosahedronGeometry(0.1, 0).translate(p.x, p.y, p.z)))
    case 'crown': return new THREE.IcosahedronGeometry(1, 1)
    case 'crownFine': return new THREE.IcosahedronGeometry(1, 2)
    case 'crownCoarse': return new THREE.IcosahedronGeometry(1, 0)
    // A spreading crown: a broad lobe and smaller ones around, inside the unit sphere.
    case 'lobed': return lobed(1)
    case 'lobedFine': return lobed(2)
    case 'lobedCoarse': return lobed(0)
    case 'cone': return new THREE.ConeGeometry(1, 2, 8, 2).translate(0, 0, 0)
    // Hanging twigs: a dome open underneath, its skirt falling to the bottom of the crown.
    case 'weep': return new THREE.LatheGeometry([
      [0.97, -1], [1, -0.55], [1, 0.1], [0.93, 0.5], [0.72, 0.82], [0.4, 0.97], [0, 1],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 10)
    // An espalier's screen of leaves: a ball pushed out towards a box, squared off where the shears pass.
    case 'panel': return squared(new THREE.IcosahedronGeometry(1, 2))
    case 'dome': return new THREE.SphereGeometry(1, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2)
    case 'column': return new THREE.CylinderGeometry(0.55, 1, 1, 7).translate(0, 0.5, 0)
  }
}

/**
 * The shapes a plant is made of, from its form, how it is kept and its
 * silhouette (none of which change with the years): only those get an
 * instance, so a garden of round trees costs no more than before.
 */
function shapesOf(plant: ScenePlant): Shape[] {
  const showy = !!(plant.flowering?.length || plant.fruiting?.length)
  if (plant.form === 'climber') return ['column']
  if (plant.form !== 'tree' && plant.form !== 'bush') return showy ? ['dome', 'dots'] : ['dome']
  const shape = plantShape(plant.form, plant.strata, 10, 6, plant.training, graftTrunk(plant), plant.crownForm ?? null)
  if (shape.kind !== 'crown') return [shape.kind === 'column' ? 'column' : 'dome']
  const shapes: Shape[] = []
  if (shape.trunk > 0) shapes.push('trunk')
  if (shape.stems) shapes.push('stems')
  if (foliageOf(plant) !== 'evergreen') shapes.push('branches')
  shapes.push(leafShape(shape.look, plant.look?.leafTexture))
  if (showy && shape.look !== 'cone') shapes.push('dots')
  return shapes
}

const WHOLE = [1, 1, 1]
const WOODY = new Set<Shape>(['trunk', 'stems', 'branches'])

/**
 * The sun casts a plant leaf by leaf (sunCasters.ts) even where the eye sees
 * a simple crown: the shade it receives is read half a crown towards the sun,
 * clear of its own leaves, which would speckle the side in full light.
 */
function clearOfItsLeaves(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <shadowmap_vertex>', `#include <shadowmap_vertex>
      #if defined( USE_SHADOWMAP ) && defined( USE_INSTANCING ) && NUM_DIR_LIGHT_SHADOWS > 0
        vec3 alongLight = vec3(directionalShadowMatrix[0][0][2], directionalShadowMatrix[0][1][2], directionalShadowMatrix[0][2][2]);
        vDirectionalShadowCoord[0].z -= 0.5 * max(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)) * length(alongLight);
      #endif`)
  }
  material.customProgramCacheKey = () => 'simple-crown'
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0)
/** How much of a ghost plant shows: enough to read its size, not enough to take it for planted. */
const GHOST_OPACITY = 0.55
/** Drawn in pencil, it is told from the plants by its colour: it can be seen from farther. */
const PENCIL_OPACITY = 0.82
/** A drawing in pencil keeps its leaves in winter (mid-June). */
const PENCIL_MONTH = 6.5

/** A plant that moves: its rank, where it goes (grid metres) and the ground there (real altitude). */
export type PlantMove = { index: number; x: number; y: number; altitude: number }

export class PlantLayer {
  group = new THREE.Group()
  plants: ScenePlant[]
  private meshes = new Map<Shape, THREE.InstancedMesh>()
  /** Per mesh: the plant (index in `plants`) behind each instance. */
  private owners = new Map<Shape, Int32Array>()
  /** Per plant: its instance in each of its shapes. */
  private slots: Partial<Record<Shape, number>>[] = []
  private altitudes: Float32Array
  private year = 0
  /** The month shown, 1 (1 January) to 13 (31 December): today's by default. */
  private month = todaysSeasonMonth()
  private colors: Record<PlantStrata, string> = NATURAL_GREENS
  /** Per plant, how much of its crown another's shadow covers at the sun's instant (0–1), or null. */
  private shade: Float32Array | null = null
  private frame = { x0: 0, z0: 0, zBase: 0, exaggeration: 1 }
  private readonly pencil: boolean
  private living: LivingPlants | null
  /** Per plant: 1 when the living plants draw it; per mesh, every instance (place and colour) as if none were hidden. */
  private hidden: Uint8Array
  private matrices = new Map<Shape, Float32Array>()
  private paints = new Map<Shape, Float32Array>()

  /**
   * `ghost`: drawn see-through, for a plant that is not on the map yet (an
   * AI's draft, or the one being placed or moved in 3D). `pencil`: in the grey
   * of a pencil, in leaf all year (relief/proposals). `living`: draws the
   * plants near the eye branch by branch, in place of their simple shape.
   */
  constructor(plants: ScenePlant[], altitudes: Float32Array, { ghost = false, pencil = false, living = null }: { ghost?: boolean; pencil?: boolean; living?: LivingPlants | null } = {}) {
    this.plants = plants
    this.pencil = pencil
    if (pencil) this.month = PENCIL_MONTH
    this.altitudes = altitudes
    this.living = living
    this.hidden = new Uint8Array(plants.length)
    const counts = Object.fromEntries(SHAPES.map((shape) => [shape, 0])) as Record<Shape, number>
    for (const plant of plants) {
      const slots: Partial<Record<Shape, number>> = {}
      for (const shape of shapesOf(plant)) slots[shape] = counts[shape]++
      this.slots.push(slots)
    }
    for (const shape of Object.keys(counts) as Shape[]) {
      if (!counts[shape]) continue
      const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0, flatShading: shape !== 'trunk' && shape !== 'stems' && shape !== 'branches', side: shape === 'weep' ? THREE.DoubleSide : THREE.FrontSide })
      if (ghost) {
        material.transparent = true
        material.opacity = pencil ? PENCIL_OPACITY : GHOST_OPACITY
        material.depthWrite = false
      }
      if (living && !WOODY.has(shape)) clearOfItsLeaves(material)
      const mesh = new THREE.InstancedMesh(shapeGeometry(shape), material, counts[shape])
      if (living) mesh.userData.plant = true
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(counts[shape] * 3), 3)
      // The bounding sphere changes with every year: never culled.
      mesh.frustumCulled = false
      this.meshes.set(shape, mesh)
      this.owners.set(shape, new Int32Array(counts[shape]))
      this.matrices.set(shape, new Float32Array(counts[shape] * 16))
      this.paints.set(shape, new Float32Array(counts[shape] * 3))
      this.group.add(mesh)
    }
    plants.forEach((_, index) => {
      for (const [shape, slot] of Object.entries(this.slots[index]) as [Shape, number][]) this.owners.get(shape)![slot] = index
    })
    if (living) {
      living.attach(plants, altitudes, (hidden) => this.setHidden(hidden), (casters, skipped) => this.castSimple(casters, skipped))
      this.group.add(living.group)
    }
    this.setColors(NATURAL_GREENS)
  }

  /** What the living plants need to know of the year, the month and the colours shown. */
  private tellLiving() {
    this.living?.setState({ year: this.year, month: this.month, colors: this.colors, natural: this.colors === NATURAL_GREENS, shade: this.shade, frame: this.frame })
  }

  /** The plants the living layer draws: their simple shapes step aside. */
  private setHidden(hidden: Uint8Array) {
    if (hidden.every((value, i) => value === this.hidden[i])) return
    this.hidden.set(hidden)
    this.showShapes()
  }

  /** The simple shapes of the plants the sun has no model for (all but those `skipped`), whole or hidden to the eye. */
  private castSimple(casters: SunCasters, skipped: Uint8Array) {
    const matrix = new THREE.Matrix4()
    for (const [shape, mesh] of this.meshes) {
      // Flowers and fruits lie on the crown that already casts.
      if (shape === 'dots') continue
      const matrices = this.matrices.get(shape)!
      const key = `shape ${shape}`
      this.owners.get(shape)!.forEach((owner, slot) => {
        if (skipped[owner] || !(matrices[slot * 16] || matrices[slot * 16 + 2])) return
        const { index, attributes } = mesh.geometry
        casters.shelf.put(key, { position: attributes.position.array, index: index?.array ?? null, open: shape === 'weep' })
        casters.add(key, matrix.fromArray(matrices, slot * 16), WHOLE)
      })
    }
  }

  /**
   * The instances on the GPU: the plants at their size, side by side. Those
   * drawn elsewhere, not planted yet or without this shape in the month shown
   * are left out for good: an instance scaled to nothing still costs every
   * one of its vertices, and most flowers and crowns are absent at once.
   */
  private showShapes() {
    for (const [shape, mesh] of this.meshes) {
      const count = gatherInstances(
        this.matrices.get(shape)!, this.paints.get(shape)!, this.owners.get(shape)!, this.hidden,
        mesh.instanceMatrix.array as Float32Array, mesh.instanceColor!.array as Float32Array,
      )
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
  }

  /**
   * Foliage colour: in the natural view the species' own tone (else its
   * strata's green), in the strata view the strata's colour; each plant a
   * little lighter or darker and a touch warmer or cooler, then dressed for
   * the month shown with its bark, flowers, fruits and autumn colour.
   */
  setColors(colors: Record<PlantStrata, string>) {
    this.colors = colors
    const natural = colors === NATURAL_GREENS
    const color = new THREE.Color()
    this.plants.forEach((plant, index) => {
      const season = seasonLook(plant, this.month)
      const look = plant.look
      for (const [shape, slot] of Object.entries(this.slots[index]) as [Shape, number][]) {
        if (this.pencil) color.set(WOODY.has(shape) ? PENCILLED.wood : PENCILLED.leaf)
        else if (shape === 'trunk' || shape === 'stems') color.set(barkColor(look))
        // Twigs take a little of their bark (a birch stands pale in winter).
        else if (shape === 'branches') blend(color.set(TWIGS), barkColor(look), 0.45)
        else if (shape === 'dots') color.set(season.blossom ? flowerColor(look, plant.seed) : fruitColor(look, plant.form === 'tree'))
        else {
          leafPaint(color, plant, season, colors, natural)
          if (shape === 'dome' || shape === 'column') blend(color, shape === 'dome' ? STRAW : TWIGS, 1 - season.leaf)
        }
        shadePaint(color, this.shade?.[index] ?? 0)
        color.toArray(this.paints.get(shape)!, slot * 3)
      }
    })
    this.showShapes()
    this.tellLiving()
  }

  /**
   * The share of each plant's crown in another's shadow (aligned with
   * `plants`), darkened like the shaded ground; null in full light again.
   */
  setShade(shade: Float32Array | null) {
    if (!shade && !this.shade) return
    this.shade = shade
    this.setColors(this.colors)
  }

  /** Every plant as it looks in `month` (1 = 1 January … 13 = 31 December). */
  setMonth(month: number) {
    if (this.pencil) return
    this.month = month
    this.setColors(this.colors)
    this.setYear(this.year)
  }

  /** Where the scene's frame is: centre of the grid, base altitude and exaggeration. */
  place(frame: { x0: number; z0: number; zBase: number; exaggeration: number }) {
    this.frame = frame
    this.setYear(this.year)
  }

  /** Every plant at its size `year` years after year 0 (fractions grow smoothly). */
  setYear(year: number) {
    this.year = year
    this.lay(this.plants.keys())
    this.showShapes()
    this.tellLiving()
  }

  /** Some plants, at their size and in their place. */
  private lay(indices: Iterable<number>) {
    const { year } = this
    const { x0, z0, zBase, exaggeration } = this.frame
    const matrix = new THREE.Matrix4()
    const position = new THREE.Vector3()
    const scale = new THREE.Vector3()
    const turn = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    for (const index of indices) {
      const plant = this.plants[index]
      const slots = this.slots[index]
      const grown = sizeAt(plant, year - plant.start)
      if (!grown) {
        for (const [shape, slot] of Object.entries(slots) as [Shape, number][]) ZERO.toArray(this.matrices.get(shape)!, slot * 16)
        continue
      }
      const jitter = sizeJitter(plant)
      const size = { height: grown.height * jitter, spread: grown.spread * jitter }
      const { height, spread } = size
      const season = seasonLook(plant, this.month)
      // Leaves: the crown shrinks as they fall, and goes when the tree is bare.
      const leaves = season.leaf < 0.04 ? 0 : 0.45 + 0.55 * season.leaf
      const ground = (this.altitudes[index] - zBase) * exaggeration
      const x = plant.x - x0
      const z = plant.y - z0
      turn.setFromAxisAngle(up, plantHeading(plant))
      const set = (shape: Shape, y: number, sx: number, sy: number, sz = sx) => {
        const slot = slots[shape]
        if (slot == null) return
        matrix.compose(position.set(x, ground + y, z), turn, scale.set(sx, sy, sz))
        matrix.toArray(this.matrices.get(shape)!, slot * 16)
      }
      const shape = plantShape(plant.form, plant.strata, height, spread, plant.training, graftTrunk(plant), plant.crownForm ?? null, plant.climbsOnM ?? null)
      // Every shape of the plant hidden, then the ones of its silhouette set.
      for (const [name, slot] of Object.entries(slots) as [Shape, number][]) ZERO.toArray(this.matrices.get(name)!, slot * 16)
      switch (shape.kind) {
        case 'crown': {
          const depth = shape.depth ?? shape.radius
          if (shape.trunk > 0) set('trunk', -0.1, trunkRadius(plant, size, year - plant.start), shape.trunk + shape.half * 0.4 + 0.1)
          if (shape.stems) set('stems', -0.05, Math.max(0.3, shape.radius * 0.6), shape.centre)
          set('branches', shape.centre, shape.radius, shape.half, depth)
          const look = leafShape(shape.look, plant.look?.leafTexture)
          // An airy crown is a little narrower, a dense one a little fuller.
          const density = densityOf(plant.look).scale
          // The cone's unit geometry is 2 tall, centred: scaled to the crown's height.
          if (leaves > 0) set(look, shape.centre, shape.radius * leaves * density, shape.half * leaves, depth * leaves * density)
          if (season.blossom || season.fruit) set('dots', shape.centre, shape.radius * 1.02, shape.half * 1.02, depth * 1.02)
          break
        }
        case 'column':
          set('column', 0, shape.radius, shape.height)
          break
        default: {
          // A perennial dies back to a low tuft in winter.
          const tuft = 0.25 + 0.75 * season.leaf
          set('dome', 0, shape.radius * (0.6 + 0.4 * season.leaf), shape.height * tuft)
          if ((season.blossom || season.fruit) && season.leaf > 0.3) set('dots', 0, shape.radius * 1.02, shape.height * tuft * 1.05)
        }
      }
    }
  }

  /** Moves plant `index` (grid metres, ground altitude in metres), as the pointer carries it. */
  moveTo(index: number, x: number, y: number, altitude: number) { this.moveMany([{ index, x, y, altitude }]) }

  /** Several at once: only those are laid again. */
  moveMany(moves: readonly PlantMove[]) {
    const there = moves.filter(({ index }) => this.plants[index])
    for (const { index, x, y, altitude } of there) {
      this.plants[index].x = x
      this.plants[index].y = y
      this.altitudes[index] = altitude
    }
    this.lay(there.map((move) => move.index))
    this.showShapes()
    this.living?.moved(there.map((move) => move.index))
  }

  /**
   * Flowers and fruits (the coloured dots on crowns): off for a sober view
   * where only the trees' shapes and greens read, as for a client meeting.
   */
  setDots(on: boolean) {
    const dots = this.meshes.get('dots')
    if (dots) dots.visible = on
    this.living?.setDots(on)
  }

  /** Every material of the layer, for the X-ray view. */
  materials(): THREE.Material[] {
    return [...this.meshes.values()].map((mesh) => mesh.material as THREE.Material)
  }

  /** The plant (index in `plants`) a ray hits first, or null. */
  pick(raycaster: THREE.Raycaster): number | null {
    // Every plant answers by its simple shape, whichever way it is drawn.
    const shown = new Map<THREE.InstancedMesh, { array: THREE.InstancedBufferAttribute['array']; count: number }>()
    for (const [shape, mesh] of this.meshes) {
      shown.set(mesh, { array: mesh.instanceMatrix.array, count: mesh.count })
      mesh.instanceMatrix.array = this.matrices.get(shape)!
      mesh.count = this.owners.get(shape)!.length
      // Three.js keeps the sphere of the first ray: the plants have grown since.
      mesh.boundingSphere = null
    }
    const hit = raycaster.intersectObjects([...this.meshes.values()], false)[0]
    for (const [mesh, { array, count }] of shown) {
      mesh.instanceMatrix.array = array
      mesh.count = count
    }
    if (!hit || hit.instanceId == null) return null
    for (const [shape, mesh] of this.meshes) if (mesh === hit.object) return this.owners.get(shape)![hit.instanceId] ?? null
    return null
  }

  /** Its place near the eye is for the layer that comes after it. */
  leave() {
    this.living?.detach()
    this.living = null
  }

  dispose() {
    this.leave()
    for (const mesh of this.meshes.values()) {
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
      mesh.dispose()
    }
    this.group.clear()
  }
}
