// What stands around what the hand draws or carries, read once per map and
// year, and the marks on the land that show what is too close (rules: near.ts).

import { linesOf } from '../arrange.ts'
import { toGrid } from '../grid.ts'
import { sizeAt, type ScenePlant } from '../growth.ts'
import type { MapFeature } from '@/types'
import { FITS, PENCIL } from './colours.ts'
import type { Spot } from './drain.ts'
import type { StrokeLand } from './land.ts'
import { boxOf, near, thingsOf, type Close, type Sort, type Thing } from './near.ts'
import type { Paper } from './paper.ts'
import type { Spot3, Sight } from './sight.ts'

/** A long row or a patch is looked at in so many of its plants. */
const MOST = 40

export class Neighbours {
  private readonly land: StrokeLand
  private readonly nameOf: (feature: MapFeature) => string
  private kept: { features: readonly MapFeature[]; year: number; things: Thing[] } | null = null

  constructor(land: StrokeLand, nameOf: (feature: MapFeature) => string) {
    this.land = land
    this.nameOf = nameOf
  }

  /** `from`: the year of the plan one is in; crowns are followed from there on. */
  closes(own: readonly Thing[], year: number, from: number): Close[] {
    if (!own.length) return []
    const features = this.land.features()
    if (this.kept?.features !== features || this.kept.year !== year) {
      this.kept = { features, year, things: thingsOf(features, (one) => linesOf(one.geometry, (p) => toGrid(this.land.meta, p)), this.land.grown(year), this.nameOf) }
    }
    return near(own, this.kept.things, { kindly: own.length === 1, from, until: year })
  }
}

/** What is being drawn, as its neighbours meet it. */
export const drawnThing = (sort: Sort, kind: string, line: readonly Spot[], closed: boolean, width = 0): Thing => (
  { id: 0, sort, kind, name: '', line, closed, half: width / 2, crown: 0, strata: null, box: boxOf(line) }
)

export function plantThings(plant: ScenePlant, spots: readonly Spot[], year: number): Thing[] {
  const size = sizeAt(plant, Math.max(0, year - plant.start))
  const tall = plant.form === 'tree' || (size?.height ?? 0) >= 3
  const every = Math.ceil(spots.length / MOST)
  const crownIn = (at: number) => (sizeAt(plant, at - plant.start)?.spread ?? 0) / 2
  return spots.filter((_, i) => i % every === 0).map((spot) => ({ ...drawnThing(tall ? 'tree' : 'shrub', 'plant', [spot], false), crown: (size?.spread ?? 1) / 2, crownIn, strata: plant.strata }))
}

/** Two things too close: the way between them, its length, in the colour of the trouble. */
export function paintCloses(paper: Paper, sight: Sight, closes: readonly Close[], up: (p: Spot) => Spot3, words: (metres: number) => string) {
  for (const { tone, metres, from, to, rule } of closes) {
    // Two storeys that meet: said in words, nothing to mark on the land.
    if (rule === 'touch') continue
    const color = tone === 'bad' ? FITS.poor : tone === 'warn' ? FITS.fair : PENCIL
    const [a, b] = [up(from), up(to)]
    if (metres < 0.05 || rule.startsWith('crosses') || rule === 'overlaps') { paper.dot(a, 6.5, color); continue }
    paper.line([a, b], { color, width: 2.6, dash: [5, 5], edge: 2.4 })
    paper.dot(b, 3.5, color)
    if (sight.metre(a) * metres > 26) paper.aside(words(metres), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, b, color)
  }
}
