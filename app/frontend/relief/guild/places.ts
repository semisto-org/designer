// Where a plant a guild still lacks would do well: a few spots around it are
// tried, at the distance its grown crown asks for, and the one that suits it
// best is offered. Offered, never imposed: the hand plants where it wants.
// Pure, in grid metres (y goes south), tested in test/frontend/relief.

import type { FitLevel, PlantFit, PlantNeeds } from '../plantFit.ts'
import type { Guild, Member, Role } from './guild.ts'
import { HOLDS_M } from '../underfoot.ts'
import { BESIDE_M, fromRing, SUPPORT_M } from './guild.ts'

type Spot = { x: number; y: number }
export const SIDES = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const
export type Side = (typeof SIDES)[number]
export type Light = 'sun' | 'half' | 'shade'

/** What a climber can hold on to: a wall, a fence, a pergola. */
export type Support = { id: number; name: string; line: readonly Spot[]; closed: boolean }

export type Place = Spot & {
  /** Half its grown crown (m), or half the carpet it would make. */
  radius: number
  level: FitLevel
  light: Light | null
  /** On which side of `of` (the plant it stands by, or the wall it climbs). */
  side: Side | null
  of: string | null
  /** How far the wall it climbs stands from the plant one builds around (m), when it is not beside it. */
  away?: number
  /** The wall itself, so that the eye finds it. */
  wall?: readonly Spot[]
  /** The carpet it fills, for what covers the soil. */
  ring: Spot[] | null
}

export type Ground = {
  fit: (p: Spot, needs: PlantNeeds) => PlantFit | null
  supports: readonly Support[]
}

/** So many sides are tried around the main plant, the south first: it is where the sun comes from. */
const TURNS = 16
const RANK: Record<FitLevel, number> = { good: 0, fair: 1, unknown: 2, poor: 9 }
/** Two crowns of the woody layers may meet by this much of their width before they crowd each other. */
const MEETS = 0.85
/** A climber is planted this far (m) from its wall. */
const FOOT_M = 0.4
/** A carpet to begin with (m, half its width). */
const CARPET = { least: 0.8, most: 2.2 }

/** The plant one builds around: the widest of the tallest layer there. */
export function mainOf(guild: Guild): Member | null {
  const by = (role: Role | null) => guild.members.filter((one) => one.strata !== 'vine' && (!role || one.roles.includes(role))).sort((a, b) => b.radius - a.radius)[0] ?? null
  return by('tree') ?? by(null)
}

/** Whether anything near enough could carry a climber. */
export function canClimb(guild: Guild, supports: readonly Support[]): boolean {
  const main = mainOf(guild)
  return !!main && supports.some(({ line }) => fromRing(main, line) <= SUPPORT_M)
}

/** The nearest thing that could carry a climber, out of reach: named, with how far it is. */
export function supportFar(guild: Guild, supports: readonly Support[]): { name: string; far: number } | null {
  const main = mainOf(guild)
  if (!main) return null
  return supports.map(({ name, line }) => ({ name, far: fromRing(main, line) })).sort((a, b) => a.far - b.far)[0] ?? null
}

export function heldBy(p: Spot, supports: readonly Support[]): number | null {
  const near = supports.map(({ id, line }) => ({ id, far: fromRing(p, line) })).sort((a, b) => a.far - b.far)[0]
  return near && near.far <= HOLDS_M ? near.id : null
}

/** What goes when the guild is moved as one: a climber held by something that stays put stays with it. */
export function movedAsOne(guild: Pick<Guild, 'ids' | 'members'>, supports: readonly Support[]): { ids: number[]; stay: Member[] } {
  const own = new Set(guild.ids)
  const stay = guild.members.filter((one) => {
    const support = one.strata === 'vine' ? heldBy(one, supports) : null
    return support != null && !own.has(support)
  })
  const left = new Set(stay.map(({ id }) => id))
  return { ids: guild.ids.filter((id) => !left.has(id)), stay }
}

/** The side of `from` on which `p` lies. */
export function sideOf(from: Spot, p: Spot): Side | null {
  const [dx, dy] = [p.x - from.x, p.y - from.y]
  if (Math.hypot(dx, dy) < 0.05) return null
  return SIDES[Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) / 45) % 8]
}

const LIGHTS: Record<string, Light> = { sun: 'sun', sun_for_shade: 'sun', shade_ok: 'half', shade_for_sun: 'shade' }
const lightOf = (fit: PlantFit | null): Light | null => fit?.notes.map(({ key }) => LIGHTS[key]).find(Boolean) ?? null

