// The still water of the ponds as flat sheets at their level: from the bank
// one sees the bed through it, and the sky on it towards the far shore. They
// stand in for the painted film of the rain simulation while no rain plays.
// Only scene.ts imports this module.

import * as THREE from 'three'

type Frame = { x0: number; z0: number; zBase: number; exaggeration: number }
type XY = { x: number; y: number }

/** A pond full to its level (real altitude), by its outline on the grid (metres). */
export type StillPond = { ring: readonly XY[]; level: number }

/** How far the sheet runs under the bank (m), so the ground draws the shoreline. */
const UNDER_BANK = 0.6

export class StillWater {
  group = new THREE.Group()
  private material = waterMaterial()
  private sheets: { mesh: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial>; level: number }[]

  constructor(ponds: readonly StillPond[]) {
    this.sheets = ponds.map(({ ring, level }) => {
      const shape = new THREE.Shape(widened(ring, UNDER_BANK).map((p) => new THREE.Vector2(p.x, p.y)))
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), this.material)
      this.group.add(mesh)
      return { mesh, level }
    })
  }

  /** Where the scene's frame is: centre of the grid, base altitude and exaggeration. */
  place({ x0, z0, zBase, exaggeration }: Frame) {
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

/** An outline pushed outwards from its middle by about `by` metres. */
function widened(ring: readonly XY[], by: number): XY[] {
  const cx = ring.reduce((sum, p) => sum + p.x, 0) / ring.length
  const cy = ring.reduce((sum, p) => sum + p.y, 0) / ring.length
  return ring.map((p) => {
    const reach = Math.hypot(p.x - cx, p.y - cy) || 1
    return { x: p.x + ((p.x - cx) / reach) * by, y: p.y + ((p.y - cy) / reach) * by }
  })
}
