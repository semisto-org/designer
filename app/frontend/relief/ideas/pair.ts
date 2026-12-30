// What differs between two ideas for one land (relief/ideas): what is only in
// one, what stands elsewhere in the other. What both share, and what stands
// at the same place in both, is not a difference. Pure, tested in
// test/frontend/relief.

import type { Position } from 'geojson'
import type { MapFeature } from '@/types'
import { NAMING, same as alike, stateOf } from '../../map/editor/steps.ts'

export type Moved = { first: MapFeature; second: MapFeature }
/** Several things that went the same way together: an orchard carried uphill. */
export type Move = { pairs: Moved[]; metres: number }
/** `changed`: at the same place, another depth, another height, other notes. */
export type Differences = { first: MapFeature[]; second: MapFeature[]; moves: Move[]; changed: Moved[]; same: Moved[] }

type Item = { feature: MapFeature; x: number; y: number; kin: string; outline: string }
/** Two crowns side by side are two trees; the same tree a little further is one, moved. */
const NEAR_M = 10
/** Things that went together went the same way, to the metre or so a hand is sure of. */
const TOGETHER_M = 1.5
const LAT_M = 111_320

/** What makes two elements the same thing in two ideas: a plant its species, anything else its kind and its name. */
function kinOf({ properties: p }: MapFeature): string {
  const own = p as unknown as Record<string, unknown>
  const plant = p.layer === 'plants' && p.kind === 'plant'
  return plant ? `plant:${own.species_id ?? p.name}:${own.variety_id ?? ''}` : `${p.layer}:${p.kind}:${(p.name ?? '').trim().toLowerCase()}`
}

/** What each copy has of its own (MapVariant.copy_feature!), or the numbers of what it names there. */
const ITS_OWN: ReadonlySet<string> = new Set([...NAMING, 'number', 'phase_id'])

/** The same in both, but for the idea it is in. */
function identical(one: MapFeature, other: MapFeature): boolean {
  const [a, b] = [one, other].map((feature) => {
    const { variant_id: _, geometry: __, properties, ...own } = stateOf(feature)
    return { ...own, properties: Object.fromEntries(Object.entries(properties).filter(([key, value]) => value != null && !ITS_OWN.has(key))) }
  })
  return alike(a, b)
}

function positions(coordinates: unknown): Position[] {
  if (!Array.isArray(coordinates)) return []
  return typeof coordinates[0] === 'number' ? [coordinates as Position] : coordinates.flatMap(positions)
}

function itemsOf(features: readonly MapFeature[], lat: number): Item[] {
  const wide = LAT_M * Math.cos((lat * Math.PI) / 180)
  return features.flatMap((feature) => {
    const all = 'coordinates' in feature.geometry ? positions(feature.geometry.coordinates) : []
    if (!all.length) return []
    const [lng, north] = [0, 1].map((k) => all.reduce((sum, p) => sum + p[k], 0) / all.length)
    return [{ feature, x: lng * wide, y: north * LAT_M, kin: kinOf(feature), outline: all.map((p) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`).join(' ') }]
  })
}

const byKin = (items: Iterable<Item>) => {
  const map = new Map<string, Item[]>()
  for (const item of items) map.set(item.kin, [...(map.get(item.kin) ?? []), item])
  return map
}

/** The own elements of two ideas, told apart. */
export function differences(first: readonly MapFeature[], second: readonly MapFeature[]): Differences {
  const some = first[0] ?? second[0]
  const lat = some && 'coordinates' in some.geometry ? positions(some.geometry.coordinates)[0]?.[1] ?? 50 : 50
  const [a, b] = [new Set(itemsOf(first, lat)), new Set(itemsOf(second, lat))]
  const same: Moved[] = []
  const changed: Moved[] = []
  const take = (one: Item, other: Item) => { a.delete(one); b.delete(other); return { first: one.feature, second: other.feature } }

  // At the same place.
  const there = new Map<string, Item[]>()
  for (const item of b) there.set(`${item.kin}|${item.outline}`, [...(there.get(`${item.kin}|${item.outline}`) ?? []), item])
  for (const item of [...a]) {
    const twin = there.get(`${item.kin}|${item.outline}`)?.pop()
    if (twin) (identical(item.feature, twin.feature) ? same : changed).push(take(item, twin))
  }

  // Gone the same way together: the way most of them agree on, then the next.
  const moves: Move[] = []
  for (;;) {
    const kin = byKin(b)
    const ways = new Map<string, Array<[Item, Item]>>()
    for (const one of a) {
      for (const other of kin.get(one.kin) ?? []) {
        // Each way counts in the squares around it: a hand's metre never splits a group.
        const [c, r] = [Math.floor((other.x - one.x) / TOGETHER_M), Math.floor((other.y - one.y) / TOGETHER_M)]
        for (const [dc, dr] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const key = `${c + dc},${r + dr}`
          const way = ways.get(key)
          if (way) way.push([one, other])
          else ways.set(key, [[one, other]])
        }
      }
    }
    let best: Array<[Item, Item]> = []
    for (const way of ways.values()) {
      const seen = new Set<Item>()
      const sure = way.filter(([one, other]) => !seen.has(one) && !seen.has(other) && seen.add(one) && seen.add(other))
      if (sure.length > best.length || (sure.length === best.length && sure.length > 1 && reach(sure) < reach(best))) best = sure
    }
    // Two of the same species always lie one way or another from two others: three agree on purpose.
    if (best.length < 3) break
    moves.push({ pairs: best.map(([one, other]) => take(one, other)), metres: reach(best) })
  }

  // One by one: the nearest of its kind close by; a thing that has only one of its kind and name, wherever it is.
  const left = byKin(a)
  const right = byKin(b)
  const near = [...left].flatMap(([kin, items]) => items.flatMap((one) => (right.get(kin) ?? []).map((other) => ({ one, other, metres: Math.hypot(other.x - one.x, other.y - one.y), only: items.length === 1 && right.get(kin)!.length === 1 && !kin.startsWith('plant:') }))))
  for (const { one, other, metres, only } of near.sort((m, n) => m.metres - n.metres)) {
    if ((metres > NEAR_M && !only) || !a.has(one) || !b.has(other)) continue
    moves.push({ pairs: [take(one, other)], metres })
  }
  return { first: [...a].map((item) => item.feature), second: [...b].map((item) => item.feature), moves, changed, same }
}

const reach = (pairs: ReadonlyArray<[Item, Item]>) => (pairs.length ? pairs.reduce((sum, [one, other]) => sum + Math.hypot(other.x - one.x, other.y - one.y), 0) / pairs.length : Infinity)

/** The twin of an element in the other idea; `same`: it is there just as here. */
export function twinOf({ same, changed, moves }: Differences, id: number): { twin: MapFeature; same: boolean } | null {
  for (const [list, there] of [[same, true], [changed, false], [moves.flatMap((move) => move.pairs), false]] as const) {
    for (const { first, second } of list) {
      if (first.properties.id === id) return { twin: second, same: there }
      if (second.properties.id === id) return { twin: first, same: there }
    }
  }
  return null
}
