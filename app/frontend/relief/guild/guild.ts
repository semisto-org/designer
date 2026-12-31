// A guild read on the land: the plants of the project around one spot whose
// grown crowns come close to each other, the layer each one holds, what is
// still missing, and how much of the soil stays bare, year by year. Pure, in
// grid metres, tested in test/frontend/relief.
//
// A plant holds the layer its sheet gives it and nothing more: a species whose
// sheet says « azote » feeds the soil, one that says nothing does not.

import type { Position } from 'geojson'
import { toGrid, type GridMeta } from '../grid.ts'
import { DENSITY } from '../stroke/planting.ts'
import { GROWTH_YEARS, insideRing, sizeAt, standsAt, type GrowingPlantsData, type PlantStrata, type ScenePlant } from '../growth.ts'

export type Role = 'tree' | 'nitrogen' | 'shrub' | 'herb' | 'ground' | 'climber'
/** In the order one fills them: what stays longest first (GuildOffers::ROLES). */
export const ROLES: readonly Role[] = ['tree', 'nitrogen', 'shrub', 'herb', 'ground', 'climber']

type Spot = { x: number; y: number }

const HOLDS: Partial<Record<PlantStrata, Role>> = { canopy: 'tree', sub_canopy: 'tree', shrub: 'shrub', herbaceous: 'herb', ground_cover: 'ground', vine: 'climber' }
/** What keeps the rain and the sun off the soil: leaves near the ground. Grass still grows between the trunks of an orchard. */
const COVERS = new Set<PlantStrata>(['shrub', 'herbaceous', 'ground_cover', 'root'])

/** The layers a species holds (GuildOffers.holds? on the server): a goumi feeds the soil, the place for a currant is still free beside it. */
export function rolesOf(strata: PlantStrata, fixes: boolean): Role[] {
  const own = HOLDS[strata]
  if (!fixes) return own ? [own] : []
  return own && own !== 'shrub' ? ['nitrogen', own] : ['nitrogen']
}

/** Two grown crowns this near (m) belong together; a climber stands where its support is, as far as one is offered (a minute's walk is no garden corner). */
const LINK_M = 1.5
export const SUPPORT_M = 30
/** Past this (m), how far the support stands is said with its name. */
export const BESIDE_M = 5
/** A guild reaches at most this far from the spot one looks at (m), and holds this many of its plants. */
export const REACH_M = 22
const MOST = 200
const MOST_PATCHES = 60
/** The soil is read in squares of at least this side (m), and about this many of them. */
const FINE_M = 0.25
const SQUARES = 6000
/** Less bare than this, the soil is closed; a layer that has this share of its full width is there. */
const CLOSED = 0.1
const FULL = 0.92
const YEARS = GROWTH_YEARS + 1

export type Named = { speciesId: number | null; name: string; count: number }
export type Layer = {
  named: Named[]
  /** Its tallest plant (m), and the share of the guild's ground under it, each year of the plan. */
  height: number[]
  share: number[]
  /** The year it has the width it will keep. */
  full: number
}
export type Soil = {
  areaM2: number
  /** Share of the ground no low leaves cover, each year of the plan. */
  bare: number[]
  /** The first year it is covered; null: never, as it is planted now. */
  closes: number | null
}
export type Member = { id: number; roles: Role[]; strata: PlantStrata; name: string; speciesId: number | null; x: number; y: number; plant: ScenePlant; radius: number }
export type Carpet = { id: number; ring: Spot[]; lines: { speciesId: number | null; roles: Role[]; strata: PlantStrata; name: string; quantity: number; plant: Grown }[] }
type Grown = Pick<ScenePlant, 'strata' | 'heightM' | 'spreadM' | 'maturityYears' | 'training' | 'start'>

export type Guild = {
  /** Every element of it, patches too: what one takes in hand to move it as one. */
  ids: number[]
  members: Member[]
  carpets: Carpet[]
  layers: Partial<Record<Role, Layer>>
  missing: Role[]
  soil: Soil
}

/** How wide it gets on this plan (m), half of it. */
function widest(plant: Grown & { until?: number | null }): number {
  let most = 0
  for (const year of [GROWTH_YEARS, 15, 5]) most = Math.max(most, sizeAt(plant, Math.max(0, year - plant.start))?.spread ?? 0)
  return most / 2
}

