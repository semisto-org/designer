// The shelter ink: a loop becomes a building with square corners, turned as
// it was drawn; a tap sets a small one along the slope.

import type { Geometry } from 'geojson'
import { noonSun } from '../plantFit.ts'
import { toLngLat } from '../grid.ts'
import { sunPosition, type SunPosition } from '../sun.ts'
import type { Spot } from './drain.ts'
import { waterFigures } from './figures.ts'
import type { GroundSpot, StrokeLand } from './land.ts'
import { Stroke, turned, type PointerKind, type Px } from './recognise.ts'
import { boxShadow, contourAt, cornersOf, platformOf, squared, type Platform, type Rectangle } from './shelter.ts'
import type { Spot3 } from './sight.ts'
import { CURLING } from './waterStroke.ts'

/** « Abri », as the library makes one (config/map_elements.yml), checked by a test. */
export const SHELTER = { height_m: 2.5 } as const
/** A tap: a tool shed one walks into (m). */
export const SHELTER_SIZE = { length: 4, width: 3 } as const
/** Narrower than this (m), nobody stands inside; larger than this (m²), it is no shelter any more. */
export const SHELTER_MIN_M = 1
export const SHELTER_MAX_M2 = 400

export type ShelterInk = { kind: 'shelter'; key: 'shelter' }
export const SHELTER_INK: ShelterInk = { kind: 'shelter', key: 'shelter' }

/** A building on the land, whatever its outline. */
export type BuildingShape = {
  /** Its corners, on the ground. */
  points: Spot3[]
  /** Where its floor lies once the ground is level (m), and how high it stands. */
  floor: number
  height: number
  platform: Platform | null
  /** What it shades on 21 December at noon, on the ground. */
  shadow: Spot[]
  shadowM: number
}
export type ShelterShape = BuildingShape & { kind: 'shelter'; rectangle: Rectangle; geometry: Geometry; areaM2: number }

export class ShelterStroke {
  readonly stroke: Stroke
  private readonly land: StrokeLand
  private readonly way: Spot[] = []
  private readonly sun: SunPosition
  private worked = { key: '', shape: null as ShelterShape | null, box: '' }
  /** Turned enough for a loop to be coming: the rectangle shows from then on. */
  curling = false

  constructor(land: StrokeLand, pointer: PointerKind, px: Px, start: GroundSpot, now: number) {
    this.land = land
    this.stroke = new Stroke(pointer, px, now)
    this.way.push({ x: start.x, y: start.y })
    this.sun = winterNoon(land.location)
  }

  add(px: Px, ground: GroundSpot | null, now: number) {
    if (!this.stroke.add(px, now) || !ground) return
    this.way.push({ x: ground.x, y: ground.y })
    this.curling ||= turned(this.stroke.points) > CURLING
  }

  get round(): boolean { return this.curling || this.stroke.reading === 'loop' }
  /** The hand's own line, while nothing stands yet. */
  get pencil(): Spot[] { return this.way }

  shape(): ShelterShape | null {
    const tap = this.stroke.reading === 'tap'
    const key = `${tap} ${this.round} ${this.way.length}`
    if (key === this.worked.key) return this.worked.shape
    this.worked.key = key
    const box = tap ? tapped(this.land, this.way[0]) : this.round ? squared(this.way, this.contour()) : null
    const same = box ? [box.middle.x.toFixed(2), box.middle.y.toFixed(2), box.angle.toFixed(3), box.length, box.width].join(' ') : ''
    if (same !== this.worked.box || !this.worked.shape) {
      this.worked.box = same
      this.worked.shape = box && shelterAt(this.land, box, this.sun)
    }
    return this.worked.shape
  }

  refusal(): 'loop_shelter' | 'narrow' | 'large_shelter' | null {
    const shape = this.shape()
    if (!shape) return 'loop_shelter'
    if (shape.rectangle.width < SHELTER_MIN_M) return 'narrow'
    return shape.areaM2 > SHELTER_MAX_M2 ? 'large_shelter' : null
  }

  private contour(): number | null {
    const n = this.way.length
    const middle = this.way.reduce((sum, p) => ({ x: sum.x + p.x / n, y: sum.y + p.y / n }), { x: 0, y: 0 })
    return contourAt(middle, heightOf(this.land))
  }
}

/** The sun at its highest on 21 December. */
export const winterNoon = ([lng, lat]: [number, number]): SunPosition => noonSun({ year: new Date().getUTCFullYear(), month: 12, day: 21 }, lat, lng, sunPosition)

/** The ground as it is before any digging. */
export const heightOf = (land: StrokeLand) => {
  const field = land.contours()
  const cell = land.meta.cellSizeM
  return (p: Spot) => field.heightAt(p.x / cell, p.y / cell)
}

/** The one a tap sets: its long side along the slope, where it takes the least digging. */
export function tapped(land: StrokeLand, at: Spot): Rectangle {
  return { middle: at, angle: contourAt(at, heightOf(land)) ?? 0, ...SHELTER_SIZE }
}

export function shelterAt(land: StrokeLand, rectangle: Rectangle, sun: SunPosition): ShelterShape {
  const corners = cornersOf(rectangle)
  const coordinates = corners.map((p) => toLngLat(land.meta, p))
  const geometry: Geometry = { type: 'Polygon', coordinates: [[...coordinates, coordinates[0]]] }
  return { kind: 'shelter', rectangle, geometry, areaM2: waterFigures(geometry, {}).areaM2 ?? 0, ...buildingOn(land, corners, SHELTER.height_m, sun) }
}

/** The ground a building levels, and the winter shade it throws. */
export function buildingOn(land: StrokeLand, corners: readonly Spot[], height: number, sun: SunPosition): BuildingShape {
  const points = corners.map((p) => ({ ...p, z: land.altitude(p) }))
  const platform = platformOf(corners, heightOf(land))
  const floor = platform?.level ?? points.reduce((sum, p) => sum + p.z, 0) / points.length
  const drop = (p: Spot) => { const z = land.altitude(p); return Number.isFinite(z) ? floor - z : 0 }
  const shadow = boxShadow(corners, height, sun, drop)
  const [ux, uy] = [-Math.sin(sun.azimuth), Math.cos(sun.azimuth)]
  const reach = (list: readonly Spot[]) => Math.max(...list.map((p) => p.x * ux + p.y * uy))
  return { points, floor, height, platform, shadow, shadowM: shadow.length ? reach(shadow) - reach(corners) : 0 }
}
