// How what the hand draws looks on the land: the level line in pencil, the
// water that comes to a swale, the crowns and the shade of a plant. Each
// figure is worked out once and drawn again at every image of the view.

import type { FitLevel } from '../plantFit.ts'
import { GROWTH_YEARS, sizeAt, type ScenePlant } from '../growth.ts'
import { sunPosition, type SunPosition } from '../sun.ts'
import { EARTH, FITS, LEAF, LEAF_LIGHT, PAPER, PENCIL, SHADE, SHADE_LIGHT, WASH, WATER, WATER_LIGHT } from './colours.ts'
import type { Catchment, Spot } from './drain.ts'
import { daySuns, dayShade, middaySuns, ringAround } from './halo.ts'
import type { StrokeLand } from './land.ts'
import type { Paper, Standing } from './paper.ts'
import type { Px } from './recognise.ts'
import type { Spot3 } from './sight.ts'
import { bankOf, WORKS, type WaterShape } from './waterStroke.ts'

/** A hair above the ground, so that a line drawn on a slope reads as lying on it. */
const LIFT = 0.05
/** Lower than this (m), a plant hides nothing of the paint. */
const HIDES_M = 1.2

export type Words = { december: string; june: string }

/** What one plant will take: its crown at the year shown and at thirty, the ground it shades. */
type Halo = { crown: Spot3[]; grown: Spot3[] | null; december: Spot3[]; june: Spot3[] }

export class Drawings {
  private readonly land: StrokeLand
  /** The whole day for one plant, its middle for several: their long shadows would cover everything. */
  private readonly suns: Record<'day' | 'midday', { december: SunPosition[]; june: SunPosition[] }>
  private readonly lifted = new WeakMap<object, Spot3[][]>()
  private readonly halos = new Map<string, Halo>()
  private garden: { plants: readonly ScenePlant[]; year: number; standing: Standing[] } | null = null
  private readonly feet = new Map<ScenePlant, Spot3>()

  constructor(land: StrokeLand) {
    this.land = land
    const [lng, lat] = land.location
    const year = new Date().getUTCFullYear()
    const day = { december: daySuns(year, 12, 21, lat, lng, sunPosition), june: daySuns(year, 6, 21, lat, lng, sunPosition) }
    this.suns = { day, midday: { december: middaySuns(day.december), june: middaySuns(day.june) } }
  }

  /** The ground changed (a work dug): what was laid on it is laid again. */
  forget() {
    this.halos.clear()
    this.feet.clear()
    this.garden = null
  }

  private z(p: Spot): number {
    const z = this.land.altitude(p)
    return (Number.isFinite(z) ? z : 0) + LIFT
  }

  up(points: readonly Spot[]): Spot3[] { return points.map((p) => ({ x: p.x, y: p.y, z: this.z(p) })) }

  /** The trees and tall shrubs of the garden at the year shown. */
  private standing(): Standing[] {
    const plants = this.land.plants()
    const year = this.land.year()
    if (this.garden?.plants === plants && this.garden.year === year) return this.garden.standing
    if (this.garden?.plants !== plants) this.feet.clear()
    const standing = plants.flatMap((plant) => {
      let foot = this.feet.get(plant)
      if (!foot) this.feet.set(plant, (foot = { x: plant.x, y: plant.y, z: this.z(plant) }))
      return standingOf(plant, foot, year)
    })
    this.garden = { plants, year, standing }
    return standing
  }

  // ---- Water ------------------------------------------------------------------

  /** The land whose water comes here, in pale blue. */
  wash(paper: Paper, catchment: Catchment, alpha = 1) {
    let rings = this.lifted.get(catchment)
    if (!rings) this.lifted.set(catchment, (rings = catchment.rings.map((ring) => this.up(ring))))
    paper.area(rings, { color: WASH, alpha: 0.3 * alpha, rim: 14, edge: { color: WATER_LIGHT, width: 1.4, alpha: 0.85 * alpha } }, true)
    paper.behind(this.standing())
  }

  /** The level line the swale can follow, in dashed pencil. */
  guide(paper: Paper, line: readonly Spot[], alpha = 1) {
    if (line.length > 1) paper.line(this.up(line), { color: PAPER, width: 1.8, dash: [7, 7], alpha: 0.9 * alpha, edge: 1.6, edgeColor: PENCIL })
  }

  work(paper: Paper, shape: WaterShape, alpha = 1) {
    if (shape.kind === 'pond') {
      paper.area([shape.points], { color: WATER, alpha: 0.72 * alpha, rim: 9, edge: { color: WATER_LIGHT, width: 2.4, alpha, edge: 2 } })
      return
    }
    if (shape.points.length < 2) return
    paper.line(bankOf(shape.points, (p) => this.z(p)), { color: EARTH, width: 3.5, metres: 0.8, alpha: 0.95 * alpha })
    paper.line(shape.points, { color: WATER, width: 5, metres: WORKS.swale.width_m, alpha, edge: 2.5 })
    paper.line(shape.points, { color: WATER_LIGHT, width: 1.4, alpha: 0.8 * alpha })
  }

