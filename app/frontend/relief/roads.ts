// The roads around a map, laid on the relief: centre lines read from
// OpenStreetMap (GET /maps/:id/relief/roads), joined into whole roads, bent
// smoothly, and given their true place and width where the region publishes
// the edges of its carriageways (Wallonia's PICC), a usual width elsewhere.
// `roadModels.ts` draws them, `traffic.ts` drives on them. No import of
// three.js.

import { toGrid, type GridMeta } from './grid.ts'

export type XY = { x: number; y: number }

/** One road as the server sends it (Providers::Roads). */
export type RoadData = {
  id: string
  kind: string
  name: string | null
  ref: string | null
  points: Array<[number, number]>
  /** OpenStreetMap's nodes, one per point: roads meet where they share one. */
  nodes: number[]
  width: number | null
  lanes: number | null
  /** 1 along the points, -1 against them, 0 both ways. */
  oneway: number
  surface: string | null
  maxspeed: number | null
  bridge: boolean
  tunnel: boolean
}

/** `retry`: OpenStreetMap was busy this time, asking again later usually works. */
export type RoadsResponse = {
  available: boolean; retry?: boolean; attribution: string[]
  roads: RoadData[]
  edges: Array<Array<[number, number]>>
}

/**
 * What a road is made of: asphalt, cobbles or concrete, two ruts in the
 * grass, a trodden strip; and for the paths and rivers drawn on the map
 * (fixtures.ts), gravel, wood chips, mown grass and water.
 */
export type RoadSurface = 'asphalt' | 'paved' | 'ruts' | 'path' | 'gravel' | 'chips' | 'mown' | 'water'

type KindSpec = {
  width: number
  /** Drawing order at a crossing, and what the traffic prefers. */
  rank: number
  surface: RoadSurface
  /** Painted lines: edges and centre, the centre alone, none. */
  marks: 'full' | 'centre' | 'none'
  /** Usual speed in km/h; 0: no car passes there by itself. */
  speed: number
}

export const ROAD_KINDS: Record<string, KindSpec> = {
  motorway: { width: 11, rank: 12, surface: 'asphalt', marks: 'full', speed: 110 },
  trunk: { width: 8, rank: 11, surface: 'asphalt', marks: 'full', speed: 90 },
  primary: { width: 7.5, rank: 10, surface: 'asphalt', marks: 'full', speed: 80 },
  secondary: { width: 7, rank: 9, surface: 'asphalt', marks: 'full', speed: 70 },
  tertiary: { width: 6, rank: 8, surface: 'asphalt', marks: 'centre', speed: 60 },
  unclassified: { width: 4.6, rank: 7, surface: 'asphalt', marks: 'none', speed: 50 },
  residential: { width: 5, rank: 6, surface: 'asphalt', marks: 'none', speed: 40 },
  road: { width: 4.6, rank: 6, surface: 'asphalt', marks: 'none', speed: 40 },
  living_street: { width: 4.6, rank: 5, surface: 'paved', marks: 'none', speed: 20 },
  busway: { width: 4, rank: 5, surface: 'asphalt', marks: 'none', speed: 0 },
  pedestrian: { width: 4, rank: 4, surface: 'paved', marks: 'none', speed: 0 },
  service: { width: 3, rank: 4, surface: 'asphalt', marks: 'none', speed: 0 },
  track: { width: 2.8, rank: 3, surface: 'ruts', marks: 'none', speed: 0 },
  cycleway: { width: 2.2, rank: 2, surface: 'asphalt', marks: 'none', speed: 0 },
  bridleway: { width: 1.6, rank: 1, surface: 'path', marks: 'none', speed: 0 },
  footway: { width: 1.4, rank: 1, surface: 'path', marks: 'none', speed: 0 },
  path: { width: 1.1, rank: 1, surface: 'path', marks: 'none', speed: 0 },
}
const HARD = new Set(['asphalt', 'chipseal', 'metal'])
const PAVED = new Set(['paved', 'concrete', 'concrete:plates', 'concrete:lanes', 'paving_stones', 'sett', 'cobblestone', 'unhewn_cobblestone', 'bricks'])
const LOOSE = new Set(['unpaved', 'gravel', 'fine_gravel', 'compacted', 'pebblestone', 'ground', 'dirt', 'earth', 'grass', 'mud', 'sand', 'grass_paver', 'woodchips'])