/** The project's plants and patches around `at` that hold together. Null: nothing of the project grows there. */
export function guildAround(at: Spot, meta: GridMeta, data: GrowingPlantsData, scene: readonly ScenePlant[], fixes: (speciesId: number) => boolean, today: number): Guild | null {
  const members: Member[] = []
  for (const plant of scene) {
    const row = plant.plant != null ? data.plants[plant.plant] : null
    // What was there before one came is not the guild one plants; it still casts its shade on it.
    if (!row || row.existing || row.draft || Math.hypot(plant.x - at.x, plant.y - at.y) > (plant.strata === 'vine' ? SUPPORT_M : REACH_M)) continue
    members.push({
      id: row.id, strata: plant.strata, roles: rolesOf(plant.strata, row.speciesId != null && fixes(row.speciesId)), name: row.ownName || row.name || row.latinName || '',
      speciesId: row.speciesId, x: plant.x, y: plant.y, plant, radius: widest(plant),
    })
  }
  const start = scene.find((plant) => plant.patch)?.start ?? today
  const carpets: Carpet[] = data.patches.flatMap((patch) => {
    const ring = patch.ring.map((p: Position) => toGrid(meta, p))
    if (!patch.lines.length || ring.length < 3 || fromRing(at, ring) > REACH_M) return []
    return [{
      id: patch.id, ring, lines: patch.lines.map((line) => ({
        speciesId: line.speciesId, roles: rolesOf(line.strata, line.speciesId != null && fixes(line.speciesId)), strata: line.strata, name: line.name || line.latinName || '', quantity: line.quantity,
        plant: { strata: line.strata, heightM: line.heightM, spreadM: line.spreadM, maturityYears: line.maturityYears, training: 'free' as const, start },
      })),
    }]
  })
  const held = together(at, members, carpets.slice(0, MOST_PATCHES))
  if (!held.members.length && !held.carpets.length) return null
  return { ids: [...held.members, ...held.carpets].map(({ id }) => id), ...held, ...read(held.members, held.carpets, today) }
}

/** From the one nearest the spot, all that their crowns link. */
function together(at: Spot, members: Member[], carpets: Carpet[]): { members: Member[]; carpets: Carpet[] } {
  const gapOf = (a: Member | Carpet, b: Member | Carpet): number => {
    if ('ring' in a) return 'ring' in b ? Math.min(...b.ring.map((p) => fromRing(p, a.ring)), ...a.ring.map((p) => fromRing(p, b.ring))) : fromRing(b, a.ring) - b.radius
    if ('ring' in b) return fromRing(a, b.ring) - a.radius
    return Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius
  }
  const all: (Member | Carpet)[] = [...members, ...carpets]
  const near = (one: Member | Carpet) => ('ring' in one ? fromRing(at, one.ring) : Math.hypot(one.x - at.x, one.y - at.y))
  const first = all.reduce<Member | Carpet | null>((best, one) => (!best || near(one) < near(best) ? one : best), null)
  if (!first || near(first) > REACH_M / 2) return { members: [], carpets: [] }
  const kept = new Set<Member | Carpet>([first])
  const climbs = (one: Member | Carpet) => !('ring' in one) && one.strata === 'vine'
  if (climbs(first)) {
    // From the pergola one looks back at the plants it goes with, not at all that grows around it.
    const own = all.filter((one) => !climbs(one) && gapOf(first, one) <= SUPPORT_M).sort((a, b) => gapOf(first, a) - gapOf(first, b))[0]
    if (own) kept.add(own)
  }
  // A Set grows while it is walked: each one brings its own neighbours.
  for (const one of kept) {
    if (kept.size >= MOST) break
    if (!climbs(one)) for (const other of all) if (!kept.has(other) && gapOf(one, other) <= (climbs(other) ? SUPPORT_M : LINK_M)) kept.add(other)
  }
  return { members: members.filter((one) => kept.has(one)), carpets: carpets.filter((one) => kept.has(one)) }
}

/** How far a spot is from a patch (m), 0 inside it. */
export function fromRing(p: Spot, ring: readonly Spot[]): number {
  if (insideRing(ring as Spot[], p.x, p.y)) return 0
  let best = Infinity
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[j], ring[i]]
    const [ux, uy] = [b.x - a.x, b.y - a.y]
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * ux + (p.y - a.y) * uy) / (ux * ux + uy * uy || 1)))
    best = Math.min(best, Math.hypot(p.x - a.x - ux * t, p.y - a.y - uy * t))
  }
  return best
}

