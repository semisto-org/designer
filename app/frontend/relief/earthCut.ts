// The sides of the terrain, cut like a clod of earth: a dark line of humus
// under the grass, then the loam, and a soft shadow where the clod rests on
// the page. Without them the relief is a sheet floating in the air. A drawing
// convention, not a soil survey: its thickness has no scale.

import * as THREE from 'three'

/** Thickness of the cut under the lowest edge, as a share of the terrain's side. */
const THICKNESS = 0.03
/** The humus line, as the same share. */
const HUMUS = 0.0065

const EARTH_PARS = `varying float vDrop;
varying vec2 vAlong;
uniform float uHumus;
uniform float uGrain;
float grain(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wash(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), u.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + vec2(1.0, 1.0)), u.x), u.y);
}`
const EARTH = `float blot = wash(vAlong / uGrain) * 0.6 + wash(vAlong / uGrain * 2.7) * 0.4;
float line = uHumus * (0.75 + 0.5 * blot);
vec3 humus = vec3(0.075, 0.050, 0.034);
vec3 loam = mix(vec3(0.30, 0.205, 0.125), vec3(0.42, 0.315, 0.205), smoothstep(line, line * 5.0, vDrop));
diffuseColor.rgb = mix(humus, loam * (0.86 + 0.28 * blot), smoothstep(line * 0.7, line * 1.5, vDrop));
// Above the ground: the trees and houses the surface model cuts through.
diffuseColor.rgb = mix(vec3(0.10, 0.11, 0.07) * (0.7 + 0.6 * blot), diffuseColor.rgb, smoothstep(-0.3, 0.0, vDrop));`

export class EarthCut {
  readonly group = new THREE.Group()
  private sides: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>
  private rest: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  /** The terrain's vertices along its edge, all the way round. */
  private edge: number[]
  private span: number

  constructor(cols: number, rows: number, size: { width: number; depth: number }) {
    this.span = Math.max(size.width, size.depth)
    this.edge = edgeOf(cols, rows)
    const n = this.edge.length
    const index: number[] = []
    for (let k = 0; k < n - 1; k++) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3))
    geometry.setAttribute('drop', new THREE.BufferAttribute(new Float32Array(n * 2), 1))
    geometry.setIndex(index)
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true })
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uHumus = { value: this.span * HUMUS }
      shader.uniforms.uGrain = { value: this.span * 0.03 }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float drop;\nvarying float vDrop;\nvarying vec2 vAlong;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDrop = drop;\nvAlong = vec2(position.x + position.z, drop * 3.0);')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${EARTH_PARS}`)
        .replace('#include <map_fragment>', EARTH)
    }
    this.sides = new THREE.Mesh(geometry, material)
    this.sides.frustumCulled = false

    const reach = this.span * 0.16
    this.rest = new THREE.Mesh(new THREE.PlaneGeometry(size.width + reach * 2, size.depth + reach * 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { uHalf: { value: new THREE.Vector2(size.width / 2, size.depth / 2) }, uReach: { value: reach } },
      vertexShader: 'varying vec2 vAt;\nvoid main() {\n  vAt = position.xz;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}',
      fragmentShader: `uniform vec2 uHalf;
uniform float uReach;
varying vec2 vAt;
void main() {
  float away = length(max(abs(vAt) - uHalf, 0.0)) / uReach;
  // Under the block itself nobody sees it; close to a wide one, some drew it over the ground.
  if (away <= 0.0) discard;
  float shade = pow(max(0.0, 1.0 - away), 3.0) * 0.42;
  gl_FragColor = vec4(vec3(0.13, 0.10, 0.09), shade);
  #include <colorspace_fragment>
}`,
      transparent: true,
      depthWrite: false,
      fog: false,
    }))
    this.rest.renderOrder = -0.5
    this.group.add(this.sides, this.rest)
  }

  /**
   * Follows the terrain's edge: `positions` are its vertices, `ground` the
   * height of the bare ground at a vertex (in the same frame; the surface
   * model stands above it), `exaggeration` the height scale it is drawn with.
   */
  place(positions: ArrayLike<number>, ground: (vertex: number) => number, exaggeration: number) {
    const ex = exaggeration || 1
    let low = Infinity
    for (const i of this.edge) low = Math.min(low, positions[i * 3 + 1], ground(i))
    const base = low - (this.span * THICKNESS) / ex
    const { position, drop } = this.sides.geometry.attributes
    this.edge.forEach((i, k) => {
      const [x, y, z] = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
      position.setXYZ(k * 2, x, y, z)
      position.setXYZ(k * 2 + 1, x, base, z)
      const soil = Math.min(y, ground(i))
      drop.setX(k * 2, (soil - y) * ex)
      drop.setX(k * 2 + 1, (soil - base) * ex)
    })
    position.needsUpdate = true
    drop.needsUpdate = true
    this.rest.position.y = base
  }

  /** At night the page is dark: no shadow to rest on it. */
  setNight(on: boolean) {
    this.rest.visible = !on
  }

  dispose() {
    for (const mesh of [this.sides, this.rest]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}

/** The indices of a grid's outer vertices, clockwise from the first, closed. */
export function edgeOf(cols: number, rows: number): number[] {
  const edge: number[] = []
  for (let c = 0; c < cols; c++) edge.push(c)
  for (let r = 1; r < rows; r++) edge.push(r * cols + cols - 1)
  for (let c = cols - 2; c >= 0; c--) edge.push((rows - 1) * cols + c)
  for (let r = rows - 2; r >= 0; r--) edge.push(r * cols)
  return edge
}