/** A road ready to draw and to drive on, in grid metres, resampled every STEP_M or so. */
export type Road = {
  id: string
  kind: string
  spec: KindSpec
  surface: RoadSurface
  points: XY[]
  /** Metres from the start, at each point. */
  along: number[]
  /** Half the carriageway, at each point. */
  half: number[]
  /** The nodes at its two ends, and those it passes with the metre where it does. */
  start: number
  end: number
  nodes: Array<{ id: number; at: number }>
  oneway: number
  maxspeed: number | null
  bridge: boolean
}

export const STEP_M = 2
/** Beyond the terrain, a road is cut. */
const MARGIN_M = 3
/** How far from its centre line a road's measured edge can be. */
const EDGE_REACH_M = 9
const MAX_ROWS = 40_000

const distance = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y)
const last = <T>(list: readonly T[]) => list[list.length - 1]
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

export function surfaceOf(data: Pick<RoadData, 'kind' | 'surface'>): RoadSurface {
  const usual = ROAD_KINDS[data.kind].surface
  if (!data.surface) return usual
  if (HARD.has(data.surface)) return 'asphalt'
  if (PAVED.has(data.surface)) return 'paved'
  if (LOOSE.has(data.surface)) return ROAD_KINDS[data.kind].width >= 2.5 ? 'ruts' : 'path'
  return usual
}

type Chain = { data: RoadData; points: XY[]; nodes: number[] }

/** The same road carries on: worth one drawing, so that its lines never break. */
function alike(a: RoadData, b: RoadData) {
  return a.kind === b.kind && a.oneway === b.oneway && !a.bridge && !b.bridge && surfaceOf(a) === surfaceOf(b)
}

/** Ways that continue one another (OpenStreetMap cuts a road at every change of a tag) joined end to end. */
function joined(chains: Chain[]): Chain[] {
  const uses = new Map<number, number>()
  for (const chain of chains) chain.nodes.forEach((node, i) => uses.set(node, (uses.get(node) ?? 0) + (i === 0 || i === chain.nodes.length - 1 ? 1 : 2)))
  const open = new Set(chains)
  const out: Chain[] = []
  const reversed = (chain: Chain): Chain => ({
    data: { ...chain.data, oneway: -chain.data.oneway || 0 }, points: [...chain.points].reverse(), nodes: [...chain.nodes].reverse(),
  })
  for (const first of chains) {
    if (!open.delete(first)) continue
    let current = first
    for (const side of ['end', 'start'] as const) {
      for (;;) {
        const node = side === 'end' ? last(current.nodes) : current.nodes[0]
        // Two ends and nothing else: no crossing here.
        if (uses.get(node) !== 2 || current.nodes[0] === last(current.nodes)) break
        let next: Chain | null = null
        for (const other of open) {
          const at = other.nodes[0] === node ? 'start' : last(other.nodes) === node ? 'end' : null
          if (!at) continue
          const turned = (at === 'start') === (side === 'end') ? other : reversed(other)
          if (alike(current.data, turned.data)) {
            next = turned
            open.delete(other)
          }
          break
        }
        if (!next) break
        const [a, b] = side === 'end' ? [current, next] : [next, current]
        const data = { ...current.data, maxspeed: current.data.maxspeed ?? next.data.maxspeed, width: current.data.width ?? next.data.width }
        current = { data, points: [...a.points, ...b.points.slice(1)], nodes: [...a.nodes, ...b.nodes.slice(1)] }
      }
    }
    out.push(current)
  }
  return out
}

/** Metres from the first point, at each point. */
export function lengths(points: readonly XY[]): number[] {
  const along = [0]
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + distance(points[i - 1], points[i]))
  return along
}

