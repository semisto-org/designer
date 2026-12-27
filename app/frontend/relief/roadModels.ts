// The roads (roads.ts) as one ribbon mesh laid on the terrain, drawn after it
// and before what stands on it. Everything on them is worked out per pixel,
// in metres across and along the road, so asphalt, painted lines and cobbles
// stay crisp from the air and at eye level, where the aerial photo is a blur.
// The narrowest come first: at a crossing the wider road passes over. The
// overlays of the terrain (water, shade, axes, drawn features) show on them.
// Only scene.ts imports this module.

import * as THREE from 'three'
import { headings, pointAt, roadJoints, roadMarks, type Road, type RoadSurface, type XY } from './roads.ts'
import { SHADED_LIGHTS } from './shadedLights.ts'
import { OVERLAY_DECLARATIONS, OVERLAY_MIX } from './terrainShader.ts'

const SURFACES: Record<RoadSurface, number> = { asphalt: 0, paved: 1, ruts: 2, path: 3, gravel: 4, chips: 5, mown: 6, water: 7 }
const MARKS = { none: 0, centre: 1, full: 2 }
/** The verge a road fades into, beyond its edge (m). */
const VERGE_M = 0.35
const LIFT_M = 0.04
const RIM = 14

const VERTEX_HEAD = `#include <common>
attribute vec4 road;
attribute vec4 marks;
varying float vElevation;
varying vec2 vGridUv;
varying vec4 vRoad;
varying vec4 vMarks;`
const VERTEX_BODY = `#include <begin_vertex>
vElevation = 0.0;
vGridUv = uv;
vRoad = road;
vMarks = marks;`

const ROAD_HEAD = `#include <common>
${OVERLAY_DECLARATIONS}
uniform vec2 uGround;
varying vec4 vRoad;
varying vec4 vMarks;
float roadHash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float roadNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(roadHash(i), roadHash(i + vec2(1.0, 0.0)), f.x), mix(roadHash(i + vec2(0.0, 1.0)), roadHash(i + 1.0), f.x), f.y);
}
// A painted line of a given width, whose share of the pixel is kept from afar.
float painted(float away, float width) {
  float pixel = max(fwidth(away), 1e-4);
  return clamp((width * 0.5 - abs(away)) / pixel + 0.5, 0.0, 1.0) * min(1.0, width / pixel);
}`

