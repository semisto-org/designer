// Whether a spot has the sun at noon in June, any year, whatever the picture
// shows: the light a plant is judged by. June has June's leaves: a walnut
// shown bare, in winter, shades the apple tree under it all the same, so
// nothing here reads the season or the year on screen. One spot is read by
// looking from its ground towards the sun, crown after crown: far under a
// millisecond, where the shade of the whole grid takes thirty. Pure, no
// three.js: tested in test/frontend/relief.

import { crownDistance, ESPALIER_BEARING, GROWTH_YEARS, inLeaf, monthOfDay, shadingCrown, sizeAt, volumeOf, volumeTop, type PlantVolume, type ScenePlant } from './growth.ts'
import { noonSun } from './plantFit.ts'
import { shadowMask, sunPosition, type SunPosition } from './sun.ts'

type XY = { x: number; y: number }

/** What the light is read on: the heights before the plants (relief, surface model, buildings), and the plants on their ground. */
export type LitLand = {
  base: ArrayLike<number>
  cols: number
  rows: number
  cell: number
  lat: number
  lng: number
  plants: readonly ScenePlant[]
  /** The ground under each plant. */
  altitudes: ArrayLike<number> | null
}

/** `by`: the plant whose crown shades it (its index), null for the relief, a building, a tree of the surface model. */
export type Light = { sun: true } | { sun: false; by: number | null }

type Caster = { index: number; x: number; y: number; ground: number; volume: PlantVolume; bearing?: number | null; covers: boolean; high: number; reach: number }

/** The leaves a June noon reads. */
const JUNE = monthOfDay(6, 21)
/** Years kept at hand: the one shown, and those a verdict speaks of. */
const KEPT_YEARS = 40
/** A shadow thinner than this does not count (the sweep of the whole grid allows as much). */
const EPSILON = 0.05

export class JuneLight {
  readonly sun: SunPosition
  private readonly land: LitLand
  private readonly u: XY
  private readonly rise: number
  private open: Uint8Array | null = null
  private readonly years = new Map<number, Caster[]>()

  /** `before`: what was read until now; a plant set down does not move the relief's own shade. */
  constructor(land: LitLand, before: JuneLight | null = null) {
    this.land = land
    if (before?.land.base === land.base) this.open = before.open
    this.sun = noonSun({ year: new Date().getUTCFullYear(), month: 6, day: 21 }, land.lat, land.lng, sunPosition)
    this.u = { x: Math.sin(this.sun.azimuth), y: -Math.cos(this.sun.azimuth) }
    this.rise = Math.tan(this.sun.altitude)
  }

  /** Whether it still speaks of this land and these plants. */
  reads({ base, plants, altitudes }: Pick<LitLand, 'base' | 'plants' | 'altitudes'>): boolean {
    return this.land.base === base && this.land.plants === plants && this.land.altitudes === altitudes
  }

  /** The light of a spot in a given year, some plants apart. Null off the grid. */
  at(p: XY, year: number, apart?: (index: number) => boolean): Light | null {
    const { base, cols, rows, cell } = this.land
    const [col, row] = [Math.round(p.x / cell), Math.round(p.y / cell)]
    if (col < 0 || row < 0 || col >= cols || row >= rows) return null
    const i = row * cols + col
    this.open ??= shadowMask(base, cols, rows, cell, this.sun)
    if (!this.open[i]) return { sun: false, by: null }
    const near = this.casters(year).filter((one) => Math.hypot(one.x - p.x, one.y - p.y) <= one.reach && !apart?.(one.index))
    // It stands on what grows there: a clump of perennials is its own sunny top.
    let z = base[i]
    for (const one of near) {
      const d = crownDistance(one.volume, one.bearing, p.x - one.x, p.y - one.y)
      if (d > 1) continue
      // Under the branches of a tree or a bush, the ray says whether they are in the way: south of the trunk, the high sun comes in below them.
      if (!one.covers) z = Math.max(z, one.ground + volumeTop(one.volume, d))
    }
    // Under several crowns at once, the highest is the one that counts.
    let by: Caster | null = null
    for (const one of near) if (one.high > (by?.high ?? -Infinity) && this.shades(one, p, z)) by = one
    return by ? { sun: false, by: by.index } : { sun: true }
  }

