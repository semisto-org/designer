// The plants as the sun sees them: what the shadow map is drawn from. The eye
// has its own choice of models (livingPlants.ts), made again as it moves; the
// sun does not move with the eye, so its choice only follows the plants, the
// year and the month, and a shadow map once drawn stays right wherever one
// looks from.
//
// Every model is kept on one shelf, a texture its vertices are read from, so
// that all the plants of a garden, whatever their species, are cast in a
// handful of draws instead of one per model. A model with fewer vertices than
// the others of its draw folds the rest onto its first point, where they cover
// nothing. Two lands seen side by side (relief/ideas) share the shelf.

import * as THREE from 'three'

/** Texels across the shelf, two per vertex: a vertex never straddles two rows. */
const WIDTH = 2048
const PER_VERTEX = 2
const PER_ROW = WIDTH / PER_VERTEX
/** Vertices the shelf holds at first, and at the most (32 bytes each). */
const ROOM = 65_536
const MOST_ROOM = 524_288
/** Draws the plants are cast in: few enough to cost nothing, enough not to fold many vertices. */
const DRAWS = 4

/** Parts of a model that the seasons leave alone: a plain shape, seen from inside only (closed), or from both sides. */
const CLOSED = 6
const OPEN = 7

/** A model as it goes on the shelf: `info` as in livingModels.ts; a plain shape has only its points. */
export type SunModel = {
  position: ArrayLike<number>
  index: ArrayLike<number> | null
  uv?: ArrayLike<number>
  anchor?: ArrayLike<number>
  info?: ArrayLike<number>
  /** A plain shape whose inside shows (a weeping skirt). */
  open?: boolean
}
type Place = { first: number; count: number; box: THREE.Box3 }

/** One vertex after the other, in the order the triangles are drawn, as the 32-bit words the shader reads. */
export function shelve(model: SunModel, words: Uint32Array, first: number): number {
  const floats = new Float32Array(words.buffer, words.byteOffset, words.length)
  const { position, index, uv, anchor, info } = model
  const count = index ? index.length : position.length / 3
  for (let k = 0; k < count; k++) {
    const v = index ? index[k] : k
    const at = (first + k) * PER_VERTEX * 4
    for (let axis = 0; axis < 3; axis++) {
      floats[at + axis] = position[v * 3 + axis]
      floats[at + 4 + axis] = (anchor ?? position)[v * 3 + axis]
    }
    words[at + 3] = uv ? uv[v * 2] | (uv[v * 2 + 1] << 16) : 0
    words[at + 7] = info ? info[v * 4] | (info[v * 4 + 1] << 8) : model.open ? OPEN : CLOSED
  }
  return count
}

export class SunShelf {
  /** Read by the shader through this one object: a larger shelf takes the place of the first. */
  readonly texture: { value: THREE.DataTexture }
  /** Grows each time the shelf is emptied: what was read from it must be laid again. */
  round = 0
  private places = new Map<string, Place>()
  private filled = 0
  private words: Uint32Array<ArrayBuffer>
  private room: number
  private readonly most: number

  constructor(room = ROOM, most = MOST_ROOM) {
    this.room = room
    this.most = most
    this.words = new Uint32Array(room * PER_VERTEX * 4)
    this.texture = { value: sheetOf(this.words) }
  }

  get(key: string): Place | undefined {
    return this.places.get(key)
  }

  /** Sets a model on the shelf; false when there is no room left for it. */
  put(key: string, model: SunModel): boolean {
    if (this.places.has(key)) return true
    const count = model.index ? model.index.length : model.position.length / 3
    if (this.filled + count > this.room && !this.widen(this.filled + count)) return false
    const first = this.filled
    shelve(model, this.words, first)
    const box = new THREE.Box3().setFromArray(model.position as number[])
    this.places.set(key, { first, count, box })
    this.filled += count
    const { value: texture } = this.texture
    // Once the sheet is on the GPU, only the rows the model takes follow: three.js wants a range per row.
    if (texture.userData.sent) for (let from = first; from < this.filled;) {
      const to = Math.min(this.filled, (Math.floor(from / PER_ROW) + 1) * PER_ROW)
      texture.addUpdateRange(from * PER_VERTEX * 4, (to - from) * PER_VERTEX * 4)
      from = to
    }
    texture.needsUpdate = true
    return true
  }

