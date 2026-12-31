// The plant ink, one species at a time: a tap sets one, a line a row at the
// species' spacing, a loop fills a patch.

import type { Geometry, Position } from 'geojson'
import type { ScenePlant } from '../growth.ts'
import { scatter } from '../growth.ts'
import { toLngLat } from '../grid.ts'
import type { PlantNeeds } from '../plantFit.ts'
import type { Spot } from './drain.ts'
import { waterFigures } from './figures.ts'
import type { GroundSpot, StrokeLand } from './land.ts'
import { closedLoop } from './loop.ts'
import { DENSITY, lengthOf, PATCH_SHOWN, patchCount, ROW_LIMIT, rowSpots, softenedRing, SteadyLine } from './planting.ts'
import { PAUSE_MS, Stroke, type PointerKind, type Px } from './recognise.ts'

/** The species in hand: as it stands in the 3D once planted, what it needs, how far apart it is set. */
export type PlantInk = {
  kind: 'plant'
  key: string
  speciesId: number
  varietyId: number | null
  name: string
  plant: ScenePlant
  needs: PlantNeeds
  spacing: number
}

export type PlantShape =
  | { kind: 'plants'; spots: Spot[]; positions: Position[]; full: boolean }
  | { kind: 'patch'; ring: Spot[]; geometry: Geometry; areaM2: number; count: number; spots: Spot[] }

export class PlantStroke {
  readonly stroke: Stroke
  readonly ink: PlantInk
  private readonly land: StrokeLand
  private readonly way: Spot[] = []
  private readonly line = new SteadyLine()
  private readonly step: number
  /** ⇧ held, or the hand paused: the row goes straight. */
  straight = false
  private worked: { key: string; shape: PlantShape | null } = { key: '', shape: null }

  constructor(land: StrokeLand, ink: PlantInk, pointer: PointerKind, px: Px, start: GroundSpot, now: number) {
    this.land = land
    this.ink = ink
    this.step = Math.min(1, ink.spacing / 4)
    this.stroke = new Stroke(pointer, px, now)
    this.push(start)
  }

  private push(p: Spot) {
    const spot = { x: p.x, y: p.y }
    this.way.push(spot)
    this.line.add(spot, this.step)
  }

  add(px: Px, ground: GroundSpot | null, now: number) {
    if (!this.stroke.add(px, now)) return
    // Going on after a pause, the hand draws freely again.
    this.straight = false
    if (ground) this.push(ground)
  }

  /** Whether the row was just straightened by a pause (`shift`: at once). True when it changed. */
  settle(now: number, shift: boolean): boolean {
    const straight = this.stroke.reading === 'line' && (shift || this.stroke.rested(now) >= PAUSE_MS)
    if (straight === this.straight) return false
    this.straight = straight
    return true
  }

  shape(): PlantShape {
    const reading = this.stroke.reading
    const key = `${reading} ${this.way.length} ${this.straight}`
    if (key !== this.worked.key || !this.worked.shape) {
      this.worked = { key, shape: (reading === 'loop' ? this.patch() : null) ?? (reading === 'tap' ? this.plants([this.way[0]]) : this.row()) }
    }
    return this.worked.shape!
  }

  /** The line the plants stand on. */
  trace(): Spot[] {
    const tip = this.way[this.way.length - 1]
    return this.straight ? [this.way[0], tip] : this.line.to(tip)
  }

  private row(): PlantShape {
    const line = this.trace()
    return this.plants(rowSpots(line, this.ink.spacing), lengthOf(line) > ROW_LIMIT * this.ink.spacing)
  }

  private plants(spots: Spot[], full = false): PlantShape {
    return { kind: 'plants', spots, positions: spots.map((p) => toLngLat(this.land.meta, p)), full }
  }

  private patch(): PlantShape | null {
    const ring = closedLoop(softenedRing(this.way, 40))
    return ring.length < 3 ? null : patchShape(this.land, this.ink, ring)
  }
}

/** What fills an outline, at the density of its layer. */
export function patchShape(land: Pick<StrokeLand, 'meta'>, ink: { plant: Pick<ScenePlant, 'strata'> }, ring: Spot[]): PlantShape {
  const coordinates = ring.map((p) => toLngLat(land.meta, p))
  const geometry: Geometry = { type: 'Polygon', coordinates: [[...coordinates, coordinates[0]]] }
  const areaM2 = waterFigures(geometry, {}).areaM2 ?? 0
  const count = patchCount(areaM2, DENSITY[ink.plant.strata])
  // Room for one: it goes in the middle.
  if (count < 2) {
    const middle = ring.reduce((sum, p) => ({ x: sum.x + p.x / ring.length, y: sum.y + p.y / ring.length }), { x: 0, y: 0 })
    return { kind: 'plants', spots: [middle], positions: [toLngLat(land.meta, middle)], full: false }
  }
  return { kind: 'patch', ring, geometry, areaM2, count, spots: scatter(ring, Math.min(count, PATCH_SHOWN), 131) }
}
