// How a hedge grows: a hedge, a windbreak, a hedge bank or a hedge already
// on the land is a line of shrubs or trees planted `spacing_m` apart on
// `rows` rows. It grows with the curve of the plants (sizeAt, growth.ts),
// from a young whip to the height it is kept at, never a second curve; its
// band of foliage widens with it. The 3D view lines its plants up along it,
// the editor's time strip widens its band and casts its shade, the section
// and the MCP give its height at years 5, 15 and 30. Mirrored in Ruby by
// HedgeGrowth (app/models/hedge_growth.rb); both sides are checked against
// test/fixtures/files/hedge_growth_cases.json. Pure functions.

import { sizeAt, type PlantStrata } from './growth.ts'

export const HEDGE_KINDS = ['hedge', 'windbreak', 'hedge_bank', 'existing_hedge'] as const
export type HedgeKind = (typeof HEDGE_KINDS)[number]

export function isHedgeKind(kind: unknown): kind is HedgeKind {
  return HEDGE_KINDS.includes(kind as HedgeKind)
}

/** What the drawing library gives each kind (config/map_elements.yml), and the height it is kept at once grown. */
const DEFAULTS: Record<HedgeKind, { rows: number; spacingM: number; heightM: number; maturityYears: number; strata: PlantStrata }> = {
  hedge: { rows: 2, spacingM: 1, heightM: 3, maturityYears: 6, strata: 'shrub' },
  hedge_bank: { rows: 2, spacingM: 1, heightM: 3, maturityYears: 6, strata: 'shrub' },
  windbreak: { rows: 3, spacingM: 2, heightM: 10, maturityYears: 35, strata: 'sub_canopy' },
  existing_hedge: { rows: 2, spacingM: 1, heightM: 2, maturityYears: 6, strata: 'shrub' },
}

/** The height a hedge is given as long as no one said it. */
export const usualHeight = (kind: HedgeKind): number => DEFAULTS[kind].heightM

/** A hedge's growth: the height it is kept at, its band's width, its rows and the years it takes. */
export type HedgeGrowth = {
  kind: HedgeKind
  strata: PlantStrata
  heightM: number
  /** Width of its band of foliage once grown (m). */
  widthM: number
  maturityYears: number
  rows: number
  spacingM: number
  /** Distance between two rows (m). */
  rowGapM: number
}

const positive = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null
}

const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits

/**
 * The growth of a hedge of `kind` from its properties, or null for any other
 * element. On a hedge bank, `height_m` and `width_m` are the bank's (earth):
 * its plants keep the kind's height.
 */
export function hedgeGrowth(kind: unknown, properties: Record<string, unknown> | null | undefined): HedgeGrowth | null {
  if (!isHedgeKind(kind)) return null
  const p = properties ?? {}
  const d = DEFAULTS[kind]
  const bank = kind === 'hedge_bank'
  const heightM = (!bank && positive(p.height_m)) || d.heightM
  const rows = Math.min(6, Math.max(1, Math.round(positive(p.rows) ?? d.rows)))
  const spacingM = positive(p.spacing_m) ?? d.spacingM
  const rowGapM = round(Math.min(2, Math.max(0.4, spacingM * 0.6)))
  const widthM = round((!bank && positive(p.width_m)) || Math.max(1.5, (rows - 1) * rowGapM + heightM * 0.4))
  return { kind, strata: d.strata, heightM, widthM, maturityYears: d.maturityYears, rows, spacingM, rowGapM }
}

/** Height and width (m) of the hedge `age` years after its planting ('adult': grown), or null before it. */
export function hedgeSizeAt(growth: HedgeGrowth, age: number | 'adult'): { height: number; width: number } | null {
  const size = sizeAt({ strata: growth.strata, heightM: growth.heightM, spreadM: growth.widthM, maturityYears: growth.maturityYears, training: 'free', graft: null }, age === 'adult' ? 1000 : age)
  return size && { height: size.height, width: size.spread }
}

