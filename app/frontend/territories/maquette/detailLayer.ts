import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl'
import type { BBox } from '@/types'
import { gradePhoto, gradeRoof } from '@/territories/modelView'
import { CORNER_BYTES, crown, type Mesh } from '@/territories/maquette/crowns'
import { BUILDING_FRAGMENT, BUILDING_VERTEX, TREE_FRAGMENT, TREE_VERTEX } from '@/territories/maquette/shaders'
import { BUILDING_BYTES, BUILDING_FLOATS, DETAIL_ZOOM, TREE_BYTES, TREE_FLOATS, readBuildings, readTrees } from '@/territories/maquette/tileFiles'
import { EARTH, distanceToBox, eyeOf, inView, tileMatrix } from '@/territories/maquette/view'

/**
 * The houses and trees of the maquette, drawn in the map's own 3D scene:
 * the relief hides them and they hide it. Tiles are fetched as the camera
 * comes near; farther than REACH, the photo alone tells them (a house is
 * then smaller than a few pixels).
 *
 * Plain WebGL rather than three.js: two programs, no scene to keep in step
 * with the map's, and nothing more to download on a slow connection.
 */
export const DETAIL_LAYER = 'model-detail'

/** From where to where volumes sink into the photo, metres from the eye. */
const REACH = { buildings: [7000, 8500], trees: [6500, 8000] } as const
/** Cells of trees per tile side. */
const CELLS = 6
/** Under these distances (metres), a crown has sprays of leaves, then fewer and larger ones, then none: 80 triangles, then 20; beyond, 8. */
const CROWNS = [380, 1000, 1700, 3000]
/** On a dense screen a crown covers more pixels: its leaves show from farther. */
const DENSE = 1.5
/** Tiles kept once read. */
const KEPT = 80
const AT_ONCE = 6
/** How long a tile that failed waits before it is asked again. */
const RETRY = 20_000
/** How far the land may rise or fall from its middle, as drawn (metres), before a tile is read. */
const LAND = 500

/** `tiles` with no {kind} hold trees alone. `level`: taken off every height, like the relief's (modelGround.ts); `stretch`: how much taller the land and what stands on it are drawn now. */
type Options = { id?: string; tiles: string; bbox: BBox; level: number; stretch: () => { relief: number; volume: number } }
type Drawn = { array: WebGLVertexArrayObject; count: number; water: number; low: number[]; high: number[] }
type Cell = { arrays: WebGLVertexArrayObject[]; count: number; low: number[]; high: number[] }
type Tile = { x: number; y: number; used: number; buildings: Drawn | null; trees: Cell[]; buffers: WebGLBuffer[] }
type Program = { program: WebGLProgram; at: Record<string, WebGLUniformLocation | null> }

const UNIFORMS = ['matrix', 'side', 'level', 'relief', 'volume', 'eye', 'reach', 'quiet', 'age']

export class DetailLayer implements CustomLayerInterface {
  readonly id: string
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const

  private map: MapLibreMap | null = null
  private gl: WebGL2RenderingContext | null = null
  private buildings: Program | null = null
  private trees: Program | null = null
  private crowns: { corners: WebGLBuffer; order: WebGLBuffer; count: number }[] = []
  private tiles = new Map<string, Tile>()
  private asked = new Map<string, AbortController>()
  private missing = new Set<string>()
  private frame = 0

  private quiet = 0
  private age = 0

  constructor(private options: Options) { this.id = options.id ?? DETAIL_LAYER }

  /** Takes the colours towards paper, 0 to 1. */
  hush(quiet: number) {
    this.quiet = quiet
    this.map?.triggerRepaint()
  }

  /** Shows the trees so many years after they were planted; 0: at the size they are given. */
  grow(age: number) {
    this.age = age
    this.map?.triggerRepaint()
  }

  onAdd(map: MapLibreMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext
    this.map = map
    this.gl = gl
    this.buildings = compile(gl, BUILDING_VERTEX, BUILDING_FRAGMENT)
    this.trees = compile(gl, TREE_VERTEX, TREE_FRAGMENT)
    this.crowns = [crown(1, true, 70), crown(0, true, 26), crown(1, false), crown(0, false), crown(-1, false)].map((mesh) => this.upload(mesh))
  }

