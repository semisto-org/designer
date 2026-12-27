// The pontoons as meshes (pontoons.ts says what each is made of): boards,
// joists, posts and rails as instanced boxes. Like the fences, they live outside the exaggerated group of
// the terrain: the water is at its exaggerated level, the wood at its real
// size above it. Only scene.ts imports this module.

import * as THREE from 'three'
import { BOARD, POST_WIDTH, RAIL_HEIGHT, type Beam, type Pontoon, type PontoonWood } from './pontoons.ts'

type Frame = { x0: number; z0: number; zBase: number; exaggeration: number }
type XY = { x: number; y: number }

/** Each wood's boards, from which every board takes its own shade, and its posts. */
const WOODS: Record<PontoonWood, { boards: [string, string]; frame: string }> = {
  larch: { boards: ['#b98d5f', '#9a714a'], frame: '#7b5a3c' },
  oak: { boards: ['#a08763', '#7f6849'], frame: '#64503a' },
  grey: { boards: ['#aaa598', '#87837a'], frame: '#6d675d' },
}

const JOIST_HEIGHT = 0.16
/** What a post shows above the deck, and how deep it goes into the bed. */
const POST_HEAD = 0.1
const POST_FOOT = 0.3

/** `level`: the real altitude its height is counted from (the water, else the highest ground under it). */
export type PlacedPontoon = { pontoon: Pontoon; level: number }

/** A box: its middle, turned by `angle`; from `low` to `high` above the level, or from the ground when `ground` is given. */
type Box = { beam: Beam; level: number; low: number; high: number; ground: number | null; color: THREE.Color }

export class PontoonLayer {
  group = new THREE.Group()
  private boxes: Box[] = []
  private wood: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>

  /** `groundAt`: the real altitude of the ground at a grid point (metres). */
  constructor(placed: readonly PlacedPontoon[], groundAt: (x: number, y: number) => number) {
    for (const { pontoon, level } of placed) {
      const { boards, frame } = WOODS[pontoon.wood]
      const [light, dark] = boards.map((c) => new THREE.Color(c))
      const frameColor = new THREE.Color(frame)
      const top = pontoon.rise
      const under = top - BOARD.thickness
      for (const beam of pontoon.boards) this.boxes.push({ beam, level, low: under, high: top, ground: null, color: light.clone().lerp(dark, shuffle(beam.x, beam.y)) })
      for (const beam of pontoon.joists) this.boxes.push({ beam, level, low: under - JOIST_HEIGHT, high: under, ground: null, color: frameColor })
      const post = (p: XY, high: number, width: number, ground: number | null, low = 0) =>
        this.boxes.push({ beam: { ...p, angle: 0, length: width, width }, level, low, high, ground, color: frameColor })
      for (const p of pontoon.posts) post(p, top + POST_HEAD, POST_WIDTH, groundAt(p.x, p.y) - POST_FOOT)
      for (const p of pontoon.railPosts) post(p, top + RAIL_HEIGHT, 0.08, null, under - JOIST_HEIGHT)
      for (const line of pontoon.rails) {
        for (let i = 0; i + 1 < line.length; i++) {
          const beam = between(line[i], line[i + 1])
          for (const [at, height, width] of [[RAIL_HEIGHT, 0.05, 0.11], [0.55, 0.07, 0.03]]) {
            this.boxes.push({ beam: { ...beam, width }, level, low: top + at - height / 2, high: top + at + height / 2, ground: null, color: light })
          }
        }
      }
    }
    this.wood = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }), this.boxes.length)
    this.wood.frustumCulled = false
    this.boxes.forEach((box, i) => this.wood.setColorAt(i, box.color))
    this.group.add(this.wood)
  }

  /** The layer's material, for the X-ray view. */
  allMaterials(): THREE.Material[] {
    return [this.wood.material]
  }

  /** Where the scene's frame is: centre of the grid, base altitude and exaggeration. */
  place({ x0, z0, zBase, exaggeration }: Frame) {
    const drawn = (altitude: number) => (altitude - zBase) * exaggeration
    const matrix = new THREE.Matrix4()
    const up = new THREE.Vector3(0, 1, 0)
    const turn = new THREE.Quaternion()
    this.boxes.forEach(({ beam, level, low, high, ground }, i) => {
      const top = drawn(level) + high
      const bottom = ground == null ? drawn(level) + low : Math.min(top - 0.1, drawn(ground))
      matrix.compose(
        new THREE.Vector3(beam.x - x0, (top + bottom) / 2, beam.y - z0),
        turn.setFromAxisAngle(up, -beam.angle),
        new THREE.Vector3(beam.length, top - bottom, beam.width),
      )
      this.wood.setMatrixAt(i, matrix)
    })
    this.wood.instanceMatrix.needsUpdate = true
  }

  dispose() {
    this.wood.geometry.dispose()
    this.wood.material.dispose()
    this.wood.dispose()
    this.group.clear()
  }
}

function between(a: XY, b: XY): Beam {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: Math.atan2(b.y - a.y, b.x - a.x), length: Math.hypot(b.x - a.x, b.y - a.y), width: 0.1 }
}

/** The same shade (0 to 1) for the same board each time. */
function shuffle(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
