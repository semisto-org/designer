// What the hand holds: the elements it took, what goes with them, and where
// all of it lies as the hand moves. One gesture gives one list of changes,
// for one request and one « Annuler ».

import type { Geometry, LineString, Polygon, Position } from 'geojson'
import { headingOf } from '@/map/drawing/footprint'
import { edited, stateOf, type Change } from '@/map/editor/steps'
import { linesOf } from '@/relief/arrange'
import type { ScenePlant } from '@/relief/growth'
import type { PlantNeeds } from '@/relief/plantFit'
import type { Spot } from '@/relief/stroke/drain'
import type { StrokeLand } from '@/relief/stroke/land'
import { lengthOf } from '@/relief/stroke/planting'
import { heightOf } from '@/relief/stroke/shelterStroke'
import { heldLevel, SwaleStroke } from '@/relief/stroke/swale'
import { litresOf } from '@/relief/tank'
import type { MapFeature } from '@/types'
import { kinOf, type Kin } from './follow'
import { alongWith, facing, isStill, middleOfAll, placed, posed, STILL, tied, type Pose } from './pose'
import { isSquare, type Outline } from './reshape'
import { gridOf, turns } from './shapes'

/** What the hand is doing to it: carrying, turning, spreading it, or pulling its line. */
export type Act = { is: 'moved'; pose: Pose; /** Where on it the hand took it. */ grab: Spot } | { is: 'shaped'; before: Spot[]; line: Spot[] } | { is: 'sized'; litres: number }
type Rule = (p: Spot) => Spot

export type Item = {
  id: number
  feature: MapFeature
  /** On the grid, as the map has it: one list per line or ring. */
  lines: Spot[][]
  middle: Spot
  /** Held by the hand; else it follows what is. */
  own: boolean
  kin: Kin | null
  standing: { plant: ScenePlant; needs: PlantNeeds } | null
  /** A swale that follows its contour: laid again on the one where it goes. */
  level: boolean
}

/** A swale higher at one end than at the other by more than this (m) was never laid on a contour. */
const LEVEL_WITHIN_M = 0.35
/** On another contour, a swale shorter than this share of itself is another swale. */
const SHORT_OF = 0.7
/** What leaves with a pond taken away: its spillway, the jetty over it. */
const PART_OF = new Set(['spillway', 'pontoon'])
const BUILT = new Set(['structures', 'existing'])

export class Holding {
  readonly items: Item[]
  readonly own: Item[]
  readonly pivot: Spot
  /** All that moves, for the 3D. */
  readonly ids: ReadonlySet<number>
  act: Act = { is: 'moved', pose: STILL, grab: { x: 0, y: 0 } }
  private readonly land: StrokeLand
  private rules = new Map<number, Rule>()
  /** Lines the rules do not give: a swale laid again, a pipe tied by one end, the outline one pulls. */
  private lines = new Map<number, Spot[]>()
  private levels = new Map<number, number>()

  constructor(land: StrokeLand, features: readonly MapFeature[], held: readonly MapFeature[]) {
    this.land = land
    const { toGrid } = gridOf(land)
    const spots = (feature: MapFeature) => linesOf(feature.geometry, toGrid)
    const heightAt = heightOf(land)
    const item = (feature: MapFeature, kin: Kin | null): Item => {
      const lines = spots(feature)
      const { kind } = feature.properties
      return {
        id: feature.properties.id, feature, lines, middle: middleOfAll(lines.flat()), own: false, kin,
        standing: feature.geometry.type === 'Point' ? land.standing(feature.properties.id) : null,
        level: kind === 'swale' && feature.geometry.type === 'LineString' && isLevel(lines[0], heightAt),
      }
    }
    const kin = kinOf(held, features, spots, ({ properties: { id } }) => { const plant = land.standing(id); return !plant || plant.needs.strata === 'aquatic' })
    const byId = new Map(kin.map((one) => [one.feature.properties.id, one]))
    this.own = held.map((feature) => ({ ...item(feature, byId.get(feature.properties.id) ?? null), own: true }))
    const mine = new Set(this.own.map((one) => one.id))
    this.items = [...this.own, ...kin.filter((one) => !mine.has(one.feature.properties.id)).map((one) => item(one.feature, one))]
    this.ids = new Set(this.items.map((one) => one.id))
    this.pivot = this.own.length === 1 ? this.own[0].middle : middleOfAll(this.own.map((one) => one.middle))
  }

  get still(): boolean {
    const { act } = this
    return act.is === 'moved' ? isStill(act.pose) : act.is === 'sized' ? act.litres === this.litres : act.line === act.before
  }

  /** What a tank held alone holds, as the map has it; null: nothing to fill. */
  get litres(): number | null { return this.own.length === 1 ? litresOf(this.own[0].feature) : null }

