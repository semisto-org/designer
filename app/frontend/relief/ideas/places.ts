// The places whose sun is worth comparing between two ideas (relief/ideas):
// first where one grows vegetables, then where one sits, then what the person
// named. A place both ideas have is one line, each idea with its own outline
// when one of them moved it. Pure, tested in test/frontend/relief.

import type { Geometry } from 'geojson'

type Feature = { geometry: Geometry | null; properties: Record<string, unknown> | null }
export type Place = { key: string; id: number; kind: string; name: string | null; geometry: Geometry }
/** One line of the comparison: null where an idea does not have it. */
export type PlacePair = { key: string; kind: string; name: string | null; first: Place | null; second: Place | null }

/** Lines the comparison has room for. */
export const PLACES = 3

const VEGETABLES = /potager|l[ée]gume|mara[iî]ch|moestuin|groente|vegetable|kitchen garden/i
/** A place where one grows vegetables, as the person called it. */
export const isVegetables = (name: string | null) => name != null && VEGETABLES.test(name)
const plain = (name: unknown) => (typeof name === 'string' && name.trim() ? name.trim() : null)

/** How much the sun there matters to someone: the lower the sooner; null, not at all. */
function rank(kind: string, layer: string, name: string | null, surface: boolean): number | null {
  if (surface && isVegetables(name)) return 0
  if (kind === 'terrace') return 1
  if (kind === 'nursery_bed' || kind === 'greenhouse') return 2
  if (kind === 'raised_bed') return 3
  if (kind === 'playground' || kind === 'gathering_circle') return 4
  // A zone drawn and named: « Coin des enfants », « Prairie des moutons ».
  if (surface && name && (kind === 'zone' || layer === 'drawings')) return 5
  if (kind === 'beehive' || kind === 'table') return 6
  return null
}

/** The places of one idea, those whose sun matters most first. */
export function placesOf(features: readonly Feature[]): Place[] {
  const found: Array<Place & { rank: number }> = []
  for (const { geometry, properties } of features) {
    if (!geometry || !properties || properties.status === 'draft' || properties.layer === 'networks') continue
    const surface = geometry.type === 'Polygon' || geometry.type === 'MultiPolygon'
    if (!surface && geometry.type !== 'Point') continue
    const [kind, name] = [String(properties.kind ?? ''), plain(properties.name)]
    const order = rank(kind, String(properties.layer ?? ''), name, surface)
    if (order != null) found.push({ key: `${kind}:${name?.toLowerCase() ?? ''}`, id: Number(properties.id), kind, name, geometry, rank: order })
  }
  found.sort((a, b) => a.rank - b.rank || Number(b.name != null) - Number(a.name != null) || a.id - b.id)
  // One bed stands for its row: six lines about the same sun teach nothing.
  const seen = new Set<string>()
  return found.flatMap(({ rank: _, ...place }) => {
    const row = place.kind === 'raised_bed' ? 'raised_bed' : place.key
    if (seen.has(row)) return []
    seen.add(row)
    return [place]
  })
}

/** The same places in two ideas, line by line. */
export function pairPlaces(first: readonly Place[], second: readonly Place[]): PlacePair[] {
  const others = new Map(second.map((place) => [place.key, place]))
  const both = first.map((place): PlacePair => {
    const twin = others.get(place.key) ?? null
    others.delete(place.key)
    return { key: place.key, kind: place.kind, name: place.name, first: place, second: twin }
  })
  const only = [...others.values()].map((place): PlacePair => ({ key: place.key, kind: place.kind, name: place.name, first: null, second: place }))
  // What both have is what can be compared.
  return [...both.filter((pair) => pair.second), ...both.filter((pair) => !pair.second), ...only].slice(0, PLACES)
}
