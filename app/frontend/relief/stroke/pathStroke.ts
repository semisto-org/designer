// The path ink: a line becomes one path that bends as the hand did, its slope
// read along it at every move.

import type { Geometry } from 'geojson'
import { roundedGeometry } from '../../map/zones/zones.ts'
import { toGrid, toLngLat } from '../grid.ts'
import { profileOf, type PathKind, type Profile } from './climb.ts'
import { CurvedLine, SUPPLE } from './curve.ts'
import type { Catchment, DrainField, Spot } from './drain.ts'
import { waterFigures } from './figures.ts'
import type { GroundSpot, StrokeLand } from './land.ts'
import { Stroke, type PointerKind, type Px } from './recognise.ts'
import type { Spot3 } from './sight.ts'

/** The same paths as the library's (config/map_elements.yml), checked by a test. */
export const PATHS = {
  path: { width_m: 1.2, surface: 'wood_chips' },
  track: { width_m: 3, surface: 'gravel' },
} as const satisfies Record<PathKind, { width_m: number; surface: string }>

/** « Chemin », on foot unless one says a car comes by. */
export type PathInk = { kind: 'path'; key: 'path'; way: PathKind }
export const PATH_INK: PathInk = { kind: 'path', key: 'path', way: 'path' }

/** A path shorter than this is a slip of the hand (m), longer another project. */
export const PATH_MIN_M = 1.5
export const PATH_MAX_M = 3000
/** Water that crosses it is worth a word from this much land on (m²). */
const CROSSED_M2 = 100

export type PathShape = {
  kind: PathKind
  /** As the map will draw it, in grid metres, on the ground. */
  points: Spot3[]
  geometry: Geometry
  lengthM: number
  profile: Profile
}

export class PathStroke {
  readonly stroke: Stroke
  readonly ink: PathInk
  private readonly land: StrokeLand
  private readonly drain: () => DrainField | null
  private readonly line: CurvedLine
  private tip: Spot
  private readonly start: Spot
  private count = 1
  private worked = { key: '', shape: null as PathShape | null }
  private crossed = { shape: null as PathShape | null, catchment: null as Catchment | null }

  /** `finest`: what the eye can tell apart from where it looks (m). */
  constructor(land: StrokeLand, ink: PathInk, drain: () => DrainField | null, pointer: PointerKind, px: Px, start: GroundSpot, now: number, finest = 0.15) {
    this.land = land
    this.ink = ink
    this.drain = drain
    this.stroke = new Stroke(pointer, px, now)
    this.line = new CurvedLine(Math.min(0.5, Math.max(0.12, finest)))
    this.start = this.tip = { x: start.x, y: start.y }
    this.line.add(this.tip)
  }

  add(px: Px, ground: GroundSpot | null, now: number) {
    if (!this.stroke.add(px, now) || !ground) return
    this.tip = { x: ground.x, y: ground.y }
    this.line.add(this.tip)
    this.count++
  }

  shape(): PathShape | null {
    const reading = this.stroke.reading
    const key = `${reading} ${this.count}`
    if (key !== this.worked.key) this.worked = { key, shape: reading === 'tap' ? null : this.path(reading === 'loop') }
    return this.worked.shape
  }

  /** The land whose water comes across it, when it is worth a word: read once the line is drawn. */
  crossing(): Catchment | null {
    const field = this.drain()
    const shape = this.shape()
    if (!field || !shape) return null
    if (this.crossed.shape !== shape) {
      const catchment = field.upstream(field.under(shape.points, false, PATHS[shape.kind].width_m))
      this.crossed = { shape, catchment: catchment.areaM2 >= CROSSED_M2 ? catchment : null }
    }
    return this.crossed.catchment
  }

  /** Why nothing would come of it, or null when it is good to keep. */
  refusal(): 'tap_path' | 'short' | 'long' | null {
    if (this.stroke.reading === 'tap') return 'tap_path'
    const length = this.shape()?.lengthM ?? 0
    return length < PATH_MIN_M ? 'short' : length > PATH_MAX_M ? 'long' : null
  }

  private path(round: boolean): PathShape | null {
    const { meta } = this.land
    // A walk that comes back to its start is joined there.
    const kept = this.line.to(round ? this.start : this.tip)
    if (kept.length < 2) return null
    const geometry: Geometry = { type: 'LineString', coordinates: kept.map((p) => toLngLat(meta, p)) }
    const drawn = roundedGeometry(geometry, SUPPLE.rounding) as { coordinates: [number, number][] } & Geometry
    const line = drawn.coordinates.map((p) => toGrid(meta, p))
    const field = this.land.contours()
    const cell = meta.cellSizeM
    const profile = profileOf(this.ink.way, line, (p) => field.heightAt(p.x / cell, p.y / cell))
    return {
      kind: this.ink.way, geometry, profile, lengthM: waterFigures(drawn, {}).lengthM ?? 0,
      points: line.map((p) => ({ ...p, z: this.land.altitude(p) })),
    }
  }
}