  /** The first whole year from `from` its light is not what it was then, and what it becomes; null when it stays as it is. */
  turns(p: XY, from: number, apart?: (index: number) => boolean): { year: number; light: Light } | null {
    const now = this.at(p, from, apart)
    if (!now || (!now.sun && now.by == null)) return null
    for (let year = Math.floor(from) + 1; year <= GROWTH_YEARS; year++) {
      const light = this.at(p, year, apart)
      if (light && light.sun !== now.sun) return { year, light }
    }
    return null
  }

  /**
   * Does the ray that leaves `p` at height `z` towards the sun meet this
   * crown? A crown is the ellipsoid the 3D draws, its underside included, a
   * perennial the upper half of one, a climber the post it goes up.
   */
  private shades({ x, y, ground, volume, bearing }: Caster, p: XY, z: number): boolean {
    const { u, rise } = this
    const [dx, dy] = [p.x - x, p.y - y]
    if (volume.kind === 'column') {
      const along = -(dx * u.x + dy * u.y)
      const beside = Math.hypot(dx + u.x * along, dy + u.y * along)
      if (beside >= volume.radius) return false
      const half = Math.sqrt(volume.radius ** 2 - beside ** 2)
      return along + half > 0 && ground + volume.height > z + Math.max(0, along - half) * rise + EPSILON
    }
    const [centre, half] = volume.kind === 'crown' ? [ground + volume.centre, volume.half] : [ground, volume.height]
    // In its own measures, where it is a ball of one: along the wires of an espalier, across them, up.
    const depth = volume.kind === 'crown' ? volume.depth ?? volume.radius : volume.radius
    const turn = volume.kind === 'crown' && volume.depth != null ? ((bearing ?? ESPALIER_BEARING) * Math.PI) / 180 : 0
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
    const own = (ex: number, ey: number, ez: number) => [(ex * sin - ey * cos) / volume.radius, (ex * cos + ey * sin) / depth, ez / half]
    const from = own(dx, dy, z + EPSILON - centre)
    const way = own(u.x, u.y, rise)
    const a = way[0] ** 2 + way[1] ** 2 + way[2] ** 2
    const b = from[0] * way[0] + from[1] * way[1] + from[2] * way[2]
    const c = from[0] ** 2 + from[1] ** 2 + from[2] ** 2 - 1
    const in2 = b * b - a * c
    // It leaves the crown ahead of the spot: it goes through it.
    return in2 > 0 && (-b + Math.sqrt(in2)) / a > EPSILON
  }

  private casters(year: number): Caster[] {
    const key = Math.round(year * 10) / 10
    const known = this.years.get(key)
    if (known) return known
    const { plants, altitudes, cell } = this.land
    const casters: Caster[] = []
    if (altitudes) {
      plants.forEach((plant, index) => {
        // An AI's draft is not on the map yet: it casts no shade.
        if (plant.draft) return
        const size = sizeAt(plant, key - plant.start)
        if (!size) return
        const volume = volumeOf(plant, size, cell)
        if (!volume || (volume.kind !== 'column' && !inLeaf(plant, JUNE))) return
        const high = volumeTop(volume, 0)
        casters.push({
          index, x: plant.x, y: plant.y, ground: altitudes[index], volume, bearing: plant.bearing,
          covers: shadingCrown(volume), high,
          // On a slope the shadow runs further than on the flat.
          reach: volume.radius + 1.6 * (high / Math.max(0.2, this.rise)) + cell,
        })
      })
    }
    if (this.years.size >= KEPT_YEARS) this.years.delete(this.years.keys().next().value!)
    this.years.set(key, casters)
    return casters
  }
}