  /** The one shape whose line can be pulled; null for a group, a point, several shapes in one. */
  get outline(): (Outline & { level: boolean }) | null {
    if (this.own.length !== 1) return null
    const [{ feature: { geometry, properties }, lines, level }] = this.own
    if (geometry.type === 'LineString') return { line: lines[0], closed: false, square: false, level }
    if (geometry.type !== 'Polygon' || lines[0].length < 4) return null
    const line = lines[0].slice(0, -1)
    return { line, closed: true, square: isSquare(line) && (BUILT.has(properties.layer) || /bed|greenhouse/.test(properties.kind)), level: false }
  }

  /** Whether turning it changes anything: a tree looks the same from every side, a swale stays on its contour. */
  get turns(): boolean { return this.own.length > 1 || (turns(this.own[0].feature) && !this.own[0].level) }

  set(act: Act) {
    this.act = act
    this.rules = new Map()
    this.lines = new Map()
    this.levels = new Map()
    const { own, items } = this
    if (act.is === 'moved') {
      const { pose, grab } = act
      for (const { id, middle, level, lines, kin } of own) {
        const rule: Rule = (p) => posed(p, pose, this.pivot, middle)
        this.rules.set(id, rule)
        if (!level || isStill(pose) || kin?.how === 'tied') continue
        const line = lines[0]
        const at = own.length === 1 ? grab : middleOf(line)
        const laid = laidLevel(this.land, line, at, rule(at))
        if (!laid) continue
        this.lines.set(id, laid.line)
        this.levels.set(id, laid.level)
      }
    } else if (act.is === 'shaped') {
      const [{ id, feature }] = own
      const closed = feature.geometry.type === 'Polygon'
      const [before, after] = closed ? [[...act.before, act.before[0]], [...act.line, act.line[0]]] : [act.before, act.line]
      this.rules.set(id, alongWith(before, after))
      this.lines.set(id, after)
    }
    for (const { id, kin, own: mine, feature } of items) {
      if (mine || kin?.how !== 'rides') continue
      const rule = this.rules.get(kin.on)
      // Pulling the edge of a pond takes along what stands on its edge, not the reeds in its middle.
      if (rule && (act.is === 'moved' || PART_OF.has(feature.properties.kind))) this.rules.set(id, rule)
    }
    for (const { id, kin, lines } of items) {
      if (kin?.how !== 'tied') continue
      const [first, last] = [kin.first, kin.last].map((end) => (end == null ? null : this.rules.get(end) ?? null))
      const line = tied(lines[0], first, last)
      this.lines.set(id, line)
      this.rules.set(id, alongWith(lines[0], line))
    }
  }

  /** Where a spot of an element goes. */
  readonly place = (id: number, p: Spot): Spot => this.rules.get(id)?.(p) ?? p
  /** By how much it turns, in degrees. */
  readonly turn = (id: number): number => {
    if (this.act.is !== 'moved' || this.lines.has(id) || !this.rules.has(id)) return 0
    return (this.act.pose.turn * 180) / Math.PI
  }

  /** The level of the contour a swale lies on now, when it changed. */
  levelOf(id: number): number | null { return this.levels.get(id) ?? null }

  geometryOf(item: Item): Geometry {
    const { geometry } = item.feature
    const grid = gridOf(this.land)
    const line = this.lines.get(item.id)
    if (line && geometry.type === 'LineString') return { type: 'LineString', coordinates: relaid(geometry, item.lines[0], line, grid.toLngLat) } satisfies LineString
    if (line && geometry.type === 'Polygon') {
      const ring = relaid({ coordinates: geometry.coordinates[0] }, item.lines[0], line, grid.toLngLat)
      ring[ring.length - 1] = ring[0]
      return { type: 'Polygon', coordinates: [ring, ...geometry.coordinates.slice(1)] } satisfies Polygon
    }
    const rule = this.rules.get(item.id)
    return rule ? placed(geometry, rule, grid) : geometry
  }

  /** Where all of it goes: only what really changed. */
  changes(): { changes: Change[]; readsEnds: boolean } {
    if (this.still) return { changes: [], readsEnds: false }
    let readsEnds = false
    const changes = this.items.flatMap((item) => {
      const before = stateOf(item.feature)
      const properties = { ...before.properties }
      const turn = item.feature.geometry.type === 'Point' && turns(item.feature) ? this.turn(item.id) : 0
      if (turn) properties.rotation_deg = facing(headingOf(properties), (turn * Math.PI) / 180)
      if (this.act.is === 'sized' && item.own) properties.capacity_l = this.act.litres
      const level = this.levels.get(item.id)
      if (level != null) properties.contour_level_m = Math.round(level * 100) / 100
      const change = edited(item.id, before, { ...before, geometry: this.geometryOf(item), properties })
      // A pipe or a ditch carried by itself joins what it touches there.
      if (change?.to.geometry && item.own && item.feature.geometry.type === 'LineString' && item.kin?.how !== 'tied') readsEnds = true
      const leader = this.leaderOf(item)
      return change ? [leader == null ? change : { ...change, with: leader }] : []
    })
    return { changes, readsEnds }
  }