/** A line's points every `step` metres or so, its two ends kept. */
export function resample(points: readonly XY[], step: number): XY[] {
  const along = lengths(points)
  const total = along[along.length - 1]
  const count = Math.max(1, Math.round(total / step))
  const out: XY[] = []
  let k = 0
  for (let i = 0; i <= count; i++) {
    const at = (total * i) / count
    while (k < points.length - 2 && along[k + 1] < at) k++
    const span = along[k + 1] - along[k]
    const t = span > 0 ? clamp((at - along[k]) / span, 0, 1) : 0
    out.push({ x: points[k].x + (points[k + 1].x - points[k].x) * t, y: points[k].y + (points[k + 1].y - points[k].y) * t })
  }
  return out
}

/** The corners of a line of even points rounded off, its two ends kept. */
export function smooth(points: readonly XY[], passes: number): XY[] {
  let current = [...points]
  for (let pass = 0; pass < passes; pass++) {
    current = current.map((p, i) => {
      if (i === 0 || i === current.length - 1) return p
      const a = current[i - 1]
      const b = current[i + 1]
      return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 }
    })
  }
  return current
}

/** The direction of a line at each of its points (unit vectors). */
export function headings(points: readonly XY[]): XY[] {
  return points.map((_, i) => {
    const a = points[Math.max(0, i - 1)]
    const b = points[Math.min(points.length - 1, i + 1)]
    const length = distance(a, b) || 1
    return { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
  })
}

/** Segments found quickly by place. */
class SegmentIndex<T> {
  private cells = new Map<string, Array<{ a: XY; b: XY; owner: T }>>()
  private size: number

  constructor(size: number) {
    this.size = size
  }

  add(a: XY, b: XY, owner: T) {
    const { size } = this
    for (let c = Math.floor(Math.min(a.x, b.x) / size); c <= Math.floor(Math.max(a.x, b.x) / size); c++) {
      for (let r = Math.floor(Math.min(a.y, b.y) / size); r <= Math.floor(Math.max(a.y, b.y) / size); r++) {
        const key = `${c}:${r}`
        const cell = this.cells.get(key)
        if (cell) cell.push({ a, b, owner })
        else this.cells.set(key, [{ a, b, owner }])
      }
    }
  }

  /** Every segment within a cell's size of a point (some twice). */
  *near(p: XY) {
    const c = Math.floor(p.x / this.size)
    const r = Math.floor(p.y / this.size)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) yield* this.cells.get(`${c + i}:${r + j}`) ?? []
  }
}

/** How far along `direction` (either way) a segment is crossed, or null. */
function crossing(p: XY, direction: XY, a: XY, b: XY): number | null {
  const ex = b.x - a.x
  const ey = b.y - a.y
  const det = direction.x * ey - direction.y * ex
  // Nearly along the direction: the end of a carriageway, not its edge.
  if (Math.abs(det) < 0.5 * Math.hypot(ex, ey)) return null
  const t = ((a.x - p.x) * ey - (a.y - p.y) * ex) / det
  const u = ((a.x - p.x) * direction.y - (a.y - p.y) * direction.x) / det
  return u >= 0 && u <= 1 ? t : null
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1]
}

/** Each value replaced by the median of its neighbourhood, the unknown ones taken from the nearest known. */
function steadied(values: Array<number | null>, reach: number): number[] | null {
  if (!values.some((v) => v !== null)) return null
  const known = values.map((_, i) => {
    const around = values.slice(Math.max(0, i - reach), i + reach + 1).filter((v): v is number => v !== null)
    return around.length ? median(around) : null
  })
  const even: number[] = []
  // Unknown: the last known value carries on, and the first one reaches back.
  let carried = known.find((v) => v !== null)!
  for (const v of known) even.push((carried = v ?? carried))
  return even.map((_, i) => {
    const around = even.slice(Math.max(0, i - 2), i + 3)
    return around.reduce((sum, v) => sum + v, 0) / around.length
  })
}

/**
 * A road moved between its measured edges: at each point, the nearest edge on
 * either side gives the middle and the width. Where none is found (a
 * crossing, a farm track), the neighbouring ones carry on.
 */