  /** What the hand traced itself, before the land takes it. */
  pencil(paper: Paper, points: readonly Spot[], alpha = 1) {
    if (points.length > 1) paper.line(this.up(points), { color: PENCIL, width: 2.6, alpha, edge: 2.6 })
  }

  /** From the hand to where its swale really is. */
  leash(paper: Paper, from: Px, to: Px) {
    if (Math.hypot(to.x - from.x, to.y - from.y) > 16) paper.trail([from, to], { color: PAPER, width: 1.4, alpha: 0.75, dash: [2, 5] })
  }

  // ---- Plants -----------------------------------------------------------------

  private haloOf(plant: ScenePlant, spot: Spot, year: number, hours: 'day' | 'midday'): Halo {
    const age = Math.max(0, year - plant.start)
    const key = `${spot.x.toFixed(2)} ${spot.y.toFixed(2)} ${age.toFixed(2)} ${plant.heightM} ${plant.spreadM} ${plant.strata} ${hours}`
    let halo = this.halos.get(key)
    if (halo) return halo
    const now = sizeAt(plant, age) ?? sizeAt(plant, 0)
    const last = sizeAt(plant, Math.max(age, GROWTH_YEARS - Math.max(0, plant.start)))
    const radius = Math.max(0.15, (now?.spread ?? 1) / 2)
    const foot = this.land.altitude(spot)
    const falls = (p: Spot) => { const z = this.land.altitude(p); return Number.isFinite(z) ? foot - z : 0 }
    const shade = (suns: SunPosition[]) => this.up(dayShade(spot, radius, now?.height ?? 1, suns, falls))
    halo = {
      crown: this.up(ringAround(spot, radius)),
      grown: last && last.spread / 2 > radius * 1.05 ? this.up(ringAround(spot, last.spread / 2)) : null,
      december: shade(this.suns[hours].december), june: shade(this.suns[hours].june),
    }
    if (this.halos.size > 400) this.halos.clear()
    this.halos.set(key, halo)
    return halo
  }

  /** Around plants in hand: where they will shade, the crown they have at the year shown, the one they will have. */
  halo(paper: Paper, plant: ScenePlant, spots: readonly Spot[], year: number, { level, words, alpha = 1 }: {
    /** How well each suits its place, by its rank. */
    level: (index: number) => FitLevel
    words?: Words | null
    alpha?: number
  }) {
    if (!spots.length) return
    const one = spots.length === 1
    const halos = spots.map((spot) => this.haloOf(plant, spot, year, one ? 'day' : 'midday'))
    paper.area(halos.map((h) => h.december), { color: SHADE, alpha: (one ? 0.34 : 0.26) * alpha, ...(one ? { edge: { color: SHADE_LIGHT, width: 1.5, dash: [8, 6], alpha: 0.95 * alpha } } : {}) })
    paper.area(halos.map((h) => h.june), { color: LEAF, alpha: 0.4 * alpha, ...(one ? { edge: { color: LEAF_LIGHT, width: 1.5, alpha: 0.95 * alpha } } : {}) })
    const feet = this.up(spots)
    paper.behind([...this.standing(), ...feet.flatMap((foot) => standingOf(plant, foot, year))])
    for (const h of halos) if (h.grown) paper.line(h.grown, { color: PAPER, width: 1.6, dash: [6, 6], alpha: 0.9 * alpha }, true)
    halos.forEach((h, i) => paper.ring(h.crown, { color: FITS[level(i)], width: 2.6, alpha, edge: 2 }))
    if (!one || !words) return
    paper.tag(words.december, feet[0], halos[0].december, SHADE)
    paper.tag(words.june, feet[0], halos[0].june, LEAF)
  }

  /** A patch filling up: its outline, and the crown of each plant it takes. */
  patch(paper: Paper, plant: ScenePlant, ring: readonly Spot[], spots: readonly Spot[], year: number, alpha = 1) {
    const size = sizeAt(plant, Math.max(0, year - plant.start))
    const radius = Math.max(0.12, (size?.spread ?? 0.5) / 2)
    paper.area([this.up(ring)], { color: LEAF_LIGHT, alpha: 0.2 * alpha, rim: 10, edge: { color: LEAF_LIGHT, width: 2.2, alpha, edge: 2 } })
    paper.dots(this.up(spots), radius, { color: LEAF_LIGHT, alpha: 0.42 * alpha, rim: PAPER })
  }

  /** The line a row follows. */
  row(paper: Paper, line: readonly Spot[], alpha = 1) {
    if (line.length > 1) paper.line(this.up(line), { color: LEAF_LIGHT, width: 2.4, alpha: 0.9 * alpha, edge: 2 })
  }
}

function standingOf(plant: ScenePlant, foot: Spot3, year: number): Standing[] {
  const size = sizeAt(plant, Math.max(0, year - plant.start))
  if (!size || size.height < HIDES_M || year < plant.start) return []
  return [{ foot, height: size.height, radius: size.spread / 2, trunk: plant.form === 'tree' ? 0.2 : 0 }]
}
