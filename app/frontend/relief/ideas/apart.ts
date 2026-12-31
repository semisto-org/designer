// While two ideas are side by side (relief/ideas), what a gesture changes of
// the project they share, it changes in the idea one draws in only: each other
// idea keeps the element as it was, as its own. One gesture still, so one
// « Annuler » makes it common again. What is on the ground is there in every
// idea, and stays common. Pure, tested in test/frontend/relief.

import type { MapFeature } from '@/types'
import { isAnnotationLayer, isPlanned } from '../../map/scenario.ts'
import { NAMING, renamedValue, stateOf, type Change, type ElementState } from '../../map/editor/steps.ts'

/** What one gesture may change at once (Arrangement::LIMIT). */
const LIMIT = 400

export type Apart = {
  /** The idea one draws in. */
  idea: number
  /** Every other idea of the place, seen or not. */
  others: readonly number[]
  /** Every element, as the page shows it before this gesture. */
  elements: readonly MapFeature[]
  fresh: () => number
}

/** A project every idea shares: neither on the ground, nor one idea's own. */
export function isShared({ properties }: MapFeature): boolean {
  return properties.variant_id == null && properties.status === 'active' && (isPlanned(properties) || isAnnotationLayer(properties.layer))
}

/** The elements another one names: a pipe's two ends, where a pond's soil goes. */
export function namedBy(properties: Record<string, unknown>): number[] {
  return NAMING.flatMap((key) => {
    const value = properties[key]
    if (value == null) return []
    return (Array.isArray(value) ? value.map((one) => (one as { to?: unknown } | null)?.to) : [value]).flatMap((id) => (Number.isFinite(Number(id)) && id != null ? [Number(id)] : []))
  })
}

/** What a copy leaves to the one it was made from: a plant's number is its own on the whole map, the server gives the next one. */
export const copyable = (properties: Record<string, unknown>) => Object.fromEntries(Object.entries(properties).filter(([key]) => key !== 'number' && key !== 'swapped'))

const renamed = (properties: Record<string, unknown>, ids: ReadonlyMap<number, number>) => Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, renamedValue(key, value, ids)]))

/** The gesture as it is done with two ideas side by side; `parted`: how many elements stopped being shared. */
export function apart(changes: readonly Change[], { idea, others, elements, fresh }: Apart): { changes: Change[]; parted: number } {
  const byId = new Map(elements.map((feature) => [feature.properties.id, feature]))
  const touched = changes.flatMap((change) => {
    const feature = change.is === 'made' ? undefined : byId.get(change.id)
    return feature && isShared(feature) ? [feature] : []
  })
  const drawn = changes.map((change): Change => (change.is === 'made' && change.state.variant_id == null && isNew(change.state) ? { ...change, state: { ...change.state, variant_id: idea } } : change))
  if (!touched.length || !others.length) return { changes: drawn, parted: 0 }

  // A ditch that leaves the pond comes with it: in each idea it leaves that idea's pond.
  const parts = new Map(touched.map((feature) => [feature.properties.id, feature]))
  const naming = elements.filter((feature) => NAMING.some((key) => (feature.properties as Record<string, unknown>)[key] != null))
  for (let more = true; more;) {
    more = false
    for (const feature of naming) {
      if (parts.has(feature.properties.id) || !isShared(feature) || !namedBy(feature.properties as never).some((id) => parts.has(id))) continue
      parts.set(feature.properties.id, feature)
      more = true
    }
  }

  const out: Change[] = drawn.map((change): Change => {
    if (!parts.has(change.id) || change.is === 'made') return change
    if (change.is === 'edited') return { ...change, from: { ...change.from, variant_id: [null] }, to: { ...change.to, variant_id: [idea] } }
    // Taken away here: the first of the others keeps the very element, with all that was said of it.
    return { is: 'edited', id: change.id, ...(change.with != null ? { with: change.with } : {}), from: { variant_id: [null] }, to: { variant_id: [others[0]] } }
  })
  const taken = new Set(changes.filter((change) => change.is === 'taken').map((change) => change.id))
  const spoken = new Set(changes.map((change) => change.id))
  for (const id of parts.keys()) if (!spoken.has(id)) out.push({ is: 'edited', id, from: { variant_id: [null] }, to: { variant_id: [idea] } })

  for (const other of others) {
    const kept = [...parts.values()].filter(({ properties: { id } }) => !(taken.has(id) && other === others[0]))
    const ids = new Map(kept.map((feature) => [feature.properties.id, fresh()]))
    // What names another comes after it: the server knows it by then.
    const names = (feature: MapFeature) => (namedBy(feature.properties as never).some((id) => ids.has(id)) ? 1 : 0)
    for (const feature of [...kept].sort((a, b) => names(a) - names(b))) {
      const state = stateOf(feature)
      out.push({ is: 'made', id: ids.get(feature.properties.id)!, state: { ...state, variant_id: other, properties: renamed(copyable(state.properties), ids) }, making: { copyOf: feature.properties.id, twin: true } })
    }
    // What that idea had of its own and named the shared one names its copy.
    for (const feature of naming) {
      if (feature.properties.variant_id !== other || !namedBy(feature.properties as never).some((id) => ids.has(id))) continue
      const before = stateOf(feature).properties
      const after = renamed(before, ids)
      const keys = NAMING.filter((key) => before[key] != null && JSON.stringify(before[key]) !== JSON.stringify(after[key]))
      const values = (all: Record<string, unknown>) => Object.fromEntries(keys.map((key) => [`properties.${key}`, [all[key]] as [unknown]]))
      out.push({ is: 'edited', id: feature.properties.id, from: values(before), to: values(after) })
    }
  }
  return out.length > LIMIT ? { changes: [...changes], parted: 0 } : { changes: out, parted: parts.size }
}

/** A new element that is a project: what is on the ground is every idea's. */
const isNew = ({ layer, kind, properties }: ElementState) => isAnnotationLayer(layer) || isPlanned({ ...properties, layer, kind })
