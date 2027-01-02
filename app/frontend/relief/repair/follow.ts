// What goes with what one moves: a ditch keeps its end at the pond, the
// spillway and the reeds go with it, the vine with its tree. Read once, when
// the hand takes something. Pure, tested in test/frontend/relief.

import type { MapFeature } from '@/types'
import type { Spot } from '../stroke/drain.ts'
import { inside } from '../shapeTool.ts'

/**
 * `rides`: it moves as one with `on`. `tied`: a line, one end or both of
 * which go with an element (its number), the other staying where it is.
 */
export type Kin = { feature: MapFeature } & ({ how: 'rides'; on: number } | { how: 'tied'; first: number | null; last: number | null })

/** A spillway this near a pond is that pond's (MapFeature::WaterLinks::SPILLWAY_SNAP_M). */
const SPILLWAY_M = 2
/** Points that stand by themselves and are not carried by the surface they are on. */
const OWN_GROUND = new Set(['note_point', 'storm_observation', 'infiltration_test', 'boundary_stone', 'season_sign', 'valve', 'meter', 'socket', 'tap'])
/** Surfaces so wide that what stands in them is not theirs. */
const OPEN_GROUND = new Set(['land_cover', 'paddock', 'wet_area', 'parking', 'permaculture_zone', 'graded_terrace'])

const numbered = (value: unknown) => (value == null || value === '' ? null : Number(value))

/** `lives`: a plant at home in water; any other that a pond covered stays where it is, and is told so. */
export function kinOf(
  held: readonly MapFeature[], features: readonly MapFeature[], linesOf: (feature: MapFeature) => Spot[][], lives: (feature: MapFeature) => boolean = () => true,
): Kin[] {
  const own = new Set(held.map((feature) => feature.properties.id))
  const taken = new Set(own)
  const kin: Kin[] = []
  const add = (one: Kin) => { taken.add(one.feature.properties.id); kin.push(one) }

  const surfaces = held.filter(({ geometry, properties: { layer, kind } }) => geometry.type.endsWith('Polygon') && layer !== 'drawings' && layer !== 'notes' && !OPEN_GROUND.has(kind))
    .map((feature) => ({ id: feature.properties.id, pond: feature.properties.layer === 'water', ring: linesOf(feature)[0] ?? [] }))
  for (const feature of features) {
    const { id, kind, status, climbs_on: climbs } = feature.properties as MapFeature['properties'] & { climbs_on?: unknown }
    if (taken.has(id) || status !== 'active') continue
    const tree = numbered(climbs)
    if (tree != null && own.has(tree)) { add({ feature, how: 'rides', on: tree }); continue }
    if (!surfaces.length) continue
    if (feature.geometry.type === 'Point') {
      if (OWN_GROUND.has(kind)) continue
      const [at] = linesOf(feature)[0] ?? []
      const under = at && surfaces.find(({ ring, pond }) => inside(at, ring) || (kind === 'spillway' && pond && far(at, ring) <= SPILLWAY_M))
      if (under && (!under.pond || lives(feature))) add({ feature, how: 'rides', on: under.id })
    } else if (kind === 'pontoon') {
      const spots = linesOf(feature).flat()
      const under = surfaces.find(({ ring, pond }) => pond && spots.some((p) => inside(p, ring)))
      if (under) add({ feature, how: 'rides', on: under.id })
    }
  }

  // A swale stays on its contour whatever happens at its end; a pipe or a ditch holds on to what it joins.
  const moving = new Set(taken)
  for (const feature of features) {
    const { id, kind, status, from_id: from, to_id: to } = feature.properties as MapFeature['properties'] & { from_id?: unknown; to_id?: unknown }
    if (feature.geometry.type !== 'LineString' || kind === 'swale' || status !== 'active') continue
    const [first, last] = [numbered(from), numbered(to)]
    if (first == null && last == null) continue
    const [a, b] = [first != null && moving.has(first), last != null && moving.has(last)]
    // Held itself and tied to nothing that moves: it goes with the hand, and joins what it touches there.
    if (!a && !b) continue
    const one: Kin = { feature, how: 'tied', first: a ? first : null, last: b ? last : null }
    const index = kin.findIndex((other) => other.feature.properties.id === id)
    if (index >= 0) kin[index] = one
    else kin.push(one)
  }
  return kin
}

function far(p: Spot, ring: readonly Spot[]): number {
  let least = Infinity
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const [ux, uy] = [b.x - a.x, b.y - a.y]
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * ux + (p.y - a.y) * uy) / (ux * ux + uy * uy || 1)))
    least = Math.min(least, Math.hypot(p.x - a.x - ux * t, p.y - a.y - uy * t))
  })
  return least
}