function fitted(points: XY[], usual: number, edges: SegmentIndex<null>): { points: XY[]; half: number[] } {
  const directions = headings(points)
  const middles: Array<number | null> = []
  const widths: Array<number | null> = []
  points.forEach((p, i) => {
    const side = { x: -directions[i].y, y: directions[i].x }
    let left = -Infinity
    let right = Infinity
    for (const { a, b } of edges.near(p)) {
      const t = crossing(p, side, a, b)
      if (t === null || Math.abs(t) > EDGE_REACH_M) continue
      if (t < 0) left = Math.max(left, t)
      else right = Math.min(right, t)
    }
    const width = right - left
    // A gutter found instead of the edge, or the edge of the road across.
    const likely = width >= Math.max(2, usual * 0.55) && width <= usual * 1.9
    middles.push(likely ? (left + right) / 2 : null)
    widths.push(likely ? width : null)
  })
  const found = widths.filter((w) => w !== null).length
  const middle = steadied(middles, 4)
  const width = steadied(widths, 6)
  if (!middle || !width || found < Math.max(3, points.length * 0.2)) return { points, half: points.map(() => usual / 2) }
  return {
    points: points.map((p, i) => ({ x: p.x - directions[i].y * middle[i], y: p.y + directions[i].x * middle[i] })),
    half: width.map((w) => w / 2),
  }
}

/** The parts of a line inside the terrain, each at least two points. */
function clipped(chain: Chain, width: number, depth: number): Array<{ points: XY[]; from: number }> {
  const inside = (p: XY) => p.x >= -MARGIN_M && p.y >= -MARGIN_M && p.x <= width + MARGIN_M && p.y <= depth + MARGIN_M
  const parts: Array<{ points: XY[]; from: number }> = []
  let part: { points: XY[]; from: number } | null = null
  chain.points.forEach((p, i) => {
    if (!inside(p)) {
      part = null
      return
    }
    if (!part) parts.push((part = { points: [], from: i }))
    part.points.push(p)
  })
  return parts.filter((p) => p.points.length > 1)
}

/** The roads of the terrain, ready to draw, the narrowest first (a wider one is drawn over it). */
export function layRoads(meta: GridMeta, response: Pick<RoadsResponse, 'roads' | 'edges'>): Road[] {
  const width = (meta.cols - 1) * meta.cellSizeM
  const depth = (meta.rows - 1) * meta.cellSizeM
  const edges = new SegmentIndex<null>(EDGE_REACH_M)
  for (const line of response.edges) {
    const points = line.map((p) => toGrid(meta, p))
    for (let i = 0; i + 1 < points.length; i++) edges.add(points[i], points[i + 1], null)
  }
  const chains = joined(response.roads
    .filter((road) => ROAD_KINDS[road.kind] && !road.tunnel)
    .map((data) => ({ data, points: data.points.map((p) => toGrid(meta, p)), nodes: data.nodes })))

  const out: Road[] = []
  let rows = 0
  for (const chain of chains) {
    const { data } = chain
    const spec = ROAD_KINDS[data.kind]
    const usual = data.width ?? (data.lanes && spec.rank >= 5 ? Math.max(spec.width * 0.7, data.lanes * 3.1) : spec.width)
    // Resampled whole, so that a cut at the terrain's edge falls exactly there.
    const sourceAlong = lengths(chain.points)
    const even: Chain = { ...chain, points: smooth(resample(chain.points, STEP_M), 4) }
    const total = sourceAlong[sourceAlong.length - 1]
    if (total < 1) continue
    const stepOf = total / (even.points.length - 1)
    for (const { points, from } of clipped(even, width, depth)) {
      if ((rows += points.length) > MAX_ROWS) return sorted(out)
      const fit = data.width || spec.rank < 4 ? { points, half: points.map(() => usual / 2) } : fitted(points, usual, edges)
      const low = from * stepOf
      const high = (from + points.length - 1) * stepOf
      const whole = from === 0 && points.length === even.points.length
      out.push({
        id: whole ? data.id : `${data.id}-${from}`, kind: data.kind, spec, surface: surfaceOf(data),
        points: fit.points, half: fit.half, along: lengths(fit.points),
        // -1: cut by the edge of the terrain.
        start: from === 0 ? chain.nodes[0] : -1,
        end: from + points.length === even.points.length ? chain.nodes[chain.nodes.length - 1] : -1,
        nodes: chain.nodes.flatMap((id, i) => (sourceAlong[i] >= low - 1e-6 && sourceAlong[i] <= high + 1e-6 ? [{ id, at: sourceAlong[i] - low }] : [])),
        oneway: data.oneway, maxspeed: data.maxspeed, bridge: data.bridge,
      })
    }
  }
  return sorted(out)
}