const ROAD_BODY = `
// Cut clean where the terrain ends.
if (vGridUv.x < 0.0 || vGridUv.y < 0.0 || vGridUv.x > 1.0 || vGridUv.y > 1.0) discard;
vec2 spot = vGridUv * uGround;
float across = vRoad.x;
float along = vRoad.y;
float halfWidth = vRoad.z;
float away = abs(across);
float pixel = max(fwidth(spot.x), fwidth(spot.y));
float fine = 1.0 - smoothstep(0.02, 0.12, pixel);
float grain = mix(0.5, roadNoise(spot * 38.0), fine);
float patches = roadNoise(spot * 0.35) * 0.6 + roadNoise(spot * 1.7) * 0.4;
float ragged = (roadNoise(spot * 2.3) - 0.5) * 0.3;
float body = 1.0 - smoothstep(halfWidth - 0.1, halfWidth + ${VERGE_M.toFixed(2)}, away + ragged);
int surface = int(vRoad.w + 0.5);
vec3 made;
if (surface == 0) {
  made = vec3(0.15, 0.153, 0.158) * (0.84 + 0.2 * patches + 0.26 * (grain - 0.5));
  // The wheels polish two strips in each lane.
  float lane = halfWidth > 2.6 ? abs(away - halfWidth * 0.5) : away;
  made *= 1.0 + 0.07 * (1.0 - smoothstep(0.15, 0.45, abs(lane - 0.75)));
  made = mix(made, vec3(0.19, 0.17, 0.14), 0.45 * smoothstep(halfWidth - 0.5, halfWidth, away));
} else if (surface == 1) {
  made = vec3(0.24, 0.222, 0.2) * (0.82 + 0.26 * patches);
  // Cobbles, in rows across the road.
  vec2 stone = vec2(across / 0.2, along / 0.15);
  stone.x += 0.5 * mod(floor(stone.y), 2.0);
  vec2 joint = abs(fract(stone) - 0.5);
  float gap = smoothstep(0.36, 0.48, max(joint.x, joint.y));
  made *= mix(1.0, (0.8 + 0.4 * roadHash(floor(stone))) * (1.0 - 0.45 * gap), fine);
} else if (surface == 2) {
  // A farm track: two ruts of bare earth, grass between them.
  float rut = 1.0 - smoothstep(0.16, 0.5, abs(away - min(0.72, halfWidth * 0.6)) + ragged * 0.6);
  made = vec3(0.265, 0.205, 0.14) * (0.78 + 0.34 * patches + 0.3 * (grain - 0.5));
  body *= mix(0.12, 0.88, rut);
} else if (surface == 4) {
  // Gravel: small stones, each its own grey.
  float grey = mix(0.5, roadHash(floor(spot * 26.0)), fine);
  made = vec3(0.4, 0.375, 0.33) * (0.82 + 0.2 * patches + 0.42 * (grey - 0.5));
} else if (surface == 5) {
  // Wood chips, lying every way.
  vec2 chip = floor(vec2(spot.x * 17.0 + spot.y * 6.0, spot.y * 29.0 - spot.x * 8.0));
  float tone = mix(0.5, roadHash(chip), fine);
  made = mix(vec3(0.25, 0.145, 0.075), vec3(0.47, 0.32, 0.185), tone) * (0.84 + 0.3 * patches);
} else if (surface == 6) {
  made = vec3(0.19, 0.27, 0.095) * (0.8 + 0.3 * patches + 0.4 * (grain - 0.5));
  body *= 0.85;
} else if (surface == 7) {
  // Water: deeper in the middle, ripples drawn out along the current.
  float ripple = roadNoise(vec2(across * 5.0, along * 1.3)) * 0.6 + roadNoise(vec2(across * 13.0, along * 3.4)) * 0.4;
  float deep = 1.0 - smoothstep(0.0, 1.0, away / max(halfWidth, 0.1));
  made = mix(vec3(0.17, 0.27, 0.27), vec3(0.045, 0.14, 0.19), deep) + vec3(0.11, 0.14, 0.145) * smoothstep(0.58, 0.85, ripple) * fine;
  body *= 0.94;
} else {
  made = vec3(0.3, 0.24, 0.165) * (0.78 + 0.34 * patches + 0.3 * (grain - 0.5));
  body *= 0.7;
}
if (surface == 0 && vMarks.w > 0.5) {
  float wear = 0.75 + 0.25 * roadNoise(spot * 6.0);
  // Three metres painted, seven bare.
  float rhythm = abs(mod(along, 10.0) - 1.5) - 1.5;
  float dash = clamp(0.5 - rhythm / max(fwidth(along), 1e-4), 0.0, 1.0);
  float white = painted(across, 0.13) * mix(dash, 0.3, smoothstep(1.5, 5.0, pixel)) * step(0.5, vMarks.y);
  if (vMarks.w > 1.5) {
    float side = across < 0.0 ? vMarks.x : vMarks.z;
    white = max(white, painted(away - (halfWidth - 0.28), 0.14) * step(0.5, side));
  }
  made = mix(made, vec3(0.72, 0.72, 0.69), white * wear);
}
diffuseColor = vec4(made, body);
${OVERLAY_MIX}
`

export class RoadLayer {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private spots: Float32Array
  private bridges: Road[]
  /** Per vertex: the bridge it lies on (index in `bridges`), or -1. */
  private onBridge: Int16Array
  private bridgeEnds: Array<[number, number]> = []

