// The water of the ponds and swales as flat sheets at their level: from the
// bank one sees the bed through it, and the sky on it towards the far shore.
// The rain moves their level; the water running over the ground is the
// painted film of the simulation.
// Only scene.ts imports this module.

import * as THREE from 'three'

type Frame = { x0: number; z0: number; zBase: number; exaggeration: number }
type XY = { x: number; y: number }

/** A pond or a swale with water up to its level (real altitude), by its outline on the grid (metres). */
export type StillPond = { ring: readonly XY[]; level: number }

/** How far the sheet runs under the bank (m), so the ground draws the shoreline. */
const UNDER_BANK = 0.6

export class StillWater {
  group = new THREE.Group()
  private material = waterMaterial()
  private frame: Frame | null = null
  private sheets: { ring: readonly XY[]; mesh: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial>; level: number }[]

  constructor(ponds: readonly StillPond[]) {
    this.sheets = ponds.map(({ ring, level }) => {
      const shape = new THREE.Shape(widened(ring, UNDER_BANK).map((p) => new THREE.Vector2(p.x, p.y)))
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), this.material)
      this.group.add(mesh)
      return { ring, mesh, level }
    })
  }

  /** The same waters, risen or fallen: false when they are others, to build again. */
  follow(ponds: readonly StillPond[]): boolean {
    if (ponds.length !== this.sheets.length || ponds.some(({ ring }, k) => ring !== this.sheets[k].ring)) return false
    ponds.forEach(({ level }, k) => { this.sheets[k].level = level })
    if (this.frame) this.place(this.frame)
    return true
  }

  /** Where the scene's frame is: centre of the grid, base altitude and exaggeration. */
  place(frame: Frame) {
    this.frame = frame
    const { x0, z0, zBase, exaggeration } = frame
    for (const { mesh, level } of this.sheets) {
      // A shape is drawn in x, y: laid flat, y (south) becomes z.
      mesh.rotation.x = Math.PI / 2
      mesh.position.set(-x0, (level - zBase) * exaggeration, -z0)
    }
  }

  dispose() {
    for (const { mesh } of this.sheets) mesh.geometry.dispose()
    this.material.dispose()
    this.group.clear()
  }
}

/** Clear from above, the sky's colour towards the horizon. */
function waterMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#3d6b66', roughness: 0.2, metalness: 0, transparent: true, opacity: 0.66, side: THREE.DoubleSide, depthWrite: false })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `float grazing = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);
outgoingLight = mix(outgoingLight, vec3(0.62, 0.74, 0.8), grazing * 0.7);
diffuseColor.a = mix(diffuseColor.a, 0.95, grazing);
#include <opaque_fragment>`)
  }
  return material
}

/** An outline pushed outwards by `by` metres, each corner along the bisector of its sides: a swale's strip widens too. */
function widened(ring: readonly XY[], by: number): XY[] {
  const points = ring.filter((p, k) => { const next = ring[(k + 1) % ring.length]; return p.x !== next.x || p.y !== next.y })
  const n = points.length
  const area = points.reduce((sum, p, k) => sum + p.x * points[(k + 1) % n].y - points[(k + 1) % n].x * p.y, 0)
  const side = area < 0 ? -1 : 1
  const outwards = (a: XY, b: XY) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    return { x: (side * (b.y - a.y)) / length, y: (-side * (b.x - a.x)) / length }
  }
  return points.map((p, k) => {
    const before = outwards(points[(k + n - 1) % n], p)
    const after = outwards(p, points[(k + 1) % n])
    const [x, y] = [before.x + after.x, before.y + after.y]
    // As far as both sides move, without a spike at a sharp corner.
    const reach = by / Math.max(0.5, (x * x + y * y) / 2)
    return { x: p.x + x * reach, y: p.y + y * reach }
  })
}