function sorted(roads: Road[]): Road[] {
  return roads.sort((a, b) => a.spec.rank - b.spec.rank)
}

/** The point of a road at a metre along it. */
export function pointAt(road: Pick<Road, 'points' | 'along'>, at: number): XY {
  const { points, along } = road
  let low = 0
  let high = along.length - 1
  while (high - low > 1) {
    const mid = (low + high) >> 1
    if (along[mid] <= at) low = mid
    else high = mid
  }
  const span = along[high] - along[low]
  const t = span > 0 ? clamp((at - along[low]) / span, 0, 1) : 0
  return { x: points[low].x + (points[high].x - points[low].x) * t, y: points[low].y + (points[high].y - points[low].y) * t }
}

/** What stays painted at each point of a road: its left edge, its centre, its right edge (1 or 0). */
export type Marks = { left: number[]; centre: number[]; right: number[] }

/** The painted lines stop where another street opens or crosses. */
export function roadMarks(roads: readonly Road[]): Map<Road, Marks> {
  const out = new Map<Road, Marks>()
  const marked = roads.filter((road) => road.spec.marks !== 'none' && road.surface === 'asphalt')
  if (!marked.length) return out
  const others = new SegmentIndex<{ road: Road; half: number }>(16)
  for (const road of roads) {
    if (road.spec.rank < 5) continue
    for (let i = 0; i + 1 < road.points.length; i++) others.add(road.points[i], road.points[i + 1], { road, half: road.half[i] })
  }
  const covered = (p: XY, by: Road, within: (half: number, road: Road) => number) => {
    for (const { a, b, owner } of others.near(p)) {
      if (owner.road === by) continue
      const reach = within(owner.half, owner.road)
      const dx = b.x - a.x
      const dy = b.y - a.y
      const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
      if (Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t) < reach) return true
    }
    return false
  }
  for (const road of marked) {
    const directions = headings(road.points)
    const marks: Marks = { left: [], centre: [], right: [] }
    road.points.forEach((p, i) => {
      const edge = road.half[i]
      const at = (offset: number): XY => ({ x: p.x - directions[i].y * offset, y: p.y + directions[i].x * offset })
      marks.left.push(covered(at(-edge), road, (half) => half + 0.6) ? 0 : 1)
      marks.right.push(covered(at(edge), road, (half) => half + 0.6) ? 0 : 1)
      // Only a road as big as this one interrupts its centre line.
      marks.centre.push(covered(p, road, (half, other) => (other.spec.rank >= road.spec.rank ? half : 0)) ? 0 : 1)
    })
    out.set(road, marks)
  }
  return out
}

/** Where streets meet: a round of asphalt under them fills the corner between two ends. */
export function roadJoints(roads: readonly Road[]): Array<{ at: XY; radius: number; road: Road }> {
  const meets = new Map<number, Array<{ road: Road; at: number }>>()
  for (const road of roads) {
    if (road.spec.rank < 3) continue
    for (const { id, at } of road.nodes) meets.set(id, [...(meets.get(id) ?? []), { road, at }])
  }
  return [...meets.values()].filter((list) => list.length > 1).flatMap((list) => list.map(({ road, at }) => {
    const length = road.along[road.along.length - 1]
    const index = clamp(Math.round((at / (length || 1)) * (road.half.length - 1)), 0, road.half.length - 1)
    return { at: pointAt(road, at), radius: road.half[index], road }
  }))
}