  /** `size`: the terrain's, in metres; `overlays`: the terrain's own uniforms, shared. */
  constructor(roads: readonly Road[], size: { width: number; depth: number }, overlays: Record<string, THREE.IUniform>) {
    const spots: number[] = []
    const road: number[] = []
    const marks: number[] = []
    const onBridge: number[] = []
    const index: number[] = []
    this.bridges = roads.filter((r) => r.bridge)
    const painted = roadMarks(roads)
    const joints = roadJoints(roads)
    const vertex = (p: XY, across: number, along: number, half: number, surface: number, mark: readonly number[], bridge: number) => {
      spots.push(p.x, p.y)
      road.push(across, along, half, surface)
      marks.push(mark[0], mark[1], mark[2], mark[3])
      onBridge.push(bridge)
      return spots.length / 2 - 1
    }
    const none = [0, 0, 0, 0]
    const laid = new Set<number>()
    for (const { spec: { rank } } of roads) {
      if (laid.has(rank)) continue
      laid.add(rank)
      for (const { at, radius, road: owner } of joints) {
        if (owner.spec.rank !== rank || (owner.surface !== 'asphalt' && owner.surface !== 'paved')) continue
        const surface = SURFACES[owner.surface]
        const reach = radius + VERGE_M
        const centre = vertex(at, 0, 0, radius, surface, none, -1)
        for (let k = 0; k < RIM; k++) {
          const angle = (k / RIM) * Math.PI * 2
          vertex({ x: at.x + Math.cos(angle) * reach, y: at.y + Math.sin(angle) * reach }, reach, 0, radius, surface, none, -1)
        }
        for (let k = 0; k < RIM; k++) index.push(centre, centre + 1 + ((k + 1) % RIM), centre + 1 + k)
      }
      for (const r of roads) {
        if (r.spec.rank !== rank) continue
        const directions = headings(r.points)
        const lines = painted.get(r)
        const kind = lines ? MARKS[r.spec.marks] : 0
        const bridge = this.bridges.indexOf(r)
        // About a metre between two points across, to follow the ground.
        const columns = Math.max(2, Math.ceil(Math.max(...r.half) * 2 + VERGE_M * 2))
        const first = spots.length / 2
        r.points.forEach((p, i) => {
          const reach = r.half[i] + VERGE_M
          const mark = lines ? [lines.left[i], lines.centre[i], lines.right[i], kind] : none
          for (let c = 0; c <= columns; c++) {
            const across = -reach + (2 * reach * c) / columns
            vertex({ x: p.x - directions[i].y * across, y: p.y + directions[i].x * across }, across, r.along[i], r.half[i], SURFACES[r.surface], mark, bridge)
          }
        })
        for (let i = 0; i + 1 < r.points.length; i++) {
          for (let c = 0; c < columns; c++) {
            const a = first + i * (columns + 1) + c
            const b = a + columns + 1
            // Seen from above.
            index.push(a, a + 1, b, a + 1, b + 1, b)
          }
        }
      }
    }
    this.spots = Float32Array.from(spots)
    this.onBridge = Int16Array.from(onBridge)
    const count = this.onBridge.length
    const positions = new Float32Array(count * 3)
    const uvs = new Float32Array(count * 2)
    for (let i = 0; i < count; i++) {
      const x = spots[i * 2]
      const y = spots[i * 2 + 1]
      positions[i * 3] = x - size.width / 2
      positions[i * 3 + 2] = y - size.depth / 2
      uvs[i * 2] = x / size.width
      uvs[i * 2 + 1] = 1 - y / size.depth
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geometry.setAttribute('road', new THREE.BufferAttribute(Float32Array.from(road), 4))
    geometry.setAttribute('marks', new THREE.BufferAttribute(Float32Array.from(marks), 4))
    geometry.setIndex(index)

    // Laid on the terrain, never hiding anything from it: no depth of its own.
    const material = new THREE.MeshStandardMaterial({
      roughness: 1, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    })
    const uniforms = { ...overlays, uContour: { value: 0 }, uGround: { value: new THREE.Vector2(size.width, size.depth) } }
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', VERTEX_HEAD).replace('#include <begin_vertex>', VERTEX_BODY)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', ROAD_HEAD)
        .replace('#include <map_fragment>', ROAD_BODY)
        .replace('#include <lights_fragment_begin>', SHADED_LIGHTS)
    }
    this.mesh = new THREE.Mesh(geometry, material)
    // Before the water's current, the mist and the leaves.
    this.mesh.renderOrder = -10
    this.mesh.receiveShadow = true
  }

  /** Lay the roads on the ground (`groundAt`: height in the exaggerated group). A bridge runs straight from bank to bank. */
  place(groundAt: (x: number, y: number) => number, exaggeration: number) {
    this.bridgeEnds = this.bridges.map((bridge) => {
      const last = bridge.points.length - 1
      return [groundAt(bridge.points[0].x, bridge.points[0].y), groundAt(bridge.points[last].x, bridge.points[last].y)]
    })
    const { position, road } = this.mesh.geometry.attributes
    const lift = LIFT_M / (exaggeration || 1)
    for (let i = 0; i < this.onBridge.length; i++) {
      const bridge = this.onBridge[i]
      const ground = groundAt(this.spots[i * 2], this.spots[i * 2 + 1])
      position.setY(i, lift + (bridge < 0 ? ground : Math.max(ground, this.deckAlong(bridge, road.getY(i)))))
    }
    position.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
    this.mesh.geometry.computeBoundingSphere()
  }

  /** The height of the bridge over a point, or null away from any. */
  deck(x: number, y: number): number | null {
    for (const [i, bridge] of this.bridges.entries()) {
      const length = bridge.along[bridge.along.length - 1]
      for (let at = 0; at <= length; at += 1) {
        const p = pointAt(bridge, at)
        if (Math.hypot(p.x - x, p.y - y) <= bridge.half[0]) return this.deckAlong(i, at)
      }
    }
    return null
  }

  private deckAlong(bridge: number, at: number): number {
    const [from, to] = this.bridgeEnds[bridge]
    const { along } = this.bridges[bridge]
    return from + ((to - from) * at) / (along[along.length - 1] || 1)
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
