// What differs between two ideas for one land (relief/ideas): what is only in
// one, what stands elsewhere in the other. What both share, and what stands
// at the same place in both, is not a difference. Two elements are the same
// thing when one was copied from the other, or both from the same one: never
// because one of its kind stands near by. Without that (an older idea), only
// what stands at the very same place is the same. Pure, tested in
// test/frontend/relief.

import type { Position } from 'geojson'
import type { MapFeature } from '@/types'
import { NAMING, same as alike, stateOf } from '../../map/editor/steps.ts'

export type Moved = { first: MapFeature; second: MapFeature }
/** Several things that went the same way together: an orchard carried uphill. */
export type Move = { pairs: Moved[]; metres: number }
/** `changed`: at the same place, another depth, another height, other notes. */
export type Differences = { first: MapFeature[]; second: MapFeature[]; moves: Move[]; changed: Moved[]; same: Moved[] }

type Spot = readonly [number, number]
type Item = { feature: MapFeature; root: number; kin: string; spots: Spot[]; at: Spot; outline: string }
/** Things that went together went the same way, to the metre or so a hand is sure of. */
const TOGETHER_M = 1.5
/** Fewer are said one by one. */
const GROUP = 3
/** A shape whose corners all went the same way, to so much (m), was moved; otherwise it was drawn again. */
const SAME_SHAPE_M = 0.05
const LAT_M = 111_320

/** What two elements that stand at the same place must share to be one thing: a plant its species, anything else its kind and its name. */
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

function itemsOf(features: readonly MapFeature[], lat: number, rootOf: (id: number) => number): Item[] {
  const wide = LAT_M * Math.cos((lat * Math.PI) / 180)
  return features.flatMap((feature) => {
    const all = 'coordinates' in feature.geometry ? positions(feature.geometry.coordinates) : []
    if (!all.length) return []
    const spots = all.map((p): Spot => [p[0] * wide, p[1] * LAT_M])
    const at: Spot = [0, 1].map((k) => spots.reduce((sum, p) => sum + p[k], 0) / spots.length) as unknown as Spot
    return [{ feature, root: rootOf(feature.properties.id), kin: kinOf(feature), spots, at, outline: all.map((p) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`).join(' ') }]
  })
}

/** Those of `there` under each key, the first ones last: `pop` gives them in order. */
function under(there: Iterable<Item>, keyOf: (item: Item) => string): Map<string, Item[]> {
  const map = new Map<string, Item[]>()
  for (const item of [...there].sort((m, n) => n.feature.properties.id - m.feature.properties.id)) {
    const key = keyOf(item)
    const those = map.get(key)
    if (those) those.push(item)
    else map.set(key, [item])
  }
  return map
}

/** The way a thing went, when it is the same shape elsewhere; null when it was drawn again. */
function wayOf(one: Item, other: Item): Spot | null {
  if (one.spots.length !== other.spots.length) return null
  const way: Spot = [other.at[0] - one.at[0], other.at[1] - one.at[1]]
  return one.spots.every((p, i) => Math.hypot(other.spots[i][0] - p[0] - way[0], other.spots[i][1] - p[1] - way[1]) < SAME_SHAPE_M) ? way : null
}

const metresOf = ([x, y]: Spot) => Math.hypot(x, y)

/** The own elements of two ideas, told apart. `rootOf`: the element each was first copied from, itself when nobody knows of any. */
export function differences(first: readonly MapFeature[], second: readonly MapFeature[], rootOf: (id: number) => number = (id) => id): Differences {
  const some = first[0] ?? second[0]
  const lat = some && 'coordinates' in some.geometry ? positions(some.geometry.coordinates)[0]?.[1] ?? 50 : 50
  const [a, b] = [new Set(itemsOf(first, lat, rootOf)), new Set(itemsOf(second, lat, rootOf))]
  const same: Moved[] = []
  const changed: Moved[] = []
  const went: Array<{ pair: Moved; way: Spot }> = []
  const meet = (keyOf: (item: Item) => string) => {
    const there = under(b, keyOf)
    for (const one of [...a]) {
      const other = there.get(keyOf(one))?.pop()
      if (!other) continue
      a.delete(one)
      b.delete(other)
      const pair = { first: one.feature, second: other.feature }
      if (one.outline === other.outline) { (identical(one.feature, other.feature) ? same : changed).push(pair); continue }
      const way = wayOf(one, other)
      if (way) went.push({ pair, way })
      else changed.push(pair)
    }
  }
  // Copied one from the other, and where it was; then wherever it went; then, for older ideas, the same thing at the same place.
  meet((item) => `${item.root}|${item.outline}`)
  meet((item) => String(item.root))
  meet((item) => `${item.kin}|${item.outline}`)

  // What went the same way went together: said once.
  const moves: Move[] = []
  const tell = (group: typeof went) => moves.push({ pairs: group.map(({ pair }) => pair), metres: group.reduce((sum, { way }) => sum + metresOf(way), 0) / group.length })
  let left = went
  while (left.length) {
    const like = (way: Spot) => left.filter((other) => metresOf([other.way[0] - way[0], other.way[1] - way[1]]) < TOGETHER_M)
    const best = left.map(({ way }) => like(way)).reduce((most, group) => (group.length > most.length ? group : most))
    if (best.length < GROUP) { left.forEach((one) => tell([one])); break }
    tell(best)
    left = left.filter((one) => !best.includes(one))
  }
  return { first: [...a].map((item) => item.feature), second: [...b].map((item) => item.feature), moves, changed, same }
}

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