/**
 * The spread of one of its plants once grown, so that its rows, side by
 * side, fill the band; never less than the gap between two plants, so the
 * hedge stays one line of foliage.
 */
export function hedgePlantSpread(growth: HedgeGrowth): number {
  return round(Math.max(growth.widthM - (growth.rows - 1) * growth.rowGapM, growth.spacingM * 1.2, 0.8))
}

// ---- Along the line (metres on a plane: x east, y north or south) -----------

export type XY = { x: number; y: number }

/** Length of a line (m). */
export function lineLength(line: XY[]): number {
  let total = 0
  for (let i = 1; i < line.length; i++) total += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y)
  return total
}

/**
 * Where the plants of a hedge stand: one every `spacing` metres along the
 * line, on each of its `rows`, the rows side by side `rowGap` apart and
 * staggered as a planter staggers them. At most `limit` plants: past that,
 * the spacing widens evenly (a long windbreak in 3D).
 */
export function hedgePlantSpots(line: XY[], growth: Pick<HedgeGrowth, 'rows' | 'spacingM' | 'rowGapM'>, limit = 400): XY[] {
  const length = lineLength(line)
  if (line.length < 2 || length <= 0) return []
  const rows = Math.max(1, growth.rows)
  const spacing = Math.max(growth.spacingM, (length * rows) / Math.max(1, limit))
  const perRow = Math.floor(length / spacing) + 1
  const spots: XY[] = []
  for (let row = 0; row < rows; row++) {
    const offset = (row - (rows - 1) / 2) * growth.rowGapM
    const shift = row % 2 === 1 ? spacing / 2 : 0
    for (let i = 0; i < perRow; i++) {
      const at = Math.min(length, i * spacing + shift)
      if (i > 0 && at >= length && shift > 0) break
      const spot = pointAlong(line, at, offset)
      if (spot) spots.push(spot)
    }
  }
  return spots
}

/** The point `distance` metres along the line, `offset` metres to its left. */
export function pointAlong(line: XY[], distance: number, offset = 0): XY | null {
  let walked = 0
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length <= 0) continue
    if (walked + length >= distance || i === line.length - 1) {
      const t = Math.min(1, Math.max(0, (distance - walked) / length))
      const ux = (b.x - a.x) / length
      const uy = (b.y - a.y) / length
      return { x: a.x + ux * length * t - uy * offset, y: a.y + uy * length * t + ux * offset }
    }
    walked += length
  }
  return null
}

/** Convex hull of points (monotone chain), counter-clockwise, not closed. */
export function hull(points: XY[]): XY[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (sorted.length < 3) return sorted
  const cross = (o: XY, a: XY, b: XY) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: XY[] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: XY[] = []
  for (const p of sorted.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}

/**
 * The ground a hedge covers or shades, segment by segment (y north): the
 * band of foliage `width` wide around each segment, pushed `from` to `to`
 * metres away along (dx, dy) — the sun's shadow from the foot of the crown
 * to its top. With from = to = 0, the band itself.
 */
export function bandHulls(line: XY[], width: number, push: { dx: number; dy: number; from: number; to: number } = { dx: 0, dy: 0, from: 0, to: 0 }): XY[][] {
  const half = width / 2
  const hulls: XY[][] = []
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length <= 0) continue
    // The crown is round at both ends of the hedge, as the band on the plan.
    const nx = (-(b.y - a.y) / length) * half
    const ny = ((b.x - a.x) / length) * half
    const ex = ((b.x - a.x) / length) * half
    const ey = ((b.y - a.y) / length) * half
    const corners = [
      { x: a.x + nx - ex, y: a.y + ny - ey }, { x: a.x - nx - ex, y: a.y - ny - ey },
      { x: b.x + nx + ex, y: b.y + ny + ey }, { x: b.x - nx + ex, y: b.y - ny + ey },
    ]
    const points = [push.from, push.to].flatMap((k) => corners.map((c) => ({ x: c.x + push.dx * k, y: c.y + push.dy * k })))
    hulls.push(hull(points))
  }
  return hulls
}
