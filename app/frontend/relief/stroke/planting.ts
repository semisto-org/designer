// Plants set by the stroke: one where the hand taps, a row along a line, a
// patch filled inside a loop, each at the distance the species asks for once
// grown. Pure, in grid metres, tested in test/frontend/relief.

import type { PlantStrata } from '../growth.ts'
import type { Spot } from './drain.ts'

/** Crowns grown this share of their width apart just touch: a row closes, nobody is crowded out. */
const TOUCHING = 0.92
/** What the lowest plants are set at, whatever their sheet says (m). */
const LEAST: Partial<Record<PlantStrata, number>> = { herbaceous: 0.3, ground_cover: 0.25, root: 0.3, aquatic: 0.3 }
const LEAST_WOODY = 0.6
/** A stroke sets at most this many plants one by one. */
export const ROW_LIMIT = 60
/** The 3D shows this many plants of a patch (scenePlants). */
export const PATCH_SHOWN = 600

/** How far apart two plants of a species stand (m), to the nearest 5 cm. */
export function spacingOf(spreadM: number, strata: PlantStrata): number {
  return Math.round(Math.max(LEAST[strata] ?? LEAST_WOODY, spreadM * TOUCHING) * 20) / 20
}

export function lengthOf(line: readonly Spot[]): number {
  let total = 0
  for (let i = 1; i < line.length; i++) total += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y)
  return total
}

/** The hand's line without its tremor: rounded corners, points `step` metres apart. */
export function softened(line: readonly Spot[], step: number, rounds = 2): Spot[] {
  let out = everyStep(line, step)
  for (let k = 0; k < rounds; k++) {
    out = out.map((p, i) => (i === 0 || i === out.length - 1 ? p
      : { x: (out[i - 1].x + 2 * p.x + out[i + 1].x) / 4, y: (out[i - 1].y + 2 * p.y + out[i + 1].y) / 4 }))
  }
  return out
}

/**
 * The hand's way as it goes, steadied: each new point pulls the line a part
 * of the way, and what is behind never moves again, so that a plant already
 * shown keeps its place.
 */
export class SteadyLine {
  readonly points: Spot[] = []
  private pull: Spot | null = null

  add(p: Spot, step: number) {
    this.pull = this.pull ? { x: this.pull.x + (p.x - this.pull.x) * 0.4, y: this.pull.y + (p.y - this.pull.y) * 0.4 } : p
    const last = this.points[this.points.length - 1]
    if (!last || Math.hypot(this.pull.x - last.x, this.pull.y - last.y) >= step) this.points.push(this.pull)
  }

  /** Up to the hand itself. */
  to(p: Spot): Spot[] {
    const last = this.points[this.points.length - 1]
    return last && Math.hypot(p.x - last.x, p.y - last.y) > 1e-6 ? [...this.points, p] : [...this.points]
  }
}

/** The same, round: the first point is as good as any other. */
export function softenedRing(ring: readonly Spot[], count: number, rounds = 2): Spot[] {
  const closed = [...ring, ring[0]]
  const total = lengthOf(closed)
  if (!(total > 0)) return [...ring]
  let out = everyStep(closed, total / count).slice(0, -1)
  for (let k = 0; k < rounds; k++) {
    const n = out.length
    out = out.map((p, i) => {
      const [a, b] = [out[(i + n - 1) % n], out[(i + 1) % n]]
      return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 }
    })
  }
  return out
}

/** Points evenly spread along a line, about `step` metres apart, both ends kept. */
function everyStep(line: readonly Spot[], step: number): Spot[] {
  const total = lengthOf(line)
  if (line.length < 2 || !(total > 0)) return [...line]
  const count = Math.max(1, Math.round(total / step))
  return alongAt(line, Array.from({ length: count + 1 }, (_, k) => (total * k) / count))
}

/** The points of a line at the given distances from its start (m), growing. */
function alongAt(line: readonly Spot[], distances: readonly number[]): Spot[] {
  const out: Spot[] = []
  let i = 0
  let before = 0
  for (const target of distances) {
    let side = Math.hypot(line[i + 1].x - line[i].x, line[i + 1].y - line[i].y)
    while (i < line.length - 2 && before + side < target) {
      before += side
      i++
      side = Math.hypot(line[i + 1].x - line[i].x, line[i + 1].y - line[i].y)
    }
    const t = side ? Math.min(1, Math.max(0, (target - before) / side)) : 0
    out.push({ x: line[i].x + (line[i + 1].x - line[i].x) * t, y: line[i].y + (line[i + 1].y - line[i].y) * t })
  }
  return out
}

/** Where the plants of a row stand, the first under the start of the line: a plant never moves while the line grows. */
export function rowSpots(line: readonly Spot[], spacing: number, limit = ROW_LIMIT): Spot[] {
  if (!line.length) return []
  const total = lengthOf(line)
  if (line.length < 2 || !(total > 0)) return [line[0]]
  const count = Math.min(limit, Math.floor(total / spacing + 1e-6) + 1)
  return alongAt(line, Array.from({ length: count }, (_, k) => k * spacing))
}

export function areaOf(ring: readonly Spot[]): number {
  let twice = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) twice += ring[j].x * ring[i].y - ring[i].x * ring[j].y
  return Math.abs(twice) / 2
}

/**
 * The ground inside an outline (m², [lng, lat] points) as PostGIS measures it
 * on the ellipsoid, to the tenth as PlantedQuantities keeps it: measured on a
 * sphere, a carpet counted 97 plants on its tag and 98 in the palette.
 */
export function groundArea(ring: readonly (readonly number[])[]): number {
  const [a, e2] = [6_378_137, 0.00669437999014]
  const rad = Math.PI / 180
  const [lng0, lat0] = ring[0]
  const lat = (Math.min(...ring.map((p) => p[1])) + Math.max(...ring.map((p) => p[1]))) / 2 * rad
  const w = Math.sqrt(1 - e2 * Math.sin(lat) ** 2)
  const [east, north] = [(a / w) * Math.cos(lat) * rad, ((a * (1 - e2)) / w ** 3) * rad]
  return Math.round(areaOf(ring.map(([lng, y]) => ({ x: (lng - lng0) * east, y: (y - lat0) * north }))) * 10) / 10
}

/**
 * Plants per m² of a patch, by layer: the server's own reference
 * (StrataDensity.default_for), so that a species has one same density in a
 * loop drawn here, on its sheet and on the flat map. A Rails test reads this
 * table against it.
 */
export const DENSITY: Record<PlantStrata, number> = { canopy: 0.03, sub_canopy: 0.17, shrub: 0.63, herbaceous: 0.95, ground_cover: 6, vine: 0.06, root: 3.16, aquatic: 1 }

/** How many plants a patch counts: the server's own rounding (quantity = density × area). */
export function patchCount(areaM2: number, density: number): number {
  return Math.round(density * areaM2)
}