/** Null: no spot around suits it. */
export function placeFor(role: Role, spreadM: number, needs: PlantNeeds, guild: Guild, ground: Ground): Place | null {
  const main = mainOf(guild)
  const middle = main ?? middleOf(guild.carpets[0]?.ring ?? [])
  if (!middle) return null
  const own = Math.max(0.15, spreadM / 2)
  if (role === 'climber') return upASupport(middle, own, needs, guild, ground)
  const crown = Math.max(main?.radius ?? 1, 0.6)
  const carpet = Math.min(CARPET.most, Math.max(CARPET.least, crown * 0.65))
  const radius = role === 'ground' ? carpet : own
  // A tree and a feeder of the soil beside its crown, a shrub at its edge, the low ones under it.
  const away = role === 'tree' ? crown + own : role === 'nitrogen' ? (crown + own) * 0.95 : role === 'shrub' ? Math.max(crown, own + 0.6) : role === 'herb' ? Math.max(crown * 0.7, own + 0.5) : Math.max(crown * 0.6, 0.6)
  let best: { place: Place; cost: number } | null = null
  for (const reach of [1, 1.3]) {
    for (let k = 0; k < TURNS; k++) {
      // South, then a step to each side of it, on to the north.
      const turn = ((k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2 * Math.PI) / TURNS
      const p = { x: middle.x + Math.sin(turn) * away * reach, y: middle.y + Math.cos(turn) * away * reach }
      const crowd = crowded(role, p, radius, guild, main)
      if (crowd > 1.2) continue
      const fit = ground.fit(p, needs)
      const level = fit?.level ?? 'unknown'
      if (level === 'poor') continue
      const cost = RANK[level] * 10 + crowd * 16 + k * 0.05 + (reach - 1) * 4
      if (best && cost >= best.cost - 1e-6) continue
      best = { cost, place: { ...p, radius, level, light: lightOf(fit), side: sideOf(middle, p), of: main?.name ?? null, ring: role === 'ground' ? roundOf(p, carpet) : null } }
    }
  }
  return best?.place ?? null
}

/** How much of its room another plant of the guild already takes, 0 for none. */
function crowded(role: Role, p: Spot, radius: number, guild: Guild, main: Member | null): number {
  const low = role === 'herb' || role === 'ground'
  let sum = 0
  for (const one of guild.members) {
    if (one.strata === 'vine') continue
    const under = one.strata === 'herbaceous' || one.strata === 'ground_cover' || one.strata === 'root' || one.strata === 'shrub'
    // The low ones grow under the trees, not in each other; a shrub stands clear of the trunk.
    if (low ? !under : one === main || (under && one.strata !== 'shrub')) continue
    const room = (one.radius + radius) * (low ? 0.9 : MEETS)
    sum += Math.max(0, room - Math.hypot(one.x - p.x, one.y - p.y)) / Math.max(0.2, Math.min(radius, one.radius) * 2)
  }
  if (low) for (const { ring } of guild.carpets) sum += Math.max(0, radius - fromRing(p, ring)) / radius
  return sum
}

/** Along the nearest walls and fences: the spot that suits it best, then the nearest. */
function upASupport(from: Spot, radius: number, needs: PlantNeeds, guild: Guild, ground: Ground): Place | null {
  let best: { place: Place; cost: number } | null = null
  for (const { name, line, closed } of ground.supports) {
    const middle = middleOf(line)
    if (!middle) continue
    const count = closed ? line.length : line.length - 1
    for (let i = 0; i < count; i++) {
      const [a, b] = [line[i], line[(i + 1) % line.length]]
      const long = Math.hypot(b.x - a.x, b.y - a.y)
      if (long < 0.4) continue
      // Square to the wall, on its outside.
      const out = { x: (b.y - a.y) / long, y: (a.x - b.x) / long }
      const face = closed && (a.x + b.x) / 2 * out.x + (a.y + b.y) / 2 * out.y < middle.x * out.x + middle.y * out.y ? -1 : 1
      const steps = Math.max(1, Math.min(8, Math.round(long / 1.5)))
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps
        for (const way of closed ? [face] : [1, -1]) {
          const p = { x: a.x + (b.x - a.x) * t + out.x * FOOT_M * way, y: a.y + (b.y - a.y) * t + out.y * FOOT_M * way }
          const far = Math.hypot(p.x - from.x, p.y - from.y)
          if (far > SUPPORT_M || guild.members.some((one) => one.strata === 'vine' && Math.hypot(one.x - p.x, one.y - p.y) < 1.5)) continue
          const fit = ground.fit(p, needs)
          const level = fit?.level ?? 'unknown'
          if (level === 'poor') continue
          const cost = RANK[level] * 10 + far
          if (best && cost >= best.cost) continue
          best = { cost, place: { ...p, radius: Math.min(radius, 1), level, light: lightOf(fit), side: sideOf({ x: 0, y: 0 }, { x: out.x * way, y: out.y * way }), of: name, ring: null, wall: [a, b], ...(far > BESIDE_M ? { away: far } : {}) } }
        }
      }
    }
  }
  return best?.place ?? null
}

function middleOf(line: readonly Spot[]): Spot | null {
  if (!line.length) return null
  return { x: line.reduce((sum, p) => sum + p.x, 0) / line.length, y: line.reduce((sum, p) => sum + p.y, 0) / line.length }
}

/** A carpet's outline, not quite round: a hand would draw it so. */
function roundOf({ x, y }: Spot, radius: number): Spot[] {
  return Array.from({ length: 28 }, (_, i) => {
    const turn = (i / 28) * 2 * Math.PI
    const r = radius * (1 + 0.07 * Math.sin(turn * 3 + 0.6) + 0.04 * Math.sin(turn * 5))
    return { x: x + Math.cos(turn) * r, y: y + Math.sin(turn) * r }
  })
}
