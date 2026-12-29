// The stakes standing on the land in the 3D view: a sharpened post and its
// painted head, two instanced meshes whatever their number. A little larger
// than life, so that a stake shows from the other end of the garden. They
// are driven in one after the other the first time, then nothing moves.

import * as THREE from 'three'
import type { SceneGuest } from '../scene.ts'

export type StakeSpot = { x: number; y: number }
type Frame = Parameters<SceneGuest['place']>[0]

const HEIGHT_M = 1.8
/** Under the ground: the point goes in. */
const DEEP_M = 0.3
const WIDTH_M = 0.15
const HEAD_M = 0.5
/** Where the number hangs: just above the head (m from the ground). */
export const STAKE_TOP_M = HEIGHT_M
const WOOD = '#c8a573'
const PAINT = '#d9480f'
const CHOSEN = '#ffd43b'
const DRIVE_MS = 320
const NEXT_MS = 45

export class StakeLayer implements SceneGuest {
  readonly group = new THREE.Group()
  private readonly posts: THREE.InstancedMesh
  private readonly heads: THREE.InstancedMesh
  private frame: Frame | null = null
  private spots: StakeSpot[] = []
  private feet: number[] = []
  private readonly ground: (at: StakeSpot) => number
  private born = 0
  /** Some were still in the air on the last image: one more is wanted, however slow the images are. */
  private falling = false
  private readonly calm: boolean

  constructor(ground: (at: StakeSpot) => number, most: number, calm: boolean) {
    this.ground = ground
    this.calm = calm
    const wood = new THREE.MeshLambertMaterial({ color: WOOD })
    const paint = new THREE.MeshLambertMaterial({ color: '#ffffff' })
    const post = new THREE.CylinderGeometry(WIDTH_M / 2, WIDTH_M / 2, HEIGHT_M + DEEP_M - HEAD_M, 8).translate(0, (HEIGHT_M - HEAD_M - DEEP_M) / 2, 0)
    const head = new THREE.CylinderGeometry(WIDTH_M / 2 + 0.02, WIDTH_M / 2 + 0.02, HEAD_M, 8).translate(0, HEIGHT_M - HEAD_M / 2, 0)
    this.posts = new THREE.InstancedMesh(post, wood, most)
    this.heads = new THREE.InstancedMesh(head, paint, most)
    for (const mesh of [this.posts, this.heads]) {
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.castShadow = true
      this.group.add(mesh)
    }
  }

  /** `fresh`: they are driven in one by one, from now. */
  set(spots: readonly StakeSpot[], chosen: number | null, fresh: boolean) {
    this.spots = spots.slice(0, this.posts.instanceMatrix.count)
    if (fresh && !this.calm) this.born = performance.now()
    this.posts.count = this.heads.count = this.spots.length
    const colour = new THREE.Color()
    this.spots.forEach((_, i) => this.heads.setColorAt(i, colour.set(i === chosen ? CHOSEN : PAINT)))
    if (this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true
    this.stand()
  }

  place(frame: Frame) {
    this.frame = frame
    this.stand()
  }

  get moving(): boolean { return this.falling }

  /** The ground they stand on is no longer the one shown (today, or the project dug). */
  get lifted(): boolean {
    return this.spots.some((spot, i) => Math.abs(this.ground(spot) - this.feet[i]) > 0.01)
  }

  private stand() {
    if (!this.frame) return
    const { x0, z0, zBase, exaggeration } = this.frame
    const matrix = new THREE.Matrix4()
    const age = this.born ? performance.now() - this.born : Infinity
    this.feet = this.spots.map((spot) => this.ground(spot))
    this.falling = age < DRIVE_MS + NEXT_MS * this.spots.length
    this.spots.forEach((spot, i) => {
      const t = Math.min(1, Math.max(0, (age - i * NEXT_MS) / DRIVE_MS))
      // From above, quickly, then a last knock.
      const lift = t >= 1 ? 0 : (1 - t) * (1 - t) * 2.4
      matrix.makeTranslation(spot.x - x0, (this.feet[i] - zBase) * exaggeration + lift, spot.y - z0)
      if (!t) matrix.scale(new THREE.Vector3(0, 0, 0))
      this.posts.setMatrixAt(i, matrix)
      this.heads.setMatrixAt(i, matrix)
    })
    this.posts.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true
  }

  dispose() {
    for (const mesh of [this.posts, this.heads]) {
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
      mesh.dispose()
    }
    this.group.clear()
  }
}
