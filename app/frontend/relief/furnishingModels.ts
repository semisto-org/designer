// The library's elements as meshes (furnishings.ts says what each is made
// of): one instanced mesh per simple solid, whatever the number of benches.
// Like the fences, they live outside the exaggerated group of the terrain:
// at their real size, on the exaggerated relief. Only scene.ts imports this
// module.

import * as THREE from 'three'
import { partSpot, type Furnishing, type Part, type PartShape } from './furnishings.ts'

type Frame = { x0: number; z0: number; zBase: number; exaggeration: number }
type XY = { x: number; y: number }

const RAD = Math.PI / 180
const BASE_COLOR = '#98917f'

/** Every solid fills a one-metre cube around the origin, so a part's size is its scale. */
const SHAPES: Record<PartShape, () => THREE.BufferGeometry> = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  cone: () => new THREE.ConeGeometry(0.5, 1, 20),
  dome: () => new THREE.SphereGeometry(0.5, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1).translate(0, -0.5, 0),
  sphere: () => new THREE.SphereGeometry(0.5, 12, 8),
  stone: () => new THREE.IcosahedronGeometry(0.5, 1),
  prism,
}

/** A gable: its ridge along x. */
function prism(): THREE.BufferGeometry {
  const [a, b, c] = [[-0.5, 0.5], [-0.5, -0.5], [0.5, 0]] // [y, z]: front foot, back foot, ridge
  const at = (x: number, [y, z]: number[]) => [x, y, z]
  const [l, r] = [-0.5, 0.5]
  const triangles = [
    at(r, a), at(r, b), at(r, c), at(l, a), at(l, c), at(l, b), // the two ends
    at(l, a), at(r, a), at(r, c), at(l, a), at(r, c), at(l, c), // the front slope
    at(r, b), at(l, b), at(l, c), at(r, b), at(l, c), at(r, c), // the back slope
    at(l, b), at(r, b), at(r, a), at(l, b), at(r, a), at(l, a), // the underside
  ]
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(triangles.flat(), 3))
  geometry.computeVertexNormals()
  return geometry
}

/** One solid placed: where it stands, and the ground it is counted from. */
type Piece = XY & {
  part: Part
  heading: number
  featureId: number | null
  /** The real altitude it is counted from; for a hung part, those of the two ends and how far along it is. */
  level: number
  hung?: { from: number; to: number; length: number }
  /** The lowest ground under a level base, which reaches down to it. */
  down?: number
  /** Where it stood before the hand took it, and the ground there. */
  rest?: Omit<Piece, 'rest'> & { ground: number }
}

export class FurnishingLayer {
  group = new THREE.Group()
  private pieces = new Map<PartShape, Piece[]>()
  private meshes = new Map<PartShape, THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>()