  onRemove() {
    for (const request of this.asked.values()) request.abort()
    this.asked.clear()
    for (const tile of this.tiles.values()) this.free(tile)
    this.tiles.clear()
    const { gl } = this
    if (!gl) return
    for (const { corners, order } of this.crowns) {
      gl.deleteBuffer(corners)
      gl.deleteBuffer(order)
    }
    for (const made of [this.buildings, this.trees]) if (made) gl.deleteProgram(made.program)
    this.gl = null
    this.map = null
  }

  /** Whether everything the present view needs is there (for captures). */
  get settled() { return this.asked.size === 0 }

  render(context: WebGLRenderingContext | WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const { gl, map } = this
    if (!gl || !map || context !== gl) return
    this.frame++
    const { level } = this.options
    const { relief, volume } = this.options.stretch()
    const main = input.defaultProjectionData.mainMatrix as unknown as ArrayLike<number>
    const latitude = map.getCenter().lat
    const metre = 1 / (EARTH * Math.cos((latitude * Math.PI) / 180))
    const size = 1 / 2 ** DETAIL_ZOOM
    const side = size / metre
    const eye = eyeOf(tileMatrix(main, 0, 0, metre, metre))
    const views = this.near(eye, side).map(([x, y, away]) => {
      const matrix = tileMatrix(main, x * size, y * size, size, metre)
      const own = [eye[0] - x * side, eye[1] - y * side, eye[2]]
      return { x, y, away, matrix, own, tile: this.tiles.get(`${x}/${y}`) }
    })
    this.ask(views.filter((view) => !view.tile))

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    const start = ({ program, at }: Program, reach: readonly number[]) => {
      gl.useProgram(program)
      gl.uniform1f(at.side, side)
      gl.uniform1f(at.level, level)
      gl.uniform1f(at.relief, relief)
      gl.uniform1f(at.volume, volume)
      gl.uniform2f(at.reach, reach[0], reach[1])
      gl.uniform1f(at.quiet, this.quiet)
      gl.uniform1f(at.age, this.age)
    }
    const { buildings, trees } = this
    if (!buildings || !trees) return
    // Heights as drawn: the ground on the relief, and what stands on it.
    const box = ({ low, high }: { low: number[]; high: number[] }) => [
      [low[0], low[1], (low[2] - level) * relief - 10], [high[0], high[1], (low[2] - level) * relief + (high[2] - low[2]) * Math.max(relief, volume) + 10],
    ]
    gl.disable(gl.CULL_FACE)
    start(buildings, REACH.buildings)
    for (const { tile, matrix, own } of views) {
      if (!tile) continue
      tile.used = this.frame
      if (!tile.buildings) continue
      const [low, high] = box(tile.buildings)
      if (!inView(matrix, low, high)) continue
      gl.uniformMatrix4fv(buildings.at.matrix, false, matrix)
      gl.uniform3f(buildings.at.eye, own[0], own[1], own[2])
      gl.bindVertexArray(tile.buildings.array)
      gl.drawArrays(gl.TRIANGLES, 0, tile.buildings.count)
      if (!tile.buildings.water) continue
      // Water lies in the relief's own surface: it is drawn over it.
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(-4, -16)
      gl.drawArrays(gl.TRIANGLES, tile.buildings.count, tile.buildings.water)
      gl.disable(gl.POLYGON_OFFSET_FILL)
    }
    gl.enable(gl.CULL_FACE)
    gl.cullFace(gl.BACK)
    // South runs down the tile, which turns the crowns' triangles over; a
    // spray of leaves has both its sides (crowns.ts).
    gl.frontFace(gl.CW)
    start(trees, REACH.trees)
    const dense = window.devicePixelRatio > 1.4 ? DENSE : 1
    for (const { tile, matrix, own } of views) {
      if (!tile?.trees.length) continue
      gl.uniformMatrix4fv(trees.at.matrix, false, matrix)
      gl.uniform3f(trees.at.eye, own[0], own[1], own[2])
      for (const cell of tile.trees) {
        const [low, high] = box(cell)
        const away = distanceToBox(own, [low[0] * side, low[1] * side, low[2]], [high[0] * side, high[1] * side, high[2]])
        if (away > REACH.trees[1] || !inView(matrix, low, high)) continue
        const level = CROWNS.filter((limit) => away >= limit * dense).length
        gl.bindVertexArray(cell.arrays[level])
        gl.drawElementsInstanced(gl.TRIANGLES, this.crowns[level].count, gl.UNSIGNED_SHORT, 0, cell.count)
      }
    }
    gl.bindVertexArray(null)
    gl.frontFace(gl.CCW)
    gl.disable(gl.CULL_FACE)
    this.forget()
  }

