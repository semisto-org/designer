// The cars that pass on the roads (traffic.ts), modelled in code: a painted
// body, a dark glasshouse, wheels that roll, lights. At their real size, on
// the exaggerated relief, like the plants. Their shadow is a flat shape laid
// on the road along the sun, so a car passing never asks for the shadow map
// (every plant drawn a second time) at each image. Only scene.ts imports
// this module.

import * as THREE from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { poseAt, type CarModel, type Traffic } from './traffic.ts'

// Belgian roads: greys, black, white, a blue, a red now and then.
const PAINTS = ['#d9dcdd', '#8f979c', '#2b2f33', '#f1f0ea', '#33506e', '#7f2f2c', '#5b6a5c', '#b9b3a4', '#1f3a4a', '#a8453a']

type Shape = {
  length: number; width: number; height: number; hood: number
  /** The glasshouse, from the foot of the windscreen to the foot of the rear window (metres from the middle, forwards). */
  glass: [number, number, number, number]
  wheels: number
}
const SHAPES: Record<CarModel, Shape> = {
  hatch: { length: 4.05, width: 1.76, height: 1.46, hood: 0.94, glass: [1.02, 0.28, -1.45, -1.88], wheels: 1.27 },
  estate: { length: 4.6, width: 1.82, height: 1.48, hood: 0.94, glass: [1.08, 0.3, -1.85, -2.16], wheels: 1.38 },
  van: { length: 5, width: 1.96, height: 2.0, hood: 1.18, glass: [1.62, 0.95, 0.12, 0.12], wheels: 1.62 },
}
const WHEEL_R = 0.32

type Parts = { body: THREE.BufferGeometry; glass: THREE.BufferGeometry; dark: THREE.BufferGeometry; front: THREE.BufferGeometry; rear: THREE.BufferGeometry }

/** A side profile ([forwards, up] points) given a width, its edges softened. */
function extruded(profile: Array<[number, number]>, width: number, bevel: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y)))
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 4,
  })
  return geometry.rotateY(-Math.PI / 2).translate(width / 2 - bevel, 0, 0)
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z)
}

/** The sides lean in above the hood. */
function leaning(geometry: THREE.BufferGeometry, from: number, lean: number): THREE.BufferGeometry {
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) position.setX(i, position.getX(i) * (1 - Math.max(0, position.getY(i) - from) * lean))
  geometry.computeVertexNormals()
  return geometry
}

function merged(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // Soft where two faces nearly meet, crisp at the real edges.
  const out = toCreasedNormals(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))), 0.7)
  for (const g of list) g.dispose()
  return out
}

function buildParts({ length, width, height, hood, glass: [w0, w1, w2, w3], wheels }: Shape): Parts {
  const half = length / 2
  const roof = height - 0.06
  const lean = 0.2
  const lower = extruded([
    [-half + 0.06, 0.34], [half - 0.1, 0.3], [half - 0.05, 0.56], [half - 0.14, hood - 0.2], [half - 0.45, hood - 0.1],
    [w0, hood], [-half + 0.1, hood + 0.02], [-half + 0.05, 0.62],
  ], width, 0.06)
  const body = [
    lower,
    leaning(extruded([[w1 + 0.06, roof - 0.03], [w1 - 0.1, roof + 0.02], [w2 + 0.05, roof + 0.03], [w2 - 0.06, roof - 0.03]], width - 0.14, 0.03), hood, lean),
  ]
  const glass = [leaning(extruded([[w0, hood - 0.03], [w1, roof], [w2, roof], [w3, hood - 0.03]], width - 0.2, 0.02), hood, lean)]
  if (w2 > 0) {
    // A van: the load space, painted, behind the cab.
    body.push(leaning(extruded([[w2 + 0.1, hood - 0.03], [w2 + 0.1, roof + 0.03], [-half + 0.16, roof + 0.03], [-half + 0.06, hood - 0.03]], width - 0.04, 0.05), hood, lean * 0.6))
  } else {
    // The pillars: behind the front doors, and at the tail.
    for (const [bottom, top, thick] of [[-0.35, -0.3, 0.09], [(w2 + w3) / 2 + 0.12, w2 + 0.12, 0.16]]) {
      body.push(leaning(extruded([[bottom, hood - 0.03], [top, roof], [top - thick, roof], [bottom - thick, hood - 0.03]], width - 0.16, 0), hood, lean))
    }
  }
  const dark = [
    box(width - 0.1, 0.2, length - 0.3, 0, 0.3, 0),
    box(width * 0.62, 0.13, 0.05, 0, 0.55, half - 0.02),
    box(width * 0.86, 0.09, 0.05, 0, 0.42, -half + 0.03),
  ]
  for (const side of [1, -1]) {
    dark.push(box(0.16, 0.12, 0.1, side * (width / 2 + 0.06), hood + 0.07, w0 - 0.3))
    for (const z of [wheels, -wheels]) dark.push(new THREE.CircleGeometry(WHEEL_R + 0.06, 20).rotateY((side * Math.PI) / 2).translate(side * (width / 2 + 0.004), WHEEL_R + 0.02, z))
  }
  const front: THREE.BufferGeometry[] = []
  const rear: THREE.BufferGeometry[] = []
  for (const side of [1, -1]) {
    front.push(box(0.34, 0.13, 0.1, side * (width / 2 - 0.27), 0.66, half - 0.03))
    rear.push(box(0.24, 0.16, 0.1, side * (width / 2 - 0.2), 0.76, -half + 0.01))
  }
  return { body: merged(body), glass: merged(glass), dark: merged(dark), front: merged(front), rear: merged(rear) }
}