/** So many rings from its foot to the edge of its grown crown: in each, the years its leaves are over it. */
const RINGS = 24
function ringsOf(spread: readonly number[], r: number): Int32Array {
  return Int32Array.from({ length: RINGS }, (_, ring) => {
    const d = ((ring + 0.5) / RINGS) * r
    let mask = 0
    for (let year = 0; year < YEARS; year++) if (spread[year] / 2 >= d) mask |= 1 << year
    return mask
  })
}

/** The layers and the soil, each year of the plan: one walk over the ground of the guild. */
function read(members: readonly Member[], carpets: readonly Carpet[], today: number): Pick<Guild, 'layers' | 'missing' | 'soil'> {
  // Up a wall, a climber takes no ground.
  const grounded = members.filter((one) => one.strata !== 'vine')
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  const grow = (x: number, y: number, r: number) => {
    box.left = Math.min(box.left, x - r); box.right = Math.max(box.right, x + r)
    box.top = Math.min(box.top, y - r); box.bottom = Math.max(box.bottom, y + r)
  }
  for (const { x, y, radius } of grounded) grow(x, y, radius)
  for (const { ring } of carpets) for (const { x, y } of ring) grow(x, y, 0)
  const layers: Guild['layers'] = {}
  const sizes = new Map(members.map((one) => [one, everyYear(one.plant)]))
  const cell = Math.max(FINE_M, Math.sqrt(Math.max(0, (box.right - box.left) * (box.bottom - box.top)) / SQUARES))
  const cols = grounded.length || carpets.length ? Math.max(1, Math.ceil((box.right - box.left) / cell)) : 0
  const rows = cols ? Math.max(1, Math.ceil((box.bottom - box.top) / cell)) : 0
  const ground = new Uint8Array(cols * rows)
  // One bit a year: 31 of them fit in a number.
  const low = new Int32Array(cols * rows)
  const under: Partial<Record<Role, Int32Array>> = {}
  const underOf = (role: Role) => (under[role] ??= new Int32Array(cols * rows))
  for (const one of grounded) {
    const years = sizes.get(one)!
    const masks = one.roles.map(underOf)
    const covers = COVERS.has(one.strata)
    const r = Math.max(one.radius, cell * 0.71)
    const rings = ringsOf(years.spread, r)
    const [c0, c1] = [Math.max(0, Math.floor((one.x - r - box.left) / cell)), Math.min(cols - 1, Math.floor((one.x + r - box.left) / cell))]
    const [r0, r1] = [Math.max(0, Math.floor((one.y - r - box.top) / cell)), Math.min(rows - 1, Math.floor((one.y + r - box.top) / cell))]
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const [dx, dy] = [box.left + (col + 0.5) * cell - one.x, box.top + (row + 0.5) * cell - one.y]
        const d = Math.sqrt(dx * dx + dy * dy)
        if (d > r) continue
        const i = row * cols + col
        ground[i] = 1
        const mask = rings[Math.min(RINGS - 1, Math.floor((d / r) * RINGS))]
        if (covers) low[i] |= mask
        for (const list of masks) list[i] |= mask
      }
    }
  }
  // A patch is a carpet: each year its plants cover a share of it, wherever each of them stands.
  const inPatch = new Int16Array(cols * rows)
  const patchCover = carpets.map(({ ring, lines }, index) => {
    const area = Math.max(0.1, ringArea(ring))
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (insideRing(ring as Spot[], box.left + (col + 0.5) * cell, box.top + (row + 0.5) * cell)) { inPatch[row * cols + col] = index + 1; ground[row * cols + col] = 1 }
      }
    }
    return lines.map((line) => {
      const { spread, height } = everyYear(line.plant)
      const density = line.quantity / area
      // What covers the soil runs over it: planted at the density of its layer, its carpet is closed once it is grown.
      const runs = line.strata === 'ground_cover' ? Math.min(1, density / DENSITY.ground_cover) / Math.max(0.01, ...spread) ** 2 : 0
      return { line, height, cover: spread.map((wide) => Math.min(1, Math.max(density, runs) * wide * wide)) }
    })
  })
  const carpetOf = patchCover.map((lines) => Array.from({ length: YEARS }, (_, year) => lines.reduce((bare, { line, cover }) => (COVERS.has(line.strata) ? bare * (1 - cover[year]) : bare), 1)))
  const bare = new Array<number>(YEARS).fill(0)
  const shares: Partial<Record<Role, number[]>> = {}
  let squares = 0
  const held = Object.entries(under) as [Role, Int32Array][]
  for (const [role] of held) shares[role] = new Array<number>(YEARS).fill(0)
  patchCover.flat().forEach(({ line }) => line.roles.forEach((role) => { shares[role] ??= new Array<number>(YEARS).fill(0) }))
  const inEach = new Array<number>(carpets.length).fill(0)
  // Many squares have the same years: they are counted together.
  const alike = new Map<number, number>()
  for (let i = 0; i < ground.length; i++) {
    if (!ground[i]) continue
    squares++
    if (inPatch[i]) inEach[inPatch[i] - 1]++
    const key = low[i] * 64 + inPatch[i]
    alike.set(key, (alike.get(key) ?? 0) + 1)
  }
  for (const [key, count] of alike) {
    const patch = (key % 64) - 1
    const mask = Math.floor(key / 64)
    for (let year = 0; year < YEARS; year++) if (!(mask & (1 << year))) bare[year] += count * (patch >= 0 ? carpetOf[patch][year] : 1)
  }
  for (const [role, list] of held) {
    const masks = new Map<number, number>()
    for (let i = 0; i < list.length; i++) if (list[i]) masks.set(list[i], (masks.get(list[i]) ?? 0) + 1)
    for (const [mask, count] of masks) for (let year = 0; year < YEARS; year++) if (mask & (1 << year)) shares[role]![year] += count
  }
  patchCover.forEach((lines, index) => lines.forEach(({ line, cover }) => line.roles.forEach((role) => cover.forEach((share, year) => { shares[role]![year] += share * inEach[index] }))))

  const from = Math.min(GROWTH_YEARS, Math.max(0, Math.floor(today)))
  for (const role of ROLES) {
    const own = members.filter((one) => one.roles.includes(role))
    const lines = patchCover.flat().filter(({ line }) => line.roles.includes(role))
    if (!own.length && !lines.length) continue
    const height = Array.from({ length: YEARS }, (_, year) => Math.max(0, ...own.map((one) => sizes.get(one)!.height[year]), ...lines.map((one) => one.height[year])))
    const share = (shares[role] ?? new Array<number>(YEARS).fill(0)).map((sum) => (squares ? Math.min(1, sum / squares) : 0))
    const grown = Math.max(...share)
    const tall = Math.max(...height)
    // A climber is there when it has its height, the others when they have their width.
    const full = role === 'climber' || !grown ? height.findIndex((h, year) => year >= from && h >= tall * FULL) : share.findIndex((s, year) => year >= from && s >= grown * FULL)
    layers[role] = { named: namesOf([...own.map((one) => ({ ...one, count: 1 })), ...lines.map(({ line }) => ({ ...line, count: line.quantity }))]), height, share, full: full < 0 ? GROWTH_YEARS : full }
  }
  const soil = bare.map((sum) => (squares ? Math.min(1, sum / squares) : 1))
  const closes = soil.findIndex((share, year) => year >= from && share <= CLOSED)
  return { layers, missing: ROLES.filter((role) => !layers[role]), soil: { areaM2: squares * cell * cell, bare: soil, closes: closes < 0 ? null : closes } }
}

const everyYear = (plant: Grown & { until?: number | null; climbsOnM?: number | null }) => {
  const sizes = Array.from({ length: YEARS }, (_, year) => {
    const age = year - plant.start
    // Planted in the course of a year, it is there that year.
    const there = age > -1 ? Math.max(0, age) : age
    const size = sizeAt(plant, there) ?? { spread: 0, height: 0 }
    return plant.strata === 'vine' ? { ...size, height: standsAt(plant, there)?.height ?? 0 } : size
  })
  return { spread: sizes.map(({ spread }) => spread), height: sizes.map(({ height }) => height) }
}

function namesOf(list: { speciesId: number | null; name: string; count: number }[]): Named[] {
  const found = new Map<string, Named>()
  for (const { speciesId, name, count } of list) {
    const one = found.get(name)
    if (one) one.count += count
    else found.set(name, { speciesId, name, count })
  }
  return [...found.values()].sort((a, b) => b.count - a.count)
}

function ringArea(ring: readonly Spot[]): number {
  let twice = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) twice += ring[j].x * ring[i].y - ring[i].x * ring[j].y
  return Math.abs(twice) / 2
}
