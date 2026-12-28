import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl'
import type { BBox } from '@/types'
import type { SheetPlace } from '@/types/territories'
import { gather, type Far } from '@/territories/change/far'
import { EARTH, distanceToBox, eyeOf, inView, tileMatrix } from '@/territories/maquette/view'
import { WATER_FRAGMENT, WATER_VERTEX } from '@/territories/storm/waterShaders'
import { between, holdsWater, readSheet, wetSquares, type Sheet } from '@/territories/storm/sheet'

/**
 * A storm's water over the maquette, at any moment between two of its hours.
 * The land is cut in relief tiles, finer near the camera; each is drawn with
 * the water surface of the two hours around, and what is under the land is
 * left out (waterShaders.ts). Plain WebGL, like maquette/detailLayer.ts.
 */
export const STORM_LAYER = 'model-storm'

/** The relief tiles the detailed model has (Maquette::GroundTiles::ZOOMS). */
const FIRST = 11
const LAST = 15
/** A tile is cut in four when it is nearer than this many of its sides. */
const CLOSE = 2.6
/** Squares a tile's side is cut in. */
const MESH = 96
const KEPT = 70
const AT_ONCE = 6
/** Hours of water kept on the graphics card, and read ahead. */
const HOURS_KEPT = 8
const AHEAD = 3
const RETRY = 15_000
/** Thin water under this (its square root, tenths) is not drawn. */
const THIN = 9
/** Metres the land may rise or fall from its middle, as drawn. */
const LAND = 700

/**
 * What is shown of it: an hour; the highest it went; the highest it went on
 * the land as it was; that same water, told by where it fell; what the works
 * change to it.
 */
export type WaterView = 'hour' | 'highest' | 'before' | 'origin' | 'change'
/** How the shader draws each; the highest water like an hour's where nothing was worked out to tell it from afar. */
const KIND: Record<WaterView, number> = { hour: 0, highest: 4, before: 3, origin: 2, change: 1 }
/** The sheets that are no hour of this storm. */
const HIGHEST = 'top'
const BEFORE = 'before'
const CHANGE = 'change'

/** `ground`: the detailed model's relief tiles; `sheets`: the address of an hour, its name in {sheet}; `before`: the same of the land as it was, `changes`: what the works change (native/flood/change.c). */
export type WaterOptions = { ground: string; sheets: string; before?: string; changes?: string; place: SheetPlace; hours: number; bbox: BBox; level: number; stretch: () => number }
type Land = { texture: WebGLTexture; used: number }
type Water = { surface: WebGLTexture; film: WebGLTexture; far: WebGLTexture | null; wet: Uint8Array; used: number }
type View = { z: number; x: number; y: number; matrix: number[]; eye: number[]; side: number; away: number }
const UNIFORMS = ['matrix', 'land', 'surfaces', 'films', 'blend', 'window', 'level', 'relief', 'side', 'eye', 'moment', 'kind', 'far'] as const

export class WaterLayer implements CustomLayerInterface {
  readonly id = STORM_LAYER
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const

  private map: MapLibreMap | null = null
  private gl: WebGL2RenderingContext | null = null
  private program: WebGLProgram | null = null
  private at: Partial<Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>> = {}
  private mesh: { array: WebGLVertexArrayObject; buffers: WebGLBuffer[]; count: number } | null = null
  private nothing: WebGLTexture | null = null
  private lands = new Map<string, Land>()
  private waters = new Map<string, Water>()
  /** Read, waiting for the next frame to go to the graphics card. */
  private read = new Map<string, ImageBitmap | Sheet>()
  private asked = new Map<string, AbortController>()
  private missing = new Set<string>()
  private frame = 0
  private moment = 0
  private view: WaterView = 'hour'
  private clock = 0
  /** Told when an hour has come, or is awaited. */
  onWaiting: (waiting: boolean) => void = () => {}
  private waiting = false

  constructor(private options: WaterOptions) {}

  /** The hour shown (12.5: half way between two), or another view of the water. */
  show(moment: number, view: WaterView = 'hour') {
    this.moment = moment
    this.view = view
    this.map?.triggerRepaint()
  }

  /** Moves the water's skin: seconds. */
  tick(clock: number) { this.clock = clock }

  /** Whether the hours around the moment are there. */
  get ready() { return this.around().names.every((name) => !name || this.waters.has(name)) }
  /** Whether everything the present view needs is there (for captures). */
  get settled() { return this.asked.size === 0 && this.read.size === 0 && this.ready }