/** The outline of a car's shadow on flat ground: its box seen along the sun. */
function shadowOutline(shape: Shape, sun: THREE.Vector3, quaternion: THREE.Quaternion): THREE.Vector2[] {
  const local = sun.clone().applyQuaternion(quaternion.clone().invert())
  const up = Math.max(0.12, local.y)
  const points: THREE.Vector2[] = []
  for (const [y, w, front, back] of [[0.25, 1, 1, 1], [shape.hood, 1, 1, 1], [shape.height, 0.78, 0.2, 0.75]]) {
    for (const x of [-1, 1]) for (const z of [front, -back]) {
      points.push(new THREE.Vector2(x * w * (shape.width / 2) - (local.x / up) * y, z * (shape.length / 2) - (local.z / up) * y))
    }
  }
  // Convex hull (monotone chain).
  points.sort((a, b) => a.x - b.x || a.y - b.y)
  const chain = (list: THREE.Vector2[]) => {
    const out: THREE.Vector2[] = []
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]]
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break
        out.pop()
      }
      out.push(p)
    }
    return out.slice(0, -1)
  }
  return [...chain(points), ...chain([...points].reverse())]
}

/** Light on the road in front of a car: bright near it, spreading and fading. */
function beamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (context) {
    const image = context.createImageData(64, 128)
    for (let row = 0; row < 128; row++) {
      // 0 at the bumper, 1 where the light is lost.
      const far = 1 - row / 127
      const spread = 0.28 + 0.6 * far
      for (let column = 0; column < 64; column++) {
        const across = (column / 63) * 2 - 1
        const strength = Math.exp(-((across / spread) ** 2) * 2.5) * (1 - across ** 4) * (1 - far) ** 1.6 * Math.min(1, far * 10)
        image.data.set([255, 238, 205, strength * 255], (row * 64 + column) * 4)
      }
    }
    context.putImageData(image, 0, 0)
  }
  return new THREE.CanvasTexture(canvas)
}

type Car = {
  group: THREE.Group
  shape: Shape
  wheels: THREE.Mesh[]
  rear: THREE.MeshStandardMaterial
  front: THREE.MeshStandardMaterial
  shadow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  beam: THREE.Mesh
}

export type CarFrame = {
  /** The scene's point on the road, from grid metres. */
  place: (x: number, y: number) => THREE.Vector3
  /** Towards the sun; null when it casts no shadow. */
  sun: THREE.Vector3 | null
  /** Headlights on. */
  lit: boolean
}

const SHADOW_POINTS = 16
/** The contact shade reads this far around (m), and a little more. */
const SHADE_REACH = 3.5

