// The water ink: a line slides onto the level of its first point and becomes
// a swale, unless it goes down the slope: it is a ditch then, left where it
// was drawn. A loop is a pond. What it gathers and what it holds are worked out at
// every move, on the geometry that will be saved.

import type { Geometry, Position } from 'geojson'
import { toLngLat } from '../grid.ts'
import { SWALE_MIN_M } from '../waterTool.ts'
import { CurvedLine } from './curve.ts'
import { Fall } from './fall.ts'
import { closedLoop } from './loop.ts'
import type { Catchment, DrainField, Spot } from './drain.ts'
import { waterFigures, type WaterFigures } from './figures.ts'
import type { GroundSpot, StrokeLand } from './land.ts'
import { areaOf, softenedRing } from './planting.ts'
import { Stroke, turned, type PointerKind, type Px } from './recognise.ts'
import type { Spot3 } from './sight.ts'
import { heldLevel, SwaleStroke } from './swale.ts'

/** The same swale and pond as « Tracer l'eau » (reliefs/show.tsx), the library's ditch (config/map_elements.yml). */
export const WORKS = {
  swale: { width_m: 1, depth_m: 0.4, topsoil_to: 'berm', subsoil_to: 'berm' },
  pond: { depth_m: 1, purpose: 'wildlife' },
  ditch: { width_m: 0.6, depth_m: 0.5 },
} as const

export type WaterKind = keyof typeof WORKS
/** A pond smaller than this is a slip of the hand (m²), larger is a lake. */
export const POND_MIN_M2 = 1
export const POND_MAX_M2 = 5000

/** How long the hand's own line stays before it slides onto the contour, and the slide (ms). */
const WAIT_MS = 70
const SLIDE_MS = 190
/** The swale's end follows the hand this closely (ms). */
const LAG_MS = 38
/** Turned this far (rad) without closing yet, the hand is drawing round. */
export const CURLING = 2.6
/** The hand strayed this far (m) from the level line: the words say where the swale really lies. */
const STRAYED_M = 2
/** A ditch follows the hand to within this (m). */
const DITCH_WITHIN_M = 0.15

const eased = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t) }

export type WaterShape = {
  kind: WaterKind
  /** In grid metres, on the ground; a pond's outline is open. */
  points: Spot3[]
  geometry: Geometry
  level: number | null
  figures: WaterFigures
  /** A ditch: how much lower its end is (m), its points going down. A swale: the hand was elsewhere, the line is on the contour. */
  fallM: number | null
  moved: boolean
}

export class WaterStroke {
  readonly stroke: Stroke
  readonly start: GroundSpot
  /** The hand's way on the ground. */
  private readonly way: Spot[] = []
  private readonly raw: { p: Spot; on: number; t: number }[] = []
  private readonly swale: SwaleStroke | null
  private readonly fall: Fall
  private readonly ditch = new CurvedLine(DITCH_WITHIN_M)
  /** The furthest the hand went from its swale (m). */
  private strayed = 0
  private shown: number
  private last: number
  private readonly land: StrokeLand
  private readonly drain: () => DrainField | null
  private worked = { key: '', shape: null as WaterShape | null, catchment: null as Catchment | null, cells: '' }
  /** The hand is drawing round: a pond is coming. */
  curling = false

  constructor(land: StrokeLand, drain: () => DrainField | null, pointer: PointerKind, px: Px, start: GroundSpot, now: number) {
    this.land = land
    this.drain = drain
    this.start = start
    this.stroke = new Stroke(pointer, px, now)
    this.swale = SwaleStroke.from(land.contours(), this.cells(start), land.meta.cellSizeM)
    this.shown = this.swale?.along ?? 0
    this.last = now
    this.way.push({ x: start.x, y: start.y })
    this.fall = new Fall(this.way[0], (p) => this.level0(p))
    this.ditch.add(this.way[0])
  }

  private level0(p: Spot): number | null {
    const { c, r } = this.cells(p)
    return this.land.contours().heightAt(c, r)
  }

  get flat(): boolean { return !this.swale }
  /** The hand goes down the slope: the line stays under it, a ditch. */
  get down(): boolean { return this.fall.down && !this.loop && !this.curling }
  get loop(): boolean { return this.stroke.reading === 'loop' }

  private cells(p: Spot) { return { c: p.x / this.land.meta.cellSizeM, r: p.y / this.land.meta.cellSizeM } }
  private spot(p: { c: number; r: number }): Spot { return { x: p.c * this.land.meta.cellSizeM, y: p.r * this.land.meta.cellSizeM } }

  add(px: Px, ground: GroundSpot | null, now: number) {
    if (!this.stroke.add(px, now) || !ground) return
    const before = this.swale?.along ?? 0
    const p = { x: ground.x, y: ground.y }
    this.way.push(p)
    this.fall.add(p)
    this.ditch.add(p)
    this.swale?.follow(this.cells(ground))
    this.strayed = Math.max(this.strayed, this.swale?.off ?? 0)
    if (this.swale) this.raw.push({ p: { x: ground.x, y: ground.y }, on: (before + this.swale.along) / 2, t: now })
    this.curling = !this.loop && turned(this.stroke.points) > CURLING
  }

  /** One image: the swale's end nears the hand. True while something still slides. */
  step(now: number, calm: boolean): boolean {
    const dt = Math.min(60, Math.max(0, now - this.last))
    this.last = now
    if (!this.swale) return false
    const to = this.swale.along
    this.shown = calm ? to : this.shown + (to - this.shown) * (1 - Math.exp(-dt / LAG_MS))
    if (Math.abs(to - this.shown) < 0.03) this.shown = to
    const landed = (t: number) => now - t > WAIT_MS + SLIDE_MS
    while (this.raw.length > 1 && landed(this.raw[1].t)) this.raw.shift()
    return this.shown !== to || this.raw.length > 1
  }