  /** Every model leaves: those still wanted are set again. */
  clear() {
    this.places.clear()
    this.filled = 0
    this.round++
  }

  private widen(needed: number): boolean {
    let room = this.room
    while (room < needed) room *= 2
    if (room > this.most) return false
    const words = new Uint32Array(room * PER_VERTEX * 4)
    words.set(this.words)
    this.room = room
    this.words = words
    this.texture.value.dispose()
    this.texture.value = sheetOf(words)
    return true
  }

  dispose() {
    this.texture.value.dispose()
    this.places.clear()
  }
}

function sheetOf(words: Uint32Array<ArrayBuffer>): THREE.DataTexture {
  const sheet = new THREE.DataTexture(words, WIDTH, words.length / 4 / WIDTH, THREE.RGBAIntegerFormat, THREE.UnsignedIntType)
  sheet.internalFormat = 'RGBA32UI'
  sheet.needsUpdate = true
  sheet.onUpdate = () => { sheet.userData.sent = true }
  return sheet
}

/**
 * How many vertices each draw gives to all of its models, in at most `draws`
 * draws, so that the fewest are folded: `counts` lists the vertices of each
 * plant to cast. From the lightest draw to the heaviest.
 */
export function drawsOf(counts: readonly number[], draws = DRAWS): number[] {
  const plants = new Map<number, number>()
  for (const count of counts) plants.set(count, (plants.get(count) ?? 0) + 1)
  const sizes = [...plants.keys()].sort((a, b) => a - b)
  const upTo = [0]
  for (const size of sizes) upTo.push(upTo[upTo.length - 1] + plants.get(size)!)
  // Vertices sent for the sizes before `end` in `k` draws, and where the last of them starts.
  let cost: number[] = [0, ...sizes.map((size, i) => size * upTo[i + 1])]
  const starts: number[][] = [sizes.map(() => 0)]
  for (let k = 1; k < Math.min(draws, sizes.length); k++) {
    const next = [...cost]
    const cut = [...starts[k - 1]].fill(-1)
    for (let end = 1; end <= sizes.length; end++) for (let start = 1; start < end; start++) {
      const sent = cost[start] + sizes[end - 1] * (upTo[end] - upTo[start])
      if (sent < next[end]) { next[end] = sent; cut[end - 1] = start }
    }
    cost = next
    starts.push(cut)
  }
  const tops: number[] = []
  let end = sizes.length
  for (let k = starts.length - 1; end > 0 && k >= 0; k--) {
    const start = starts[k][end - 1]
    if (start < 0) continue
    tops.unshift(sizes[end - 1])
    end = start
  }
  return tops
}

type Draw = { mesh: THREE.InstancedMesh; capacity: number }

export class SunCasters {
  /** Shown while the shadow map is drawn, and only then. */
  group = new THREE.Group()
  /** The space the plants take, for the light to wrap. */
  box = new THREE.Box3()
  private draws: Draw[] = []
  private wanted: { place: Place; matrix: THREE.Matrix4; season: readonly number[] }[] = []
  private depth: THREE.MeshDepthMaterial
  private round = -1
  readonly shelf: SunShelf
  private readonly material: THREE.Material

  constructor(shelf: SunShelf, material: THREE.Material & { map: THREE.Texture | null }) {
    this.shelf = shelf
    this.material = material
    this.group.visible = false
    this.depth = sunMaterial(shelf, material.map)
  }

  /** Whether what was laid can still be read on the shelf. */
  get fresh(): boolean { return this.round === this.shelf.round }

  /** Starts again: the plants follow one by one (`add`), then `lay`. */
  begin() {
    this.wanted.length = 0
    this.box.makeEmpty()
  }

  /** One plant (or one shape of it): false when its model is not on the shelf. */
  add(key: string, matrix: THREE.Matrix4, season: readonly number[]): boolean {
    const place = this.shelf.get(key)
    if (!place) return false
    this.wanted.push({ place, matrix: matrix.clone(), season })
    this.box.union(ONE_BOX.copy(place.box).applyMatrix4(matrix))
    return true
  }

