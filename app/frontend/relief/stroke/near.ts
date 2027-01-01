// What stands too close to what one draws or carries, and why it matters: a
// tree whose leaves would fall in the pond, a path that cuts a swale, a trench
// over a cable. Rules of thumb of Semisto's gardeners, said with their reason
// and never forbidding anything. Pure, in grid metres, tested in
// test/frontend/relief.

import type { MapFeature } from '@/types'
import { inside } from '../shapeTool.ts'
import { tankAcross } from '../tank.ts'
import type { Spot } from './drain.ts'

/** What an element is to its neighbours; what has no say is left out. */
export type Sort = 'tree' | 'shrub' | 'pond' | 'works' | 'building' | 'path' | 'cable' | 'bed' | 'dry'

type Box = [west: number, north: number, east: number, south: number]
export type Thing = {
  id: number
  sort: Sort
  kind: string
  name: string
  /** A point, a line, or an outline (`closed`, its first point not repeated). */
  line: readonly Spot[]
  closed: boolean
  /** Half the width of a line, half the size of a point (m). */
  half: number
  /** Half its crown fifteen years on (m), and its storey. */
  crown: number
  strata: string | null
  /** Half its crown in any year of the plan (m): when two will meet. */
  crownIn?: (year: number) => number
  box: Box
}

/** `touch`: two storeys whose branches meet, no harm in it. `climbs`: a climber beside what holds it. */
export type Rule = 'leaves' | 'crown' | 'tight' | 'touch' | 'climbs' | 'damp' | 'roots' | 'cable' | 'crosses_pond' | 'crosses_works' | 'crosses_building' | 'crosses_path' | 'overlaps' | 'in_pond' | 'in_building' | 'on_path' | 'stands_in_pond' | 'covers'
/** `metres`: between the two (0 where they meet); tone `far`: nothing wrong, only how far it is. `year`: when their crowns come to it. */
export type Close = { rule: Rule | 'far'; tone: 'bad' | 'warn' | 'far'; metres: number; from: Spot; to: Spot; other: Thing; own: Thing; year?: number }

const PONDS = new Set(['pond', 'basin', 'lagoon'])
const DUG = new Set(['swale', 'ditch', 'keyline', 'diversion', 'river', 'dry_pond', 'rain_garden', 'soakaway', 'storage_pit'])
const BUILT = new Set(['building', 'greenhouse', 'shelter', 'shed', 'fruit_store', 'light_dwelling', 'tiny_house', 'living_wagon', 'caravan', 'mobile_home', 'compost_toilet'])
const WAYS = new Set(['path', 'track', 'path_existing'])
/** What one sits on, keeps dry or lives in: nothing to do in a pond. */
const DRY = new Set([
  'bench', 'table', 'fire_pit', 'oven', 'gathering_circle', 'hammock', 'swing', 'playground', 'sandpit', 'den', 'treehouse', 'disc_golf', 'compost', 'cold_frame', 'herb_spiral',
  'mushroom_logs', 'mulch_area', 'wood_store', 'insect_hotel', 'poultry_house', 'beehive', 'animal_shelter', 'hay_rack', 'water_tank', 'gate', 'bike_rack', 'sign',
])
const BEDS = new Set(['patch', 'raised_bed', 'nursery_bed'])

export function sortOf(layer: string, kind: string): Sort | null {
  if (PONDS.has(kind)) return 'pond'
  if (DUG.has(kind)) return 'works'
  if (BUILT.has(kind)) return 'building'
  if (WAYS.has(kind)) return 'path'
  if (BEDS.has(kind)) return 'bed'
  if (DRY.has(kind)) return 'dry'
  return layer === 'networks' ? 'cable' : null
}

/** Nearer than this (m) to a wall, standing water or a swale can reach its foot. */
const DAMP_M = 3
/** A trench keeps this far (m) from a pipe or a cable, whose place on the map is never exact. */
const CABLE_M = 1
/** The roots of a tree this near (m) to a buried tank go to its wall. */
const ROOTS_M = 2
export const BURIED = 'buried_tank'
/** A line that ends within this (m) of another arrives there: it does not cut it. */
const ARRIVES_M = 1.2
/** Past this (m), nothing is worth a word. */
const REACH_M = 14

export function boxOf(line: readonly Spot[]): Box {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { x, y } of line) {
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y)
    box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y)
  }
  return box
}

const number = (value: unknown) => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : 0 }

