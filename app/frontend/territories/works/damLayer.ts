import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibreMap } from 'maplibre-gl'
import { EARTH, eyeOf, tileMatrix } from '@/territories/maquette/view'
import { FLOATS, damMesh } from './dam'
import type { Crest } from './drawing'

/**
 * The dams of the dry basins in the map's 3D scene: low earth ridges in
 * grass across the valleys, with their stones and their opening. Plain WebGL, like
 * maquette/detailLayer.ts, whose sun they stand under.
 */
export const DAM_LAYER = 'plan-dam-walls'

/** At their true height, a man could step over most of them from where one looks: drawn so much taller. The legend says so. */
export const TALLER = 1.6

/** `level`: taken off every height, like the relief's; `stretch`: how much taller the land is drawn now. */
type Options = { crests: Crest[]; level: number; stretch: () => { relief: number } }

const VERTEX = `#version 300 es
precision highp float;
uniform mat4 matrix; uniform float level; uniform float relief; uniform float taller; uniform vec3 eye;
layout(location = 0) in vec4 place;   // metres east and south, the land, the height over it
layout(location = 1) in vec3 normal;
layout(location = 2) in float stuff;
out vec3 n; out vec3 at; out float away; out float over; flat out float made;
void main() {
  float z = (place.z - level) * relief + place.w * relief * taller;
  vec3 p = vec3(place.xy, z);
  away = distance(eye, p);
  // A little towards the eye: the relief is drawn in larger triangles from afar.
  p += (eye - p) / max(away, 1.0) * (0.3 + away * 0.003);
  // Taller, its sides turn towards the horizon.
  n = normalize(vec3(normal.xy * relief * taller, normal.z));
  at = p; over = place.w; made = stuff;
  gl_Position = matrix * vec4(p, 1.0);
}`

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 n; in vec3 at; in float away; in float over; flat in float made;
out vec4 colour;
const vec3 SUN = vec3(0.25, 0.62, 0.745);
const vec3 HAZE = vec3(0.922, 0.898, 0.847);
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float grain = noise(at.xy * 1.3) * 0.6 + noise(at.xy * 4.1) * 0.4;
  vec3 base = made > 1.5 ? vec3(0.10, 0.12, 0.13)
    : made > 0.5 ? mix(vec3(0.60, 0.57, 0.52), vec3(0.78, 0.75, 0.70), grain)
    : mix(vec3(0.40, 0.56, 0.24), vec3(0.58, 0.70, 0.34), grain);
  vec3 m = normalize(n);
  vec3 sky = mix(vec3(0.50, 0.47, 0.42), vec3(0.64, 0.67, 0.71), m.z * 0.5 + 0.5);
  vec3 c = base * (sky * 0.86 + vec3(0.60, 0.565, 0.50) * max(dot(m, SUN), 0.0)) * (over < 0.3 ? 0.82 : 1.0);
  colour = vec4(mix(c, HAZE, 1.0 - exp(-pow(away / 9000.0, 1.6))), 1.0);
}`

export class DamLayer implements CustomLayerInterface {
  readonly id = DAM_LAYER
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const

  private map: MapLibreMap | null = null
  private gl: WebGL2RenderingContext | null = null
  private program: WebGLProgram | null = null
  private array: WebGLVertexArrayObject | null = null
  private buffer: WebGLBuffer | null = null
  private count = 0
  /** Where metres are counted from, and one metre there in the map's unit. */
  private corner: MercatorCoordinate
  private metre: number

  constructor(private options: Options) {
    const [lng, lat] = options.crests[0].line[0]
    this.corner = MercatorCoordinate.fromLngLat([lng, lat])
    this.metre = 1 / (EARTH * Math.cos((lat * Math.PI) / 180))
  }

  onAdd(map: MapLibreMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext
    this.map = map
    this.gl = gl
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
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

    const corners = this.options.crests.flatMap((crest) => damMesh(crest.line.map((place) => this.metresTo(place)), crest))
    this.count = corners.length / FLOATS
    const before = { array: gl.getParameter(gl.VERTEX_ARRAY_BINDING), buffer: gl.getParameter(gl.ARRAY_BUFFER_BINDING) }
    this.array = gl.createVertexArray()
    this.buffer = gl.createBuffer()
    gl.bindVertexArray(this.array)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW)
    ;([[0, 4, 0], [1, 3, 4], [2, 1, 7]] as const).forEach(([at, size, from]) => {
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, FLOATS * 4, from * 4)
    })
    gl.bindVertexArray(before.array as WebGLVertexArrayObject | null)
    gl.bindBuffer(gl.ARRAY_BUFFER, before.buffer as WebGLBuffer | null)
  }

  private metresTo(place: [number, number]): [number, number] {
    const { x, y } = MercatorCoordinate.fromLngLat(place)
    return [(x - this.corner.x) / this.metre, (y - this.corner.y) / this.metre]
  }

  onRemove() {
    this.gl?.deleteVertexArray(this.array)
    this.gl?.deleteBuffer(this.buffer)
    this.gl?.deleteProgram(this.program)
    this.gl = null
    this.map = null
  }

  render(context: WebGLRenderingContext | WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const { gl, map, program } = this
    if (!gl || !map || !program || context !== gl || !this.count) return
    const main = input.defaultProjectionData.mainMatrix as unknown as ArrayLike<number>
    // The land's metres are those of the middle of the view, like its relief's.
    const up = 1 / (EARTH * Math.cos((map.getCenter().lat * Math.PI) / 180))
    const matrix = tileMatrix(main, this.corner.x, this.corner.y, this.metre, up)
    const eye = eyeOf(matrix)
    gl.useProgram(program)
    gl.bindVertexArray(this.array)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.STENCIL_TEST)
    const at = (name: string) => gl.getUniformLocation(program, name)
    gl.uniformMatrix4fv(at('matrix'), false, matrix)
    gl.uniform3f(at('eye'), eye[0], eye[1], eye[2])
    gl.uniform1f(at('level'), this.options.level)
    gl.uniform1f(at('relief'), this.options.stretch().relief)
    gl.uniform1f(at('taller'), TALLER)
    gl.drawArrays(gl.TRIANGLES, 0, this.count)
    gl.bindVertexArray(null)
  }
}
