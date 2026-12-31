// From one idea into the other (relief/ideas): a hedge, a pond, a circled
// guild. It stands there as it stands here; the very same one, that the other
// idea had moved, comes to this place instead of standing twice (pair.ts: it
// was copied from it, nothing else is ever moved). One gesture, undone like
// any other. Pure, tested in test/frontend/relief.

import type { MapFeature } from '@/types'
import { edited, NAMING, renamedValue, stateOf, type Change } from '../../map/editor/steps.ts'
import { copyable, namedBy } from './apart.ts'
import { twinOf, type Differences } from './pair.ts'

export type Carried = {
  changes: Change[]
  /** Elements that now stand in the other idea as they stand here. */
  count: number
  /** Those the other idea had already, at the same place or because both share them. */
  already: number
}

export function carried(features: readonly MapFeature[], into: number, differ: Differences, fresh: () => number): Carried {
  const own = features.filter((feature) => feature.properties.variant_id != null && feature.properties.variant_id !== into)
  const twins = new Map(own.flatMap((feature) => { const found = twinOf(differ, feature.properties.id); return found ? [[feature.properties.id, found] as const] : [] }))
  const ids = new Map<number, number>()
  for (const { properties: { id } } of own) ids.set(id, twins.get(id)?.twin.properties.id ?? fresh())
  const changes: Change[] = []
  let already = features.length - own.length
  const names = (feature: MapFeature) => (namedBy(feature.properties as never).some((id) => ids.has(id)) ? 1 : 0)
  for (const feature of [...own].sort((a, b) => names(a) - names(b))) {
    const { id } = feature.properties
    const state = stateOf(feature)
    // What it names is there under another number: its own twin, or the shared one.
    const properties: Record<string, unknown> = Object.fromEntries(Object.entries(copyable(state.properties)).filter(([key]) => key !== 'phase_id').map(([key, value]) => [key, (NAMING as readonly string[]).includes(key) ? renamedValue(key, value, here(value)) : value]))
    for (const key of NAMING) {
      const gone = namedBy({ [key]: state.properties[key] }).some(lost)
      if (gone && (key === 'from_id' || key === 'to_id' || key === 'climbs_on')) delete properties[key]
    }
    const after = { ...state, variant_id: into, properties }
    const twin = twins.get(id)
    // The one already there keeps its number and its phase; a new one joins a phase when someone says so (MapVariant.copy_feature!).
    if (twin) Object.assign(properties, Object.fromEntries(Object.entries(stateOf(twin.twin).properties).filter(([key]) => key === 'number' || key === 'swapped' || key === 'phase_id')))
    if (!twin) { changes.push({ is: 'made', id: ids.get(id)!, state: after, making: { copyOf: id, twin: true } }); continue }
    const change = edited(twin.twin.properties.id, stateOf(twin.twin), after)
    if (change) changes.push(change)
    else already++
  }
  return { changes, count: changes.length, already }

  /** The numbers what this value speaks of has in the other idea. */
  function here(value: unknown): ReadonlyMap<number, number> {
    if (value == null) return ids
    const found = new Map(ids)
    for (const one of namedBy({ from_id: value })) if (!found.has(one)) { const twin = twinOf(differ, one); if (twin) found.set(one, twin.twin.properties.id) }
    return found
  }
  /** What the other idea does not have: only in this one, and not carried with it. */
  function lost(id: number): boolean {
    return !ids.has(id) && [...differ.first, ...differ.second].some((feature) => feature.properties.id === id)
  }
}