  /** The two sheets the water is read from, and the one that tells more about it. */
  private around(): { names: [string, string, string?]; blend: number } {
    // Without what tells it from afar, the highest water is drawn as an hour's.
    const more = this.options.changes && !this.missing.has(CHANGE) ? CHANGE : undefined
    switch (this.view) {
      case 'highest': return { names: [HIGHEST, HIGHEST, more], blend: 0 }
      case 'before': return { names: [BEFORE, BEFORE, more], blend: 0 }
      case 'origin': return { names: [BEFORE, BEFORE, CHANGE], blend: 0 }
      case 'change': return { names: [BEFORE, HIGHEST, CHANGE], blend: 0 }
    }
    const [from, to, blend] = between(this.moment, this.options.hours)
    return { names: [String(from), String(to)], blend }
  }

  private address(name: string): string {
    const { sheets, before = sheets, changes = '' } = this.options
    return name === CHANGE ? changes : name === BEFORE ? before.replace('{sheet}', HIGHEST) : sheets.replace('{sheet}', name)
  }

  onAdd(map: MapLibreMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext
    this.map = map
    this.gl = gl
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, WATER_VERTEX], [gl.FRAGMENT_SHADER, WATER_FRAGMENT]] as const) {
      const shader = gl.createShader(type) as WebGLShader
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader')
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Program')
    this.program = program
    this.at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]))
  }

  onRemove() {
    for (const request of this.asked.values()) request.abort()
    const { gl } = this
    if (gl) {
      for (const { texture } of this.lands.values()) gl.deleteTexture(texture)
      for (const water of this.waters.values()) this.drain(water)
      if (this.mesh) {
        gl.deleteVertexArray(this.mesh.array)
        for (const buffer of this.mesh.buffers) gl.deleteBuffer(buffer)
      }
      if (this.program) gl.deleteProgram(this.program)
      if (this.nothing) gl.deleteTexture(this.nothing)
    }
    this.nothing = null
    this.lands.clear()
    this.waters.clear()
    this.read.clear()
    this.asked.clear()
    this.gl = null
    this.map = null
  }

  render(context: WebGLRenderingContext | WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const { gl, map, program, at, options } = this
    if (!gl || !map || !program || context !== gl) return
    this.frame++
    this.load()
    const { names, blend } = this.around()
    this.askWater(names)
    const [first, second] = names.map((name) => name && this.waters.get(name))
    const more = names[2] ? this.waters.get(names[2]) : undefined
    const waiting = !first || !second || (names[2] != null && !more)
    if (waiting !== this.waiting) this.onWaiting((this.waiting = waiting))
    if (!first || !second || waiting) return
    first.used = second.used = this.frame
    if (more) more.used = this.frame

    const relief = options.stretch()
    const main = input.defaultProjectionData.mainMatrix as unknown as ArrayLike<number>
    const metre = 1 / (EARTH * Math.cos((map.getCenter().lat * Math.PI) / 180))
    const eye = eyeOf(tileMatrix(main, 0, 0, metre, metre))
    const wanted: View[] = []
    const views = this.cut(main, metre, eye, wanted, (view) => {
      const box = this.box(view.z, view.x, view.y)
      return [first, second].some(({ wet }) => holdsWater(wet, options.place.cols, options.place.rows, box))
    })
    this.askLand(wanted)

    this.mesh ??= this.lay(gl)
    gl.useProgram(program)
    gl.bindVertexArray(this.mesh.array)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(false)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.STENCIL_TEST)
    gl.enable(gl.BLEND)
    gl.blendEquation(gl.FUNC_ADD)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const bound: [WebGLTexture, number][] = [[first.surface, 1], [second.surface, 2], [(more ?? first).film, 3], [second.film, 4]]
    for (const [texture, unit] of bound) {
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, texture)
    }
    // Bound even when it is not read: a texture that is not there would be of another kind than the shader's.
    this.nothing ??= this.pile(gl, { cols: 1, rows: 1, squares: new Uint8Array(8) })
    gl.activeTexture(gl.TEXTURE0 + 5)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, more?.far ?? this.nothing)
    gl.uniform1i(at.far!, 5)
    gl.uniform1i(at.land!, 0)
    gl.uniform1iv(at.surfaces!, [1, 2])
    gl.uniform1iv(at.films!, [3, 4])
    gl.uniform1f(at.blend!, blend)
    gl.uniform1i(at.kind!, more ? KIND[this.view] : 0)
    gl.uniform1f(at.level!, options.level)
    gl.uniform1f(at.relief!, relief)
    gl.uniform1f(at.moment!, this.clock)
    gl.activeTexture(gl.TEXTURE0)
    for (const { z, x, y, matrix, eye: own, side } of views) {
      const land = this.lands.get(`${z}/${x}/${y}`)
      if (!land) continue
      land.used = this.frame
      const [x0, y0, x1, y1] = this.box(z, x, y)
      gl.bindTexture(gl.TEXTURE_2D, land.texture)
      gl.uniformMatrix4fv(at.matrix!, false, matrix)
      gl.uniform3f(at.eye!, own[0], own[1], own[2])
      gl.uniform1f(at.side!, side)
      gl.uniform4f(at.window!, x0, y0, x1 - x0, y1 - y0)
      gl.drawElements(gl.TRIANGLES, this.mesh.count, gl.UNSIGNED_SHORT, 0)
    }
    gl.bindVertexArray(null)
    gl.depthMask(true)
    this.forget()
  }

  /** A tile's box on the water's grid, in points. */
  private box(z: number, x: number, y: number): [number, number, number, number] {
    const { place } = this.options
    const size = 1 / 2 ** z
    const [u, v] = [place.cols / place.width, place.rows / place.height]
    return [(x * size - place.x) * u, (y * size - place.y) * v, ((x + 1) * size - place.x) * u, ((y + 1) * size - place.y) * v]
  }

  /** The relief tiles to draw: the finest that are there, `wanted` those still to read, nearest first. */
  private cut(main: ArrayLike<number>, metre: number, eye: number[], wanted: View[], wet: (view: View) => boolean): View[] {
    const [w, s, e, n] = this.options.bbox
    const column = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z)
    const row = (lat: number, z: number) => {
      const sin = Math.sin((lat * Math.PI) / 180)
      return Math.floor((0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * 2 ** z)
    }
    const look = (z: number, x: number, y: number): View | null => {
      if (x < column(w, z) || x > column(e, z) || y < row(n, z) || y > row(s, z) || this.missing.has(`${z}/${x}/${y}`)) return null
      const size = 1 / 2 ** z
      const side = size / metre
      const matrix = tileMatrix(main, x * size, y * size, size, metre)
      if (!inView(matrix, [0, 0, -LAND], [1, 1, LAND])) return null
      const own = [eye[0] - x * side, eye[1] - y * side, eye[2]]
      const view = { z, x, y, matrix, eye: own, side, away: distanceToBox(own, [0, 0, -LAND], [side, side, LAND]) }
      return wet(view) ? view : null
    }
    const has = ({ z, x, y }: View) => this.lands.has(`${z}/${x}/${y}`)
    const pick = (view: View): View[] => {
      if (view.z < LAST && view.away < CLOSE * view.side) {
        const parts = [0, 1, 2, 3].map((k) => look(view.z + 1, view.x * 2 + (k & 1), view.y * 2 + (k >> 1))).filter((part) => part !== null)
        wanted.push(...parts.filter((part) => !has(part)))
        // Until its four parts are there, it stands for them.
        if (parts.every((part) => has(part) || part.z < LAST && !has(view))) return parts.flatMap(pick)
      }
      if (!has(view)) wanted.push(view)
      return [view]
    }
    const views: View[] = []
    for (let y = row(n, FIRST); y <= row(s, FIRST); y++) for (let x = column(w, FIRST); x <= column(e, FIRST); x++) {
      const view = look(FIRST, x, y)
      if (view) views.push(...pick(view))
    }
    wanted.sort((a, b) => a.away - b.away || b.z - a.z)
    return views
  }

  private askLand(wanted: View[]) {
    for (const { z, x, y } of wanted) {
      const key = `${z}/${x}/${y}`
      if (this.asked.size >= AT_ONCE) return
      if (this.asked.has(key) || this.read.has(key) || this.missing.has(key)) continue
      this.ask(key, async (signal) => {
        const response = await fetch(this.options.ground.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)), { signal })
        if (response.status === 204) return null
        if (!response.ok) throw new Error(`Relief ${response.status}`)
        return createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
      })
    }
  }

  private askWater(names: (string | undefined)[]) {
    const last = Number(names[1])
    const next = Number.isNaN(last) ? [] : Array.from({ length: AHEAD }, (_, k) => last + 1 + k).filter((hour) => hour < this.options.hours).map(String)
    for (const name of [...names, ...next]) {
      if (!name || this.waters.has(name) || this.asked.has(name) || this.read.has(name) || this.missing.has(name)) continue
      this.ask(name, async (signal) => {
        const response = await fetch(this.address(name), { signal })
        if (!response.ok || response.status === 204) throw new Error(`Storm sheet ${response.status}`)
        const bytes = await response.arrayBuffer()
        return { ...readSheet(bytes, this.options.place), ...(name === CHANGE ? { far: gather(bytes, this.options.place) } : {}) }
      })
    }
  }

  private ask(key: string, read: (signal: AbortSignal) => Promise<ImageBitmap | Sheet | null>) {
    const request = new AbortController()
    this.asked.set(key, request)
    read(request.signal)
      .then((found) => {
        if (request.signal.aborted) return
        if (found) this.read.set(key, found)
        else this.missing.add(key)
      })
      .catch((error: unknown) => {
        if (request.signal.aborted) return
        console.warn('Storm', key, error)
        // Not at every frame, but a connection comes back.
        this.missing.add(key)
        setTimeout(() => { this.missing.delete(key); this.map?.triggerRepaint() }, RETRY)
      })
      .finally(() => {
        this.asked.delete(key)
        this.map?.triggerRepaint()
      })
  }

  /** What has been read goes to the graphics card, inside a frame: the map then expects its state changed. */
  private load() {
    const gl = this.gl as WebGL2RenderingContext
    if (!this.read.size) return
    gl.activeTexture(gl.TEXTURE0)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    const texture = (filter: number) => {
      const made = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, made)
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value)
      return made
    }
    for (const [key, found] of this.read) {
      if ('surface' in found) {
        const { cols, rows } = this.options.place
        const surface = texture(gl.NEAREST)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, cols, rows, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, found.surface as Uint16Array<ArrayBuffer>)
        const film = texture(gl.LINEAR)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, cols, rows, 0, gl.RED, gl.UNSIGNED_BYTE, found.film as Uint8Array<ArrayBuffer>)
        this.waters.set(key, { surface, film, far: found.far ? this.pile(gl, found.far) : null, wet: wetSquares(found, cols, rows, THIN), used: this.frame })
      } else {
        const land = texture(gl.NEAREST)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, found)
        found.close()
        this.lands.set(key, { texture: land, used: this.frame })
      }
    }
    this.read.clear()
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
  }

  /** Lets go of what has not been drawn for longest. */
  private forget() {
    const oldest = <T extends { used: number }>(kept: Map<string, T>, room: number) => {
      if (kept.size <= room) return null
      const [key, one] = [...kept].reduce((a, b) => (b[1].used < a[1].used ? b : a))
      if (one.used === this.frame) return null
      kept.delete(key)
      return one
    }
    const land = oldest(this.lands, KEPT)
    if (land) this.gl?.deleteTexture(land.texture)
    const water = oldest(this.waters, HOURS_KEPT)
    if (water) this.drain(water)
  }

  private drain({ surface, film, far }: Water) {
    for (const texture of [surface, film, far]) if (texture) this.gl?.deleteTexture(texture)
  }

  /** The two planes of change/far.ts, one over the other. */
  private pile(gl: WebGL2RenderingContext, { cols, rows, squares }: Far): WebGLTexture {
    const made = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, made)
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, name, value)
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, cols, rows, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, squares as Uint8Array<ArrayBuffer>)
    return made
  }

  /** A square of the land, cut in MESH × MESH, shared by all the tiles. */
  private lay(gl: WebGL2RenderingContext) {
    const side = MESH + 1
    const corners = new Float32Array(side * side * 2)
    for (let y = 0, i = 0; y < side; y++) for (let x = 0; x < side; x++) { corners[i++] = x / MESH; corners[i++] = y / MESH }
    const order = new Uint16Array(MESH * MESH * 6)
    for (let y = 0, i = 0; y < MESH; y++) for (let x = 0; x < MESH; x++, i += 6) {
      const a = y * side + x
      order.set([a, a + 1, a + side, a + 1, a + side + 1, a + side], i)
    }
    const array = gl.createVertexArray()
    gl.bindVertexArray(array)
    const [points, triangles] = [gl.createBuffer(), gl.createBuffer()]
    gl.bindBuffer(gl.ARRAY_BUFFER, points)
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triangles)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW)
    return { array, buffers: [points, triangles], count: order.length }
  }
}
