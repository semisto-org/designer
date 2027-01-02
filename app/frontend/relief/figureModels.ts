// The silhouettes as sprites (figures.ts says who stands where): a flat ink
// shape drawn once per figure on a canvas, always facing the camera, at its
// real height beside the trees. Like the plants and fences, they live
// outside the exaggerated group of the terrain, standing on the exaggerated
// relief. Only scene.ts imports this module.

import * as THREE from 'three'
import { FIGURE_SIZES, type FigureShape, type FigureSpot } from './figures.ts'

type Frame = { x0: number; z0: number; zBase: number; exaggeration: number }

const INK = '#3b3229'
/** A sheep's fleece: pale, or a flock reads as cattle from afar. Its underside is a tone darker. */
const FLEECE = '#efe7d6'
const FLEECE_SHADE = '#cfc4ae'
/** Drawn side on: one in two looks the other way, as a flock does. */
const MIRRORED: ReadonlySet<FigureShape> = new Set(['donkey', 'horse', 'sheep', 'chicken'])
/** Canvas pixels per metre: sharp enough up close, light on memory. */
const PX = 160

type Pen = CanvasRenderingContext2D

function ellipse(g: Pen, x: number, y: number, rx: number, ry: number, rotation = 0) {
  g.beginPath()
  g.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2)
  g.fill()
}

function poly(g: Pen, points: Array<[number, number]>) {
  g.beginPath()
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.closePath()
  g.fill()
}

/** A person facing us, `head` its head's radius; sizes in metres from the top left. */
function person(g: Pen, w: number, h: number, head: number) {
  const c = w / 2
  ellipse(g, c, head + 0.01, head * 0.85, head)
  const shoulders = head * 2.15 + 0.02
  const hips = h * 0.53
  const half = w * 0.32
  poly(g, [[c - half, shoulders], [c + half, shoulders], [c + half * 0.85, hips], [c - half * 0.85, hips]])
  // Arms hanging, a little apart from the body.
  const arm = w * 0.12
  poly(g, [[c - half - arm * 0.2, shoulders + 0.02], [c - half + arm * 0.6, shoulders + 0.02], [c - half + arm * 0.3, hips + 0.04], [c - half - arm * 0.6, hips + 0.02]])
  poly(g, [[c + half + arm * 0.2, shoulders + 0.02], [c + half - arm * 0.6, shoulders + 0.02], [c + half - arm * 0.3, hips + 0.04], [c + half + arm * 0.6, hips + 0.02]])
  // Legs, a hand apart.
  poly(g, [[c - half * 0.85, hips - 0.02], [c - 0.015, hips - 0.02], [c - 0.03, h], [c - half * 0.75, h]])
  poly(g, [[c + 0.015, hips - 0.02], [c + half * 0.85, hips - 0.02], [c + half * 0.75, h], [c + 0.03, h]])
}