/** The elements that matter to their neighbours. `crowns`: what each plant will be fifteen years on. */
export function thingsOf(
  features: readonly MapFeature[], linesOf: (feature: MapFeature) => Spot[][],
  crowns: ReadonlyMap<number, { spread: number; tall: boolean; strata: string; spreadIn?: (year: number) => number }>, nameOf: (feature: MapFeature) => string,
): Thing[] {
  return features.flatMap((feature): Thing[] => {
    const { id, layer, kind, status, removed_on: removed } = feature.properties as MapFeature['properties'] & { removed_on?: unknown }
    if (status !== 'active' || typeof removed === 'string') return []
    const crown = crowns.get(id)
    const sort: Sort | null = crown ? (crown.tall ? 'tree' : 'shrub') : sortOf(layer, kind)
    if (!sort) return []
    const props = feature.properties as Record<string, unknown>
    // An overhead line leaves the ground free.
    if (sort === 'cable' && (feature.geometry.type === 'Point' || props.buried === false || (props.buried == null && number(props.height_m) > 0))) return []
    const closed = feature.geometry.type.endsWith('Polygon')
    const width = number(props.width_m)
    return linesOf(feature).slice(0, feature.geometry.type === 'Polygon' ? 1 : 8).map((line) => ({
      id, sort, kind: kind === 'water_tank' && (props.tank_type ?? 'buried') === 'buried' ? BURIED : kind, name: nameOf(feature), closed, line: closed ? opened(line) : line, box: boxOf(line),
      half: closed ? 0 : line.length > 1 ? width / 2 : crown ? 0 : kind === 'water_tank' ? tankAcross(props) / 2 : Math.max(width, number(props.length_m), number(props.diameter_m)) / 2,
      crown: crown ? crown.spread / 2 : 0, strata: crown?.strata ?? null, ...(crown?.spreadIn ? { crownIn: (year: number) => crown.spreadIn!(year) / 2 } : {}),
    }))
  })
}

const opened = (ring: readonly Spot[]) => {
  const [a, b] = [ring[0], ring[ring.length - 1]]
  return ring.length > 3 && Math.hypot(a.x - b.x, a.y - b.y) < 0.01 ? ring.slice(0, -1) : ring
}

type Meeting = { metres: number; from: Spot; to: Spot; crosses: boolean }

/** The nearest two spots of two shapes; 0 where they cross or one lies in the other. */
export function meeting(a: Thing, b: Thing): Meeting {
  let best: Meeting = { metres: Infinity, from: a.line[0], to: b.line[0], crosses: false }
  if (b.closed && inside(a.line[0], b.line)) return { metres: 0, from: a.line[0], to: a.line[0], crosses: true }
  if (a.closed && inside(b.line[0], a.line)) return { metres: 0, from: b.line[0], to: b.line[0], crosses: true }
  const [sa, sb] = [sidesOf(a), sidesOf(b)]
  for (const [p, q] of sa) {
    for (const [r, s] of sb) {
      const at = crossing(p, q, r, s)
      if (at) return { metres: 0, from: at, to: at, crosses: true }
      for (const [from, to] of [[p, onto(p, r, s)], [q, onto(q, r, s)], [onto(r, p, q), r], [onto(s, p, q), s]]) {
        const metres = Math.hypot(from.x - to.x, from.y - to.y)
        if (metres < best.metres) best = { metres, from, to, crosses: false }
      }
    }
  }
  return { ...best, metres: Math.max(0, best.metres - a.half - b.half) }
}

const sidesOf = ({ line, closed }: Thing): [Spot, Spot][] => (line.length < 2 ? [[line[0], line[0]]]
  : [...line.slice(1).map((p, i): [Spot, Spot] => [line[i], p]), ...(closed ? [[line[line.length - 1], line[0]] as [Spot, Spot]] : [])])

function onto(p: Spot, a: Spot, b: Spot): Spot {
  const [ux, uy] = [b.x - a.x, b.y - a.y]
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * ux + (p.y - a.y) * uy) / (ux * ux + uy * uy || 1)))
  return { x: a.x + ux * t, y: a.y + uy * t }
}

function crossing(p: Spot, q: Spot, r: Spot, s: Spot): Spot | null {
  const [ax, ay, bx, by] = [q.x - p.x, q.y - p.y, s.x - r.x, s.y - r.y]
  const d = ax * by - ay * bx
  if (Math.abs(d) < 1e-9) return null
  const t = ((r.x - p.x) * by - (r.y - p.y) * bx) / d
  const u = ((r.x - p.x) * ay - (r.y - p.y) * ax) / d
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: p.x + ax * t, y: p.y + ay * t } : null
}