export class CarLayer {
  group = new THREE.Group()
  private cars = new Map<number, Car>()
  private parts = new Map<CarModel, Parts>()
  private paints = new Map<string, THREE.Material>()
  private glass = new THREE.MeshStandardMaterial({ color: '#1d262c', roughness: 0.18, metalness: 0.1 })
  private dark = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.85 })
  private hub = new THREE.MeshStandardMaterial({ color: '#8d9194', roughness: 0.45, metalness: 0.3 })
  private tyre = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.21, 20).rotateZ(Math.PI / 2)
  /** Five spokes, to see it roll. */
  private rim = merged([
    ...[0, 1, 2, 3, 4].map((k) => new THREE.BoxGeometry(0.222, 0.05, 0.19).translate(0, 0, 0.1).rotateX((k * Math.PI * 2) / 5)),
    new THREE.CylinderGeometry(0.05, 0.05, 0.226, 10).rotateZ(Math.PI / 2),
  ])
  private beamMap: THREE.CanvasTexture | null = null
  private seen = false
  /** What each car may change of the image: itself, its shadow on the ground, its headlights, the shade at its foot. */
  around: THREE.Sphere[] = []

  /** Every car where it is; true when one is in the image, or has just left it. */
  update(list: Traffic['cars'], now: number, camera: THREE.Camera, frame: CarFrame): boolean {
    const present = new Set(list.map((car) => car.id))
    for (const [id, car] of this.cars) if (!present.has(id)) this.remove(id, car)
    for (const { id, journey, from, model, color } of list) {
      let car = this.cars.get(id)
      if (!car) this.cars.set(id, (car = this.build(model, PAINTS[color % PAINTS.length])))
      const pose = poseAt(journey, now - from)
      // The four corners rest on the road.
      const { heading: h } = pose
      const reach = car.shape.wheels
      const track = car.shape.width / 2 - 0.1
      const nose = frame.place(pose.x + h.x * reach, pose.y + h.y * reach)
      const tail = frame.place(pose.x - h.x * reach, pose.y - h.y * reach)
      const right = frame.place(pose.x - h.y * track, pose.y + h.x * track)
      const left = frame.place(pose.x + h.y * track, pose.y - h.x * track)
      const forward = nose.clone().sub(tail).normalize()
      const up = new THREE.Vector3().crossVectors(right.clone().sub(left), forward).normalize()
      const side = new THREE.Vector3().crossVectors(up, forward).normalize()
      car.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, forward))
      car.group.position.copy(nose.add(tail).multiplyScalar(0.5)).addScaledVector(up, 0.03)
      for (const wheel of car.wheels) wheel.rotation.x = pose.travelled / WHEEL_R
      car.rear.emissiveIntensity = pose.braking ? 1.6 : frame.lit ? 0.6 : 0.12
      car.front.emissiveIntensity = frame.lit ? 2.2 : 0.35
      car.beam.visible = frame.lit
      this.castShadow(car, frame.sun)
    }
    const { sun, lit } = frame
    // As far as `shadowOutline` throws it, from the tallest car.
    const cast = sun ? (SHAPES.van.height * Math.hypot(sun.x, sun.z)) / Math.max(0.12, sun.y) : 0
    const reach = Math.max(lit ? 18 : 0, 3 + cast) + SHADE_REACH
    this.around = [...this.cars.values()].map((car) => new THREE.Sphere(car.group.position.clone(), reach))
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const seen = [...this.cars.values()].some((car) => view.intersectsSphere(new THREE.Sphere(car.group.position, frame.lit ? 18 : 5)))
    const changed = seen || this.seen
    this.seen = seen
    return changed
  }

  private castShadow(car: Car, sun: THREE.Vector3 | null) {
    car.shadow.visible = !!sun
    if (!sun) return
    const outline = shadowOutline(car.shape, sun, car.group.quaternion)
    const position = car.shadow.geometry.attributes.position
    for (let i = 0; i < SHADOW_POINTS; i++) {
      const p = outline[Math.min(i, outline.length - 1)]
      position.setXYZ(i, p.x, 0, p.y)
    }
    position.needsUpdate = true
  }

  private build(model: CarModel, color: string): Car {
    const shape = SHAPES[model]
    let parts = this.parts.get(model)
    if (!parts) this.parts.set(model, (parts = buildParts(shape)))
    let paint = this.paints.get(color)
    if (!paint) this.paints.set(color, (paint = new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.15 })))
    const front = new THREE.MeshStandardMaterial({ color: '#f4f2ea', emissive: '#fff1d0', emissiveIntensity: 0.3, roughness: 0.3 })
    const rear = new THREE.MeshStandardMaterial({ color: '#8c1712', emissive: '#ff2a1a', emissiveIntensity: 0.1, roughness: 0.4 })
    const group = new THREE.Group()
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.receiveShadow = true
      group.add(mesh)
      return mesh
    }
    add(parts.body, paint)
    add(parts.glass, this.glass)
    add(parts.dark, this.dark)
    add(parts.front, front)
    add(parts.rear, rear)
    const wheels: THREE.Mesh[] = []
    for (const x of [1, -1]) for (const z of [shape.wheels, -shape.wheels]) {
      for (const [geometry, material] of [[this.tyre, this.dark], [this.rim, this.hub]] as const) {
        const mesh = add(geometry, material)
        mesh.position.set(x * (shape.width / 2 - 0.085), WHEEL_R, z)
        wheels.push(mesh)
      }
    }
    // The shadow: a fan of points, set each image.
    const flat = new THREE.BufferGeometry()
    flat.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SHADOW_POINTS * 3), 3))
    flat.setIndex(Array.from({ length: SHADOW_POINTS - 2 }, (_, i) => [0, i + 1, i + 2]).flat())
    const shadow = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({
      color: '#1b2030', transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12,
    }))
    shadow.renderOrder = -9
    shadow.frustumCulled = false
    group.add(shadow)
    this.beamMap ??= beamTexture()
    const beam = new THREE.Mesh(
      new THREE.PlaneGeometry(7, 16).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.06, shape.length / 2 + 7.6),
      new THREE.MeshBasicMaterial({
        map: this.beamMap, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16,
      }),
    )
    beam.renderOrder = -8
    group.add(beam)
    // Left out of the shadow map (scene.ts, `casterBox`).
    group.traverse((object) => { object.userData.passing = true })
    this.group.add(group)
    return { group, shape, wheels, rear, front, shadow, beam }
  }

  private remove(id: number, car: Car) {
    this.group.remove(car.group)
    car.front.dispose()
    car.rear.dispose()
    car.shadow.geometry.dispose()
    car.shadow.material.dispose()
    car.beam.geometry.dispose()
    ;(car.beam.material as THREE.Material).dispose()
    this.cars.delete(id)
  }

  dispose() {
    for (const [id, car] of this.cars) this.remove(id, car)
    for (const parts of this.parts.values()) for (const geometry of Object.values(parts)) geometry.dispose()
    for (const material of [...this.paints.values(), this.glass, this.dark, this.hub]) material.dispose()
    this.tyre.dispose()
    this.rim.dispose()
    this.beamMap?.dispose()
  }
}