  /** What is in hand and took this one along: the pond of its reeds, of the ditch tied to it. */
  leaderOf(item: Item): number | null {
    let on: number | null = null
    // The ditch tied to a spillway that rides on the pond follows the pond.
    for (let one: Item | undefined = item; one && !one.own && one.kin; one = this.items.find(({ id }) => id === on)) {
      const { kin }: Item = one
      on = kin!.how === 'rides' ? kin!.on : kin!.first ?? kin!.last
    }
    return on
  }

  /** Taken away with it: the spillway of a pond, its jetty. */
  get parts(): Item[] { return this.items.filter(({ own, feature }) => !own && PART_OF.has(feature.properties.kind)) }
}

/** The line as it is now, its points left alone keeping their very coordinates. */
function relaid({ coordinates }: { coordinates: Position[] }, before: readonly Spot[], after: readonly Spot[], toLngLat: (p: Spot) => [number, number]): Position[] {
  const kept = new Map(before.map((p, i) => [p, coordinates[i]]))
  return after.map((p, i) => {
    const was = before.length === after.length ? before[i] : null
    return kept.get(p) ?? (was && Math.hypot(was.x - p.x, was.y - p.y) < 0.004 ? coordinates[i] : toLngLat(p))
  })
}

const middleOf = (line: readonly Spot[]): Spot => {
  let left = lengthOf(line) / 2
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const side = Math.hypot(b.x - a.x, b.y - a.y)
    if (side >= left) return { x: a.x + ((b.x - a.x) * left) / (side || 1), y: a.y + ((b.y - a.y) * left) / (side || 1) }
    left -= side
  }
  return line[line.length - 1]
}

function isLevel(line: readonly Spot[], heightAt: (p: Spot) => number | null): boolean {
  const heights = line.map(heightAt)
  if (heights.some((z) => z == null)) return false
  return Math.max(...(heights as number[])) - Math.min(...(heights as number[])) <= LEVEL_WITHIN_M
}

/**
 * A swale taken by `grab` and brought to `at` lies on the contour there: as
 * long as it was on each side of the hand. Null where there is no contour to
 * follow that far.
 */
export function laidLevel(land: StrokeLand, line: readonly Spot[], grab: Spot, at: Spot): { line: Spot[]; level: number } | null {
  const cell = land.meta.cellSizeM
  const field = land.contours()
  const swale = SwaleStroke.from(field, { c: at.x / cell, r: at.y / cell }, cell)
  if (!swale) return null
  const total = lengthOf(line)
  const on = nearestOn(line, grab)
  const guide = swale.guide(Math.max(on.along, total - on.along)).map((p) => ({ x: p.c * cell, y: p.r * cell }))
  if (guide.length < 2) return null
  const here = nearestOn(guide, at)
  const [a, b] = [guide[here.index], guide[here.index + 1]]
  const [u, v] = [line[on.index], line[on.index + 1]]
  const back = [here.at, ...guide.slice(0, here.index + 1).reverse()]
  const ahead = [here.at, ...guide.slice(here.index + 1)]
  const same = (b.x - a.x) * (v.x - u.x) + (b.y - a.y) * (v.y - u.y) >= 0
  const before = cutAt(same ? back : ahead, on.along)
  const after = cutAt(same ? ahead : back, total - on.along)
  const whole = [...before.reverse(), ...after.slice(1)]
  if (lengthOf(whole) < total * SHORT_OF) return null
  const laid = heldLevel(whole.map((p) => ({ c: p.x / cell, r: p.y / cell })), (c, r) => field.heightAt(c, r), swale.level)
  return { line: laid.map((p) => ({ x: p.c * cell, y: p.r * cell })), level: swale.level }
}

/** The nearest spot of a line: after which of its points, how far along (m). */
export function nearestOn(line: readonly Spot[], p: Spot): { index: number; along: number; at: Spot; metres: number } {
  let best = { index: 0, along: 0, at: line[0], metres: Infinity }
  let gone = 0
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const [ux, uy] = [b.x - a.x, b.y - a.y]
    const side = Math.hypot(ux, uy)
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * ux + (p.y - a.y) * uy) / (side * side || 1)))
    const at = { x: a.x + ux * t, y: a.y + uy * t }
    const metres = Math.hypot(p.x - at.x, p.y - at.y)
    if (metres < best.metres) best = { index: i - 1, along: gone + side * t, at, metres }
    gone += side
  }
  return best
}

function cutAt(line: readonly Spot[], metres: number): Spot[] {
  const out = [line[0]]
  let left = metres
  for (let i = 1; i < line.length && left > 1e-6; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const side = Math.hypot(b.x - a.x, b.y - a.y)
    if (side < 1e-9) continue
    const share = Math.min(1, left / side)
    out.push(share === 1 ? b : { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share })
    left -= side
  }
  return out
}