/** A four-legged animal side on, facing right. */
function beast(g: Pen, w: number, h: number, kind: 'donkey' | 'horse' | 'sheep') {
  const back = kind === 'sheep' ? h * 0.22 : h * 0.4
  const belly = kind === 'sheep' ? h * 0.68 : h * 0.66
  const left = w * 0.08
  const right = kind === 'sheep' ? w * 0.8 : w * 0.72
  const leg = kind === 'sheep' ? w * 0.09 : w * 0.045
  // Legs: two in front, two behind.
  for (const x of [left + w * 0.06, left + w * 0.14, right - w * 0.12, right - w * 0.04]) {
    poly(g, [[x - leg / 2, (back + belly) / 2], [x + leg / 2, (back + belly) / 2], [x + leg / 2.6, h], [x - leg / 2.6, h]])
  }
  if (kind === 'sheep') {
    // A pale fleece of round tufts, darker under the belly, and a small dark head low in front.
    const body = () => ellipse(g, (left + right) / 2, (back + belly) / 2, (right - left) / 2, (belly - back) / 2)
    g.fillStyle = FLEECE_SHADE
    body()
    for (let k = 0; k <= 6; k++) {
      const x = left + ((right - left) * k) / 6
      ellipse(g, x, back + (belly - back) * 0.72, w * 0.09, h * 0.15)
    }
    g.fillStyle = FLEECE
    for (let k = 0; k <= 6; k++) ellipse(g, left + ((right - left) * k) / 6, back + (belly - back) * 0.3, w * 0.09, h * 0.16)
    ellipse(g, (left + right) / 2, back + (belly - back) * 0.4, (right - left) * 0.46, (belly - back) * 0.38)
    g.fillStyle = INK
    ellipse(g, w * 0.88, h * 0.34, w * 0.1, h * 0.14, 0.5)
    ellipse(g, w * 0.82, h * 0.2, w * 0.06, h * 0.045, -0.4)
    return
  }
  ellipse(g, (left + right) / 2, (back + belly) / 2, (right - left) / 2, (belly - back) / 2)
  // Neck up to the head, the head pointing down and forward.
  const headX = kind === 'horse' ? w * 0.9 : w * 0.88
  const headY = kind === 'horse' ? h * 0.16 : h * 0.2
  poly(g, [[right - w * 0.1, back + 0.02], [headX - w * 0.05, headY - h * 0.05], [headX + w * 0.02, headY + h * 0.08], [right + w * 0.02, (back + belly) / 2]])
  ellipse(g, headX + w * 0.02, headY + h * 0.06, w * 0.08, h * 0.07, 0.6)
  if (kind === 'donkey') {
    // The long ears say donkey before anything else.
    ellipse(g, headX - w * 0.04, headY - h * 0.12, w * 0.018, h * 0.12, -0.25)
    ellipse(g, headX - w * 0.01, headY - h * 0.11, w * 0.018, h * 0.12, 0.05)
    // A thin tail with a tuft.
    poly(g, [[left + 0.02, back + h * 0.04], [left + 0.04, back + h * 0.06], [left - w * 0.02, belly + h * 0.08], [left - w * 0.035, belly + h * 0.07]])
    ellipse(g, left - w * 0.03, belly + h * 0.11, w * 0.02, h * 0.05)
  } else {
    ellipse(g, headX - w * 0.03, headY - h * 0.06, w * 0.012, h * 0.045, -0.2)
    // A mane and a full tail.
    poly(g, [[right - w * 0.12, back - 0.01], [headX - w * 0.07, headY - h * 0.07], [headX - w * 0.04, headY - h * 0.02], [right - w * 0.06, back + 0.03]])
    poly(g, [[left + 0.04, back + 0.01], [left - w * 0.05, back + h * 0.1], [left - w * 0.06, belly + h * 0.12], [left - w * 0.01, belly], [left + 0.03, back + h * 0.08]])
  }
}

function chicken(g: Pen, w: number, h: number) {
  // Legs, the body, a tail up behind, the head up in front with its comb.
  poly(g, [[w * 0.42, h * 0.72], [w * 0.46, h * 0.72], [w * 0.45, h], [w * 0.42, h]])
  poly(g, [[w * 0.56, h * 0.72], [w * 0.6, h * 0.72], [w * 0.6, h], [w * 0.57, h]])
  ellipse(g, w * 0.5, h * 0.55, w * 0.3, h * 0.2)
  poly(g, [[w * 0.28, h * 0.5], [w * 0.08, h * 0.18], [w * 0.16, h * 0.16], [w * 0.38, h * 0.42]])
  poly(g, [[w * 0.66, h * 0.48], [w * 0.7, h * 0.22], [w * 0.8, h * 0.22], [w * 0.8, h * 0.5]])
  ellipse(g, w * 0.76, h * 0.2, w * 0.09, h * 0.09)
  poly(g, [[w * 0.84, h * 0.18], [w * 0.97, h * 0.22], [w * 0.84, h * 0.25]])
  ellipse(g, w * 0.74, h * 0.09, w * 0.06, h * 0.05)
}