/** A line that stops at the other one, or inside it: a jetty, a ditch to its pond, a path to its door. */
function arrives(line: Thing, other: Thing): boolean {
  if (line.closed || line.line.length < 2) return false
  return [line.line[0], line.line[line.line.length - 1]].some((end) => {
    if (other.closed && inside(end, other.line)) return true
    return meeting({ ...line, line: [end], half: 0 }, other).metres <= ARRIVES_M
  })
}

type Verdict = { rule: Rule; tone: 'bad' | 'warn' } | null
const PLANTS = new Set<Sort>(['tree', 'shrub'])
/** The storeys that leave wood behind: two of these in one place crowd each other whatever their height. */
const WOODY = new Set(['canopy', 'sub_canopy', 'shrub'])
/** Two feet nearer than this (m) share one hole. */
const ONE_HOLE_M = 0.3
/** A climber this near (m) to a wall has found its support. */
const HELD_M = 1

/**
 * How near (m) two plants crowd each other: of one storey, when a third of
 * their crowns would overlap; of two storeys, when one stands in the other's
 * branches. A currant under an apple tree is a layer, not a fault.
 */
function crowding(a: Thing, b: Thing, ra: number, rb: number): number {
  if (a.strata === b.strata) return (ra + rb) * 0.7
  // It climbs there, or will be led up it.
  if (a.strata === 'vine' || b.strata === 'vine') return 0
  return WOODY.has(a.strata ?? '') && WOODY.has(b.strata ?? '') ? Math.max(ONE_HOLE_M, Math.min(ra, rb) * 0.9) : ONE_HOLE_M
}

/** The first year two crowns come to it, null when nothing says how they grow. */
function yearWhen(a: Thing, b: Thing, from: number, until: number, meets: (ra: number, rb: number) => boolean): number | undefined {
  if (!a.crownIn && !b.crownIn) return undefined
  const [ra, rb] = [a.crownIn ?? (() => a.crown), b.crownIn ?? (() => b.crown)]
  for (let year = Math.floor(from); year <= until; year++) if (meets(ra(year), rb(year))) return year
  return undefined
}

/** What two neighbours are to each other, whichever of them moves. */
function verdict(a: Thing, b: Thing, { metres, crosses }: Meeting): Verdict {
  const pair = (x: Sort, y: Sort) => (a.sort === x && b.sort === y ? [a, b] : a.sort === y && b.sort === x ? [b, a] : null)
  const plant = PLANTS.has(a.sort) ? a : PLANTS.has(b.sort) ? b : null
  const other = plant === a ? b : a
  if (plant) {
    const reach = Math.max(1, plant.crown)
    if (other.sort === 'pond') return plant.strata === 'aquatic' ? null : crosses ? { rule: 'in_pond', tone: 'bad' } : plant.sort === 'tree' && metres < reach + 0.5 ? { rule: 'leaves', tone: metres < reach * 0.6 ? 'bad' : 'warn' } : null
    if (other.sort === 'building') return crosses ? (other.kind === 'greenhouse' ? null : { rule: 'in_building', tone: 'bad' }) : plant.strata !== 'vine' && plant.sort === 'tree' && metres < reach + 0.3 ? { rule: 'crown', tone: metres < reach * 0.5 ? 'bad' : 'warn' } : null
    if (other.sort === 'path') return crosses || metres <= 0.1 ? { rule: 'on_path', tone: 'warn' } : null
    if (other.kind === BURIED) return plant.sort === 'tree' && metres < ROOTS_M && metres > 0 ? { rule: 'roots', tone: 'warn' } : null
    if (other.sort === 'cable') return plant.sort === 'tree' && metres < CABLE_M ? { rule: 'cable', tone: 'warn' } : null
    if (other.sort === 'tree' || other.sort === 'shrub') {
      const least = a.crown && b.crown ? crowding(a, b, a.crown, b.crown) : 0
      return metres < least ? { rule: 'tight', tone: metres < least * 0.57 ? 'bad' : 'warn' } : null
    }
    return null
  }
  if (a.sort === 'dry' || b.sort === 'dry') return crosses && pair('dry', 'pond') ? { rule: a.sort === 'dry' ? 'stands_in_pond' : 'covers', tone: 'bad' } : null
  if (pair('cable', 'path') || pair('cable', 'bed') || pair('cable', 'cable')) return null
  if (a.sort === 'cable' || b.sort === 'cable') return metres < CABLE_M ? { rule: 'cable', tone: 'bad' } : null
  const damp = pair('pond', 'building') ?? pair('works', 'building')
  if (damp && !crosses) return metres < DAMP_M ? { rule: 'damp', tone: metres < DAMP_M / 2 ? 'bad' : 'warn' } : null
  if (!crosses) return null
  if (arrives(a, b) || arrives(b, a)) return null
  if (a.closed && b.closed) return a.sort === 'bed' && b.sort === 'bed' ? null : { rule: 'overlaps', tone: 'warn' }
  if (a.sort === 'path' && b.sort === 'path') return null
  for (const [sort, rule] of [['building', 'crosses_building'], ['pond', 'crosses_pond'], ['works', 'crosses_works'], ['path', 'crosses_path']] as const) {
    // The one it lies across is named: the other thing, whenever it can be.
    if (b.sort === sort || (a.sort === sort && !(['building', 'pond', 'works', 'path'] as Sort[]).includes(b.sort))) return { rule, tone: sort === 'building' || sort === 'pond' ? 'bad' : 'warn' }
  }
  return null
}