  /** The tiles of the commune within reach of the eye, nearest first. */
  private near(eye: number[], side: number): [number, number, number][] {
    const reach = Math.max(REACH.buildings[1], REACH.trees[1])
    const [w, s, e, n] = this.options.bbox
    const world = 2 ** DETAIL_ZOOM
    const column = (lng: number) => Math.floor(((lng + 180) / 360) * world)
    const row = (lat: number) => {
      const sin = Math.sin((lat * Math.PI) / 180)
      return Math.floor((0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * world)
    }
    const found: [number, number, number][] = []
    for (let y = Math.max(row(n), Math.floor((eye[1] - reach) / side)); y <= Math.min(row(s), Math.floor((eye[1] + reach) / side)); y++) {
      for (let x = Math.max(column(w), Math.floor((eye[0] - reach) / side)); x <= Math.min(column(e), Math.floor((eye[0] + reach) / side)); x++) {
        const away = distanceToBox(eye, [x * side, y * side, -LAND], [(x + 1) * side, (y + 1) * side, LAND])
        if (away < reach) found.push([x, y, away])
      }
    }
    return found.sort((a, b) => a[2] - b[2])
  }

  private ask(wanted: { x: number; y: number; matrix: number[] }[]) {
    const needed = new Set(wanted.map(({ x, y }) => `${x}/${y}`))
    for (const [key, request] of this.asked) if (!needed.has(key)) request.abort()
    // What is behind the camera waits.
    const seen = wanted.filter(({ matrix }) => inView(matrix, [0, 0, -LAND], [1, 1, LAND]))
    for (const { x, y } of seen) {
      const key = `${x}/${y}`
      if (this.asked.size >= AT_ONCE) break
      if (this.asked.has(key) || this.missing.has(key)) continue
      const request = new AbortController()
      this.asked.set(key, request)
      this.read(x, y, request.signal)
        .catch((error: unknown) => {
          if (request.signal.aborted) return
          console.warn('Maquette tile', key, error)
          // Not at every frame, but a connection comes back.
          this.missing.add(key)
          setTimeout(() => { this.missing.delete(key); this.map?.triggerRepaint() }, RETRY)
        })
        .finally(() => {
          this.asked.delete(key)
          this.map?.triggerRepaint()
        })
    }
  }

  private async read(x: number, y: number, signal: AbortSignal) {
    const alone = !this.options.tiles.includes('{kind}')
    const load = async (kind: string) => {
      if (alone && kind !== 'trees') return null
      const response = await fetch(this.options.tiles.replace('{kind}', kind).replace('{z}', String(DETAIL_ZOOM)).replace('{x}', String(x)).replace('{y}', String(y)), { signal })
      if (response.status === 204) return null
      if (!response.ok) throw new Error(`Maquette tile ${response.status}`)
      return response.arrayBuffer()
    }
    const [walls, crowns] = await Promise.all([load('buildings'), load('trees')])
    const { gl } = this
    if (!gl || signal.aborted) return
    const latitude = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** DETAIL_ZOOM)))
    const metres = (EARTH * Math.cos(latitude)) / 2 ** DETAIL_ZOOM
    const tile: Tile = { x, y, used: this.frame, buildings: null, trees: [], buffers: [] }
    if (walls) {
      const { vertices, count, water, lowest, highest } = readBuildings(walls, metres, gradeRoof)
      const buffer = this.fill(gl.ARRAY_BUFFER, vertices)
      tile.buffers.push(buffer)
      const array = this.array(() => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        attribute(gl, 0, 4, gl.FLOAT, BUILDING_BYTES, 0)
        attribute(gl, 1, 4, gl.FLOAT, BUILDING_BYTES, 16)
        attribute(gl, 2, 3, gl.BYTE, BUILDING_BYTES, BUILDING_FLOATS * 4)
        attribute(gl, 3, 4, gl.UNSIGNED_BYTE, BUILDING_BYTES, BUILDING_FLOATS * 4 + 4)
      })
      // A canal runs far over its tile's edge.
      const over = water ? 1 : 0.05
      tile.buildings = { array, count, water, low: [-over, -over, lowest], high: [1 + over, 1 + over, highest] }
    }
    if (crowns) {
      readTrees(crowns, CELLS, gradePhoto).forEach((cell, i) => {
        if (!cell) return
        const buffer = this.fill(gl.ARRAY_BUFFER, cell.trees)
        tile.buffers.push(buffer)
        const arrays = this.crowns.map((mesh) => this.array(() => {
          gl.bindBuffer(gl.ARRAY_BUFFER, mesh.corners)
          attribute(gl, 0, 4, gl.FLOAT, CORNER_BYTES, 0)
          attribute(gl, 4, 3, gl.FLOAT, CORNER_BYTES, 16)
          attribute(gl, 5, 2, gl.FLOAT, CORNER_BYTES, 28)
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
          attribute(gl, 1, 3, gl.FLOAT, TREE_BYTES, 0, 1)
          attribute(gl, 2, 3, gl.FLOAT, TREE_BYTES, 12, 1)
          attribute(gl, 3, 4, gl.UNSIGNED_BYTE, TREE_BYTES, TREE_FLOATS * 4, 1)
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.order)
        }))
        const [column, row] = [i % CELLS, Math.floor(i / CELLS)]
        const over = 0.01 // a crown reaches over its cell
        tile.trees.push({ arrays, count: cell.count, low: [column / CELLS - over, row / CELLS - over, cell.lowest], high: [(column + 1) / CELLS + over, (row + 1) / CELLS + over, cell.highest] })
      })
    }
    this.tiles.set(`${x}/${y}`, tile)
  }

  /** Lets go of the tiles not seen for longest, beyond KEPT. */
  private forget() {
    if (this.tiles.size <= KEPT) return
    const [key, tile] = [...this.tiles].reduce((a, b) => (b[1].used < a[1].used ? b : a))
    if (tile.used === this.frame) return
    this.free(tile)
    this.tiles.delete(key)
  }

  private free(tile: Tile) {
    const { gl } = this
    if (!gl) return
    if (tile.buildings) gl.deleteVertexArray(tile.buildings.array)
    for (const cell of tile.trees) for (const array of cell.arrays) gl.deleteVertexArray(array)
    for (const buffer of tile.buffers) gl.deleteBuffer(buffer)
  }

  private upload(mesh: Mesh) {
    const gl = this.gl as WebGL2RenderingContext
    return { corners: this.fill(gl.ARRAY_BUFFER, mesh.corners), order: this.fill(gl.ELEMENT_ARRAY_BUFFER, mesh.order), count: mesh.order.length }
  }

  // Between two frames of the map: it remembers what it had bound, so
  // everything is put back.
  private fill(target: number, data: ArrayBuffer | ArrayBufferView<ArrayBuffer>): WebGLBuffer {
    const gl = this.gl as WebGL2RenderingContext
    const array = gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null
    gl.bindVertexArray(null)
    const before = gl.getParameter(target === gl.ARRAY_BUFFER ? gl.ARRAY_BUFFER_BINDING : gl.ELEMENT_ARRAY_BUFFER_BINDING) as WebGLBuffer | null
    const buffer = gl.createBuffer()
    gl.bindBuffer(target, buffer)
    gl.bufferData(target, data, gl.STATIC_DRAW)
    gl.bindBuffer(target, before)
    gl.bindVertexArray(array)
    return buffer
  }

  private array(describe: () => void): WebGLVertexArrayObject {
    const gl = this.gl as WebGL2RenderingContext
    const before = gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null
    const buffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer | null
    const array = gl.createVertexArray()
    gl.bindVertexArray(array)
    describe()
    gl.bindVertexArray(before)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    return array
  }
}

function attribute(gl: WebGL2RenderingContext, index: number, size: number, type: number, stride: number, offset: number, each = 0) {
  gl.enableVertexAttribArray(index)
  gl.vertexAttribPointer(index, size, type, type !== gl.FLOAT, stride, offset)
  gl.vertexAttribDivisor(index, each)
}

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type) as WebGLShader
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader')
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Program')
  return { program, at: Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) }
}