  lay() {
    this.round = this.shelf.round
    const tops = drawsOf(this.wanted.map(({ place }) => place.count))
    const crowds = tops.map(() => [] as typeof this.wanted)
    for (const one of this.wanted) crowds[tops.findIndex((top) => one.place.count <= top)].push(one)
    crowds.forEach((crowd, k) => {
      const draw = this.drawOf(k, crowd.length)
      const { mesh } = draw
      const model = mesh.geometry.getAttribute('aModel') as THREE.InstancedBufferAttribute
      const season = mesh.geometry.getAttribute('aSeason') as THREE.InstancedBufferAttribute
      crowd.forEach(({ place, matrix, season: worn }, slot) => {
        mesh.setMatrixAt(slot, matrix)
        model.setXY(slot, place.first, place.count)
        season.setXYZ(slot, worn[0], worn[1], worn[2])
      })
      mesh.count = crowd.length
      mesh.geometry.setDrawRange(0, tops[k])
      for (const buffer of [mesh.instanceMatrix, model, season]) buffer.needsUpdate = true
    })
    this.draws.forEach(({ mesh }, k) => { mesh.visible = k < crowds.length && crowds[k].length > 0 })
    this.wanted.length = 0
  }

  private drawOf(k: number, count: number): Draw {
    const known = this.draws[k]
    if (known && known.capacity >= count) return known
    if (known) this.drop(known)
    const capacity = Math.max(16, Math.ceil(count * 1.5))
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('aModel', new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage))
    geometry.setAttribute('aSeason', new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage))
    const mesh = new THREE.InstancedMesh(geometry, this.material, capacity)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.customDepthMaterial = this.depth
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.userData.sun = true
    this.group.add(mesh)
    return (this.draws[k] = { mesh, capacity })
  }

  private drop({ mesh }: Draw) {
    this.group.remove(mesh)
    mesh.geometry.dispose()
    mesh.dispose()
  }

  dispose() {
    this.group.removeFromParent()
    for (const draw of this.draws) this.drop(draw)
    this.draws = []
    this.depth.dispose()
  }
}
const ONE_BOX = new THREE.Box3()

/** What the sun sees: the vertices come from the shelf, the leaves open and fall as in livingPlants.ts. */
function sunMaterial(shelf: SunShelf, map: THREE.Texture | null): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.shelf = shelf.texture
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform highp usampler2D shelf;
        attribute vec2 aModel;
        attribute vec3 aSeason;
        flat varying float vPlain;`)
      .replace('#include <begin_vertex>', `
        int vertex = gl_VertexID < int(aModel.y) ? gl_VertexID : 0;
        int texel = (int(aModel.x) + vertex) * ${PER_VERTEX};
        ivec2 spot = ivec2(texel % ${WIDTH}, texel / ${WIDTH});
        uvec4 first = texelFetch(shelf, spot, 0);
        uvec4 second = texelFetch(shelf, spot + ivec2(1, 0), 0);
        vec3 anchor = uintBitsToFloat(second.xyz);
        vMapUv = vec2(float(first.w & 65535u), float(first.w >> 16u)) / 65535.0;
        float part = float(second.w & 255u);
        float share = 1.0;
        if (part < 0.5) share = aSeason.x;
        else if (part < 1.5) share = aSeason.y;
        else if (part < 2.5) share = aSeason.z;
        else if (part < 3.5) share = clamp(1.25 - aSeason.x * 2.4, 0.0, 1.0);
        else if (part > 4.5 && part < 5.5) share = aSeason.x;
        vPlain = part < 5.5 ? 0.0 : part;
        float order = float((second.w >> 8u) & 255u) / 255.0 * 0.72;
        float open = share >= 0.999 ? 1.0 : smoothstep(order, order + 0.28, share);
        vec3 transformed = anchor + (uintBitsToFloat(first.xyz) - anchor) * open;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nflat varying float vPlain;')
      // A closed shape is cast by its far side, so that it never shades the face turned to the sun.
      .replace('#include <alphatest_fragment>', `
        if (vPlain > 5.5) { if (vPlain < 6.5 && gl_FrontFacing) discard; }
        else if (diffuseColor.a < alphaTest) discard;`)
  }
  material.customProgramCacheKey = () => 'sun-casters'
  return material
}
