// What a hand brings into the 3D scene, one of each kind: the plant or the
// element it carries, its marks on the ground, the lines and the handles of a
// drawing. A shader is only made when something first asks for it, which held
// the first gesture back for up to a tenth of a second. The scene has these
// made while nothing moves (`warmUp` in scene.ts), and keeps them: a shader
// goes with the last material that uses it.

import * as THREE from 'three'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { PlantLayer } from './plantModels.ts'

export class HandKit {
  readonly group = new THREE.Group()
  private plant: PlantLayer

  /** `dot`: the picture of a handle. */
  constructor(dot: THREE.Texture) {
    this.plant = new PlantLayer(
      [{ x: 0, y: 0, form: 'tree', strata: 'canopy', heightM: 10, spreadM: 8, maturityYears: 10, training: 'free', start: 0, plant: null, patch: null, seed: 1 }],
      Float32Array.of(0), { ghost: true },
    )
    this.plant.setYear(10)
    const corner = () => new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)])
    const mark = new THREE.Mesh(corner(), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }))
    const ring = new THREE.Line(corner(), new THREE.LineBasicMaterial({ transparent: true, depthTest: false }))
    const handle = new THREE.Points(corner(), new THREE.PointsMaterial({ sizeAttenuation: false, map: dot, transparent: true, alphaTest: 0.05, depthTest: false, depthWrite: false, fog: false }))
    const strokes = [false, true].map((dashed) => {
      const line = new LineSegments2(new LineGeometry().setPositions([0, 0, 0, 1, 0, 0]), new LineMaterial({ transparent: true, depthTest: false, depthWrite: false, dashed, worldUnits: false }))
      return line.computeLineDistances()
    })
    this.group.add(this.plant.group, mark, ring, handle, ...strokes)
    this.group.traverse((object) => { object.frustumCulled = false })
    // Drawn once, for the graphics card to finish its own preparations: a point under the ground, that nobody sees.
    this.group.scale.setScalar(1e-6)
  }

  dispose() {
    this.group.remove(this.plant.group)
    this.plant.dispose()
    for (const child of this.group.children as THREE.Mesh[]) {
      child.geometry.dispose()
      ;(child.material as THREE.Material).dispose()
    }
  }
}