  /** `groundAt`: the real altitude of the ground at a grid point (metres). */
  constructor(items: readonly Furnishing[], groundAt: (x: number, y: number) => number) {
    for (const item of items) this.stand(item, groundAt)
    const color = new THREE.Color()
    for (const [shape, pieces] of this.pieces) {
      const material = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, flatShading: shape === 'stone' })
      const mesh = new THREE.InstancedMesh(SHAPES[shape](), material, pieces.length)
      mesh.frustumCulled = false
      pieces.forEach((piece, i) => mesh.setColorAt(i, color.set(piece.part.color)))
      this.meshes.set(shape, mesh)
      this.group.add(mesh)
    }
  }

  get empty(): boolean {
    return !this.pieces.size
  }

  private add(piece: Piece) {
    const { shape } = piece.part
    const pieces = this.pieces.get(shape)
    if (pieces) pieces.push(piece)
    else this.pieces.set(shape, [piece])
  }

  private stand(item: Furnishing, groundAt: (x: number, y: number) => number) {
    const { heading, featureId, standing, base, span } = item
    const own = { heading, featureId }
    let level = groundAt(item.x, item.y)
    if (standing === 'level' && base) {
      const [r, a] = [base.length / 2, base.width / 2]
      const under = [level, ...[[-r, -a], [r, -a], [r, a], [-r, a]].map(([right, ahead]) => {
        const spot = partSpot(item, [right, ahead, 0])
        return groundAt(spot.x, spot.y)
      })]
      level = Math.max(...under)
      const down = Math.min(...under)
      // On flat ground there is nothing to make up for.
      if (level - down > 0.03) {
        this.add({ ...own, x: item.x, y: item.y, level, down, part: { shape: base.round ? 'cylinder' : 'box', at: [0, 0, 0], size: [base.length, base.width, 0], color: BASE_COLOR } })
      }
    }
    const ends = span && { from: groundAt(span.from.x, span.from.y), to: groundAt(span.to.x, span.to.y) }
    for (const part of item.parts) {
      const spot = partSpot(item, part.at)
      if (span && ends) {
        const along = span.start + (span.end - span.start) * (part.at[1] / span.length)
        this.add({ ...own, ...spot, part, level: ends.from + (ends.to - ends.from) * along, hung: { ...ends, length: span.length / (span.end - span.start) } })
      } else {
        this.add({ ...own, ...spot, part, level: standing === 'each' ? groundAt(spot.x, spot.y) : level })
      }
    }
  }

  /** Every material of the layer, for the X-ray view. */
  allMaterials(): THREE.Material[] {
    return [...this.meshes.values()].map((mesh) => mesh.material)
  }

  /** Where the scene's frame is: centre of the grid, base altitude and exaggeration. */
  place(frame: Frame) {
    this.frame = frame
    const { x0, z0, zBase, exaggeration } = frame
    const drawn = (altitude: number) => (altitude - zBase) * exaggeration
    const matrix = new THREE.Matrix4()
    const turn = new THREE.Quaternion()
    const own = new THREE.Quaternion()
    const angles = new THREE.Euler()
    const scale = new THREE.Vector3()
    const position = new THREE.Vector3()
    for (const [shape, pieces] of this.pieces) {
      const mesh = this.meshes.get(shape)!
      pieces.forEach(({ x, y, part, heading, level, hung, down }, i) => {
        const [length, depth, height] = part.size
        const { pitch = 0, roll = 0, yaw = 0 } = part.turn ?? {}
        // The scene's x is to the right, its z behind: turning clockwise or tipping ahead is negative.
        const slope = hung && depth > height ? Math.atan2(drawn(hung.from) - drawn(hung.to), hung.length) : 0
        turn.setFromEuler(angles.set(-slope, -heading * RAD, 0, 'YXZ'))
        turn.multiply(own.setFromEuler(angles.set(-pitch * RAD, -yaw * RAD, -roll * RAD, 'YXZ')))
        const top = drawn(level)
        if (down != null) {
          const bottom = drawn(down) - 0.1
          position.set(x - x0, (top + bottom) / 2, y - z0)
          scale.set(length, top - bottom, depth)
        } else {
          position.set(x - x0, top + part.at[2] + height / 2, y - z0)
          scale.set(length, height, depth / Math.cos(slope))
        }
        mesh.setMatrixAt(i, matrix.compose(position, turn, scale))
      })
      mesh.instanceMatrix.needsUpdate = true
      // Kept for the ray that picks an element.
      mesh.computeBoundingSphere()
    }
  }

  /**
   * Some elements follow the hand (relief/repair): `place` says where each of
   * their spots goes, `turn` by how much they turn (degrees, clockwise). Each
   * solid keeps its height above the ground; set down, they are built again.
   */
  carry(ids: ReadonlySet<number>, place: (id: number, p: XY) => XY, turn: (id: number) => number, groundAt: (x: number, y: number) => number) {
    let any = false
    for (const pieces of this.pieces.values()) {
      for (const piece of pieces) {
        if (piece.featureId == null || !ids.has(piece.featureId)) continue
        const rest = (piece.rest ??= { ...piece, ground: groundAt(piece.x, piece.y) })
        const to = place(piece.featureId, rest)
        const rise = groundAt(to.x, to.y) - rest.ground
        piece.x = to.x
        piece.y = to.y
        piece.heading = rest.heading + turn(piece.featureId)
        piece.level = rest.level + rise
        if (rest.down != null) piece.down = rest.down + rise
        if (rest.hung) piece.hung = { ...rest.hung, from: rest.hung.from + rise, to: rest.hung.to + rise }
        any = true
      }
    }
    if (any && this.frame) this.place(this.frame)
  }
  private frame: Frame | null = null

  /** The map element (its id) under a ray and how far it is, or null. */
  hit(raycaster: THREE.Raycaster): { featureId: number; distance: number } | null {
    for (const { object, instanceId, distance } of raycaster.intersectObjects([...this.meshes.values()], false)) {
      const shape = [...this.meshes].find(([, mesh]) => mesh === object)?.[0]
      const id = shape && instanceId != null ? this.pieces.get(shape)?.[instanceId]?.featureId : null
      if (typeof id === 'number') return { featureId: id, distance }
    }
    return null
  }

  /** The map element (its id) under a ray, or null. */
  pick(raycaster: THREE.Raycaster): number | null {
    return this.hit(raycaster)?.featureId ?? null
  }

  dispose() {
    for (const mesh of this.meshes.values()) {
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.dispose()
    }
    this.group.clear()
  }
}
