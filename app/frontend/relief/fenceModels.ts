// The fences as meshes (fences.ts says what each type is made of): posts and
// slats as instanced boxes, wires, tapes and rails as ribbons that follow
// the ground from post to post, a wire mesh as a see-through panel. Like the
// plants, they live outside the exaggerated group of the terrain: real
// height, standing on the exaggerated relief. Only scene.ts imports this
// module.

import * as THREE from 'three'
import { FENCE_STYLES, spotsAlong, type FenceRun } from './fences.ts'

type Frame = { x0: number; z0: number; zBase: number; exaggeration: number }
type XY = { x: number; y: number }

/** A ribbon or a panel: its points along the fence, the ground under each, and its band above it. */
type Band = { points: XY[]; ground: number[]; bottom: number; top: number; color: string; material: THREE.Material }
type Box = { x: number; y: number; ground: number; width: number; height: number; color: THREE.Color }

/** A fence line drawn far longer than any garden's is cut short, so a slip of the pen never freezes the view. */
const MAX_SLATS = 20000
const MAX_POSTS = 4000

export class FenceLayer {
  group = new THREE.Group()
  private bands: Band[] = []
  private boxes: Box[] = []
  private boxMesh: THREE.InstancedMesh | null = null
  /** One mesh for all that is opaque, each band in its colour, and one per see-through panel: with the bands it holds, one after the other. */
  private bandMeshes: { mesh: THREE.Mesh; bands: Band[] }[] = []
  private materials = new Map<string, THREE.Material>()

  /** `groundAt`: the real altitude of the ground at a grid point (metres). */
  constructor(runs: readonly FenceRun[], groundAt: (x: number, y: number) => number) {
    let posts = 0
    let slats = 0
    for (const run of runs) {
      const style = FENCE_STYLES[run.type]
      // Ribbons bend at every metre or so, to follow the ground between posts.
      const along = spotsAlong(run.points, 1)
      const ground = along.map((p) => groundAt(p.x, p.y))
      for (const strand of style.strands) {
        const middle = run.height * strand.at
        this.bands.push({
          points: along, ground, color: strand.color, material: this.material('#ffffff', 1),
          bottom: Math.max(0.02, middle - strand.thickness / 2), top: Math.max(0.02 + strand.thickness, middle + strand.thickness / 2),
        })
      }
      if (style.panel) this.bands.push({ points: along, ground, bottom: 0.03, top: run.height, color: '#ffffff', material: this.material(style.panel.color, style.panel.opacity) })
      const postColor = new THREE.Color(style.postColor)
      for (const p of spotsAlong(run.points, style.postSpacing)) {
        if (posts++ >= MAX_POSTS) break
        // A post stands a little higher than what it holds.
        this.boxes.push({ x: p.x, y: p.y, ground: groundAt(p.x, p.y), width: style.postWidth, height: run.height + 0.08, color: postColor })
      }
      if (style.slats) {
        const slatColor = new THREE.Color(style.slats.color)
        for (const p of spotsAlong(run.points, style.slats.spacing, { corners: false, limit: Math.max(2, MAX_SLATS - slats) })) {
          if (slats++ >= MAX_SLATS) break
          // Each slat a little taller or shorter, as cleft chestnut is.
          const height = run.height * (0.94 + 0.06 * Math.abs(Math.sin(p.x * 12.9898 + p.y * 78.233)))
          this.boxes.push({ x: p.x, y: p.y, ground: groundAt(p.x, p.y), width: style.slats.width, height, color: slatColor })
        }
      }
    }
    if (this.boxes.length) {
      const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0 })
      this.boxMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), material, this.boxes.length)
      this.boxMesh.frustumCulled = false
      this.boxes.forEach((box, i) => this.boxMesh!.setColorAt(i, box.color))
      this.group.add(this.boxMesh)
    }
    for (const material of this.materials.values()) {
      const bands = this.bands.filter((band) => band.material === material)
      const index: number[] = []
      const paint: number[] = []
      let first = 0
      for (const { points, color } of bands) {
        const { r, g, b } = new THREE.Color(color)
        for (let i = 0; i < points.length * 2; i++) paint.push(r, g, b)
        for (let i = 0; i + 1 < points.length; i++) {
          const a = first + i * 2
          index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
        }
        first += points.length * 2
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(first * 3), 3))
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3))
      geometry.setIndex(index)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.frustumCulled = false
      this.bandMeshes.push({ mesh, bands })
      this.group.add(mesh)
    }
  }

  /** Every material of the layer, for the X-ray view. */
  allMaterials(): THREE.Material[] {
    return [...this.materials.values(), ...(this.boxMesh ? [this.boxMesh.material as THREE.Material] : [])]
  }

  get empty(): boolean {
    return !this.boxes.length && !this.bands.length
  }

  private material(color: string, opacity: number): THREE.Material {
    const key = `${color}:${opacity}`
    let material = this.materials.get(key)
    if (!material) {
      material = new THREE.MeshStandardMaterial({
        color, vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide,
        transparent: opacity < 1, opacity, depthWrite: opacity >= 1,
      })
      this.materials.set(key, material)
    }
    return material
  }

  /** Where the scene's frame is: centre of the grid, base altitude and exaggeration. */
  place(frame: Frame) {
    const { x0, z0, zBase, exaggeration } = frame
    const level = (ground: number) => (ground - zBase) * exaggeration
    if (this.boxMesh) {
      const matrix = new THREE.Matrix4()
      this.boxes.forEach((box, i) => {
        matrix.makeScale(box.width, box.height, box.width).setPosition(box.x - x0, level(box.ground) - 0.05, box.y - z0)
        this.boxMesh!.setMatrixAt(i, matrix)
      })
      this.boxMesh.instanceMatrix.needsUpdate = true
    }
    for (const { mesh: { geometry }, bands } of this.bandMeshes) {
      const position = geometry.getAttribute('position') as THREE.BufferAttribute
      let at = 0
      for (const { points, ground, bottom, top } of bands) points.forEach((p, i) => {
        const y = level(ground[i])
        position.setXYZ(at++, p.x - x0, y + bottom, p.y - z0)
        position.setXYZ(at++, p.x - x0, y + top, p.y - z0)
      })
      position.needsUpdate = true
      geometry.computeVertexNormals()
      // What the sun's box is measured on follows the relief.
      geometry.boundingBox = null
    }
  }

  dispose() {
    this.boxMesh?.geometry.dispose()
    ;(this.boxMesh?.material as THREE.Material | undefined)?.dispose()
    this.boxMesh?.dispose()
    for (const { mesh } of this.bandMeshes) mesh.geometry.dispose()
    for (const material of this.materials.values()) material.dispose()
    this.group.clear()
  }
}