  /** The hand's own line, on its way to the contour (whole while it draws round). */
  pencil(now: number, calm: boolean): Spot[] {
    if (this.loop || this.down) return []
    if (this.curling || !this.swale) return this.way
    if (calm) return []
    return this.raw.map((r) => {
      const k = eased((now - r.t - WAIT_MS) / SLIDE_MS)
      const q = this.spot(this.swale!.point(r.on))
      return { x: r.p.x + (q.x - r.p.x) * k, y: r.p.y + (q.y - r.p.y) * k }
    })
  }

  /** The level line ahead and behind, where the swale can go on. */
  guide(): Spot[] {
    return this.swale && !this.loop && !this.down ? this.swale.guide(this.swale.lengthM + 30).map((p) => this.spot(p)) : []
  }

  /** Where the swale's end stands, when the hand wandered off the level line; null when it is there. */
  leash(): Spot | null {
    return this.swale && !this.loop && !this.curling && !this.down ? this.spot(this.swale.point(this.shown)) : null
  }

  /** What the stroke makes now: a swale to where its end shows, or to the hand (`whole`). */
  shape(whole = false): WaterShape | null {
    const kind: WaterKind = this.loop ? 'pond' : this.down ? 'ditch' : 'swale'
    const along = whole ? this.swale?.along ?? 0 : this.shown
    const key = kind === 'swale' ? `swale ${along.toFixed(3)} ${this.strayed > STRAYED_M}` : `${kind} ${this.way.length}`
    if (key !== this.worked.key) {
      this.worked.key = key
      this.worked.shape = kind === 'pond' ? this.pond() : kind === 'ditch' ? this.descent() : this.level(along)
    }
    return this.worked.shape
  }

  /** The land draining to it; the last one known while the relief is still being read. */
  gathers(): Catchment | null {
    const field = this.drain()
    const shape = this.worked.shape
    if (!field || !shape) return null
    const cells = field.under(shape.points, shape.kind === 'pond', shape.kind === 'pond' ? 0 : WORKS[shape.kind].width_m)
    const key = `${shape.kind} ${cells.length} ${cells[cells.length - 1]} ${cells[0]}`
    if (key !== this.worked.cells) {
      this.worked.cells = key
      this.worked.catchment = field.upstream(cells)
    }
    return this.worked.catchment
  }

  /** Why nothing would come of it, or null when it is good to keep. */
  refusal(): 'tap' | 'flat' | 'short' | 'small' | 'large' | null {
    if (this.stroke.reading === 'tap') return 'tap'
    const shape = this.shape(true)
    if (this.loop) {
      const area = shape?.figures.areaM2 ?? 0
      return area < POND_MIN_M2 ? 'small' : area > POND_MAX_M2 ? 'large' : null
    }
    if (!this.swale && !this.down) return 'flat'
    return (shape?.figures.lengthM ?? 0) < SWALE_MIN_M ? 'short' : null
  }

  private level(along: number): WaterShape | null {
    const swale = this.swale
    if (!swale) return null
    const field = this.land.contours()
    const line = heldLevel(swale.trace(along), (c, r) => field.heightAt(c, r), swale.level).map((p) => this.spot(p))
    if (line.length < 2) return null
    const geometry: Geometry = { type: 'LineString', coordinates: line.map((p) => this.position(p)) }
    return { kind: 'swale', points: this.lift(line), geometry, level: swale.level, figures: waterFigures(geometry, WORKS.swale), fallM: null, moved: this.strayed > STRAYED_M }
  }

  /** Where the hand drew, from the high end to the low one: the way the water goes, as the links of a ditch are read. */
  private descent(): WaterShape | null {
    const line = this.ditch.to(this.way[this.way.length - 1])
    if (line.length < 2) return null
    if (this.fall.drop < 0) line.reverse()
    const geometry: Geometry = { type: 'LineString', coordinates: line.map((p) => this.position(p)) }
    return { kind: 'ditch', points: this.lift(line), geometry, level: null, figures: waterFigures(geometry, WORKS.ditch), fallM: Math.abs(this.fall.drop), moved: false }
  }

  private pond(): WaterShape | null {
    const ring = closedLoop(softenedRing(this.way, 48))
    if (ring.length < 3 || !(areaOf(ring) > 0)) return null
    const coordinates = ring.map((p) => this.position(p))
    const geometry: Geometry = { type: 'Polygon', coordinates: [[...coordinates, coordinates[0]]] }
    return { kind: 'pond', points: this.lift(ring), geometry, level: null, figures: waterFigures(geometry, WORKS.pond), fallM: null, moved: false }
  }

  private position(p: Spot): Position { return toLngLat(this.land.meta, p) }
  private lift(points: Spot[]): Spot3[] { return points.map((p) => ({ ...p, z: this.land.altitude(p) })) }
}

/** The bank of a swale: the earth dug out, laid along its lower side. */
export function bankOf(line: readonly Spot3[], altitude: (p: Spot) => number, away = 1.1): Spot3[] {
  if (line.length < 2) return []
  const normals = line.map((_, i) => {
    const a = line[Math.max(0, i - 1)]
    const b = line[Math.min(line.length - 1, i + 1)]
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: -(b.y - a.y) / length, y: (b.x - a.x) / length }
  })
  const mid = line.length >> 1
  const at = (side: number) => altitude({ x: line[mid].x + normals[mid].x * 3 * side, y: line[mid].y + normals[mid].y * 3 * side })
  const side = at(1) <= at(-1) ? away : -away
  return line.map((p, i) => {
    const q = { x: p.x + normals[i].x * side, y: p.y + normals[i].y * side }
    return { ...q, z: altitude(q) }
  })
}