function drawShape(shape: FigureShape, mirrored: boolean): HTMLCanvasElement {
  const { width, height } = FIGURE_SIZES[shape]
  // Room around the drawing for the edges of the strokes.
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width * PX)
  canvas.height = Math.ceil(height * PX)
  const g = canvas.getContext('2d')
  if (!g) return canvas
  if (mirrored) g.translate(canvas.width, 0)
  g.scale(mirrored ? -PX : PX, PX)
  g.fillStyle = INK
  if (shape === 'adult') person(g, width, height, 0.115)
  else if (shape === 'child') person(g, width, height, 0.105)
  else if (shape === 'chicken') chicken(g, width, height)
  else beast(g, width, height, shape)
  return canvas
}

export class FigureLayer {
  group = new THREE.Group()
  private spots: FigureSpot[]
  private ground: number[]
  private sprites: THREE.Sprite[] = []
  private materials = new Map<string, THREE.SpriteMaterial>()

  /** `groundAt`: the real altitude of the ground at a grid point (metres). */
  constructor(spots: readonly FigureSpot[], groundAt: (x: number, y: number) => number) {
    this.spots = spots.slice(0, 2000)
    this.ground = this.spots.map((s) => groundAt(s.x, s.y))
    for (const spot of this.spots) {
      const sprite = new THREE.Sprite(this.material(spot.shape, MIRRORED.has(spot.shape) && (spot.featureId ?? 0) % 2 === 1))
      sprite.center.set(0.5, 0)
      const { width, height } = FIGURE_SIZES[spot.shape]
      sprite.scale.set(width, height, 1)
      sprite.userData.featureId = spot.featureId
      this.sprites.push(sprite)
      this.group.add(sprite)
    }
  }

  get empty(): boolean {
    return !this.spots.length
  }

  /** Every material of the layer, for the X-ray view. */
  allMaterials(): THREE.Material[] {
    return [...this.materials.values()]
  }

  private material(shape: FigureShape, mirrored: boolean): THREE.SpriteMaterial {
    const key = mirrored ? `${shape}-mirrored` : shape
    let material = this.materials.get(key)
    if (!material) {
      const texture = new THREE.CanvasTexture(drawShape(shape, mirrored))
      texture.colorSpace = THREE.SRGBColorSpace
      // A cut-out: sharp edges that hide what stands behind them.
      material = new THREE.SpriteMaterial({ map: texture, alphaTest: 0.5, depthWrite: true })
      this.materials.set(key, material)
    }
    return material
  }

  /** The map element (its id) of the silhouette under a ray, or null. */
  pick(raycaster: THREE.Raycaster): number | null {
    const [hit] = raycaster.intersectObjects(this.sprites, false)
    const id = hit?.object.userData.featureId
    return typeof id === 'number' ? id : null
  }

  /** Some of them follow the hand (relief/repair): `place` says where each goes. */
  carry(ids: ReadonlySet<number>, place: (id: number, p: { x: number; y: number }) => { x: number; y: number }, groundAt: (x: number, y: number) => number) {
    this.rest ??= this.spots.map(({ x, y }) => ({ x, y }))
    let any = false
    this.spots.forEach((spot, i) => {
      if (spot.featureId == null || !ids.has(spot.featureId)) return
      const to = place(spot.featureId, this.rest![i])
      this.spots[i] = { ...spot, x: to.x, y: to.y }
      this.ground[i] = groundAt(to.x, to.y)
      any = true
    })
    if (any && this.frame) this.place(this.frame)
  }
  private rest: { x: number; y: number }[] | null = null
  private frame: Frame | null = null

  place(frame: Frame) {
    this.frame = frame
    const { x0, z0, zBase, exaggeration } = frame
    this.sprites.forEach((sprite, i) => {
      const spot = this.spots[i]
      sprite.position.set(spot.x - x0, (this.ground[i] - zBase) * exaggeration, spot.y - z0)
    })
  }

  dispose() {
    for (const material of this.materials.values()) {
      material.map?.dispose()
      material.dispose()
    }
    this.group.clear()
  }
}