const TONES = { bad: 0, warn: 1, far: 2 } as const

/** What there is to know of the nearest of these when nothing is wrong: a climber at its wall, two storeys that will meet. */
function neighbourly(own: Thing, other: Thing, { metres, crosses }: Meeting): 'touch' | 'climbs' | null {
  if (crosses) return null
  if (own.strata === 'vine') return other.sort === 'building' && metres <= HELD_M ? 'climbs' : null
  return PLANTS.has(own.sort) && PLANTS.has(other.sort) && other.strata !== 'vine' && metres < own.crown + other.crown ? 'touch' : null
}

/**
 * What stands too close to what moves, the worst first. `measure`: also how
 * far the nearest of these is, when nothing is wrong with it. `kindly`: also
 * the nearest plant whose branches will meet its own, the wall it can climb.
 * `from`, `until`: the years of the plan a crown is followed over.
 */
export function near(moving: readonly Thing[], around: readonly Thing[], { most = 3, measure = [], kindly = false, from = 0, until = 30 }: { most?: number; measure?: readonly Sort[]; kindly?: boolean; from?: number; until?: number } = {}): Close[] {
  const found: Close[] = []
  const far = new Map<Sort, Close>()
  let kind = null as Close | null
  for (const own of moving) {
    const box = boxOf(own.line)
    for (const other of around) {
      if (other.box[0] > box[2] + REACH_M || other.box[2] < box[0] - REACH_M || other.box[1] > box[3] + REACH_M || other.box[3] < box[1] - REACH_M) continue
      const met = meeting(own, other)
      const said = verdict(own, other, met)
      const friendly: ReturnType<typeof neighbourly> = !said && kindly && met.metres < (kind?.metres ?? Infinity) ? neighbourly(own, other, met) : null
      if (said) {
        const year = said.rule === 'tight' ? yearWhen(own, other, from, until, (ra, rb) => met.metres < ra + rb)
          : said.rule === 'crown' ? yearWhen(own, other, from, until, (ra, rb) => met.metres < Math.max(ra, rb)) : undefined
        found.push({ ...said, ...met, other, own, ...(year == null ? {} : { year }) })
      } else if (friendly) {
        const year: number | undefined = friendly === 'touch' ? yearWhen(own, other, from, until, (ra, rb) => met.metres < ra + rb) : undefined
        kind = { rule: friendly, tone: 'far', ...met, other, own, ...(year == null ? {} : { year }) }
      } else if (measure.includes(other.sort) && met.metres <= REACH_M && met.metres < (far.get(other.sort)?.metres ?? Infinity)) far.set(other.sort, { rule: 'far', tone: 'far', ...met, other, own })
    }
  }
  found.sort((a, b) => TONES[a.tone] - TONES[b.tone] || a.metres - b.metres)
  // One word per reason: a row that crosses a pond says it once.
  const once = found.filter((one, i) => found.findIndex((other) => other.rule === one.rule && other.other.id === one.other.id) === i)
  const kept = once.slice(0, most)
  return [...kept, ...(kind ? [kind] : []), ...[...far.values()].filter(({ other }) => !kept.some((one) => one.other.sort === other.sort))]
}
