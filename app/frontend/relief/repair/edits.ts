// Copies, another species, another kind, taken away: what the ring around an
// object does, as steps of the history.

import type { Geometry } from 'geojson'
import { ELEMENT_FAMILIES, elementFor } from '@/map/drawing/catalog'
import { duplicateInput } from '@/map/editor/duplicate'
import { edited, NAMING, stateOf, type Change, type ElementState } from '@/map/editor/steps'
import type { MapFeature } from '@/types'
import type { ElementSpec } from '@/types/drawing'

export const deleted = (features: readonly MapFeature[]): Change[] => features.map((feature) => ({ is: 'taken', id: feature.properties.id, state: stateOf(feature) }))

/** Copies of a group, laid where `geometryOf` says; what one names of another in the group, its copy names of the other's copy. */
export function copied(features: readonly MapFeature[], geometryOf: (feature: MapFeature) => Geometry, fresh: () => number): Change[] {
  const ids = new Map(features.map((feature) => [feature.properties.id, fresh()]))
  // What names another comes after it: the server knows it by then.
  const names = (feature: MapFeature) => (NAMING.some((key) => ids.has(Number((feature.properties as Record<string, unknown>)[key]))) ? 1 : 0)
  return [...features].sort((a, b) => names(a) - names(b)).map((feature) => {
    const { geometry, properties = {}, name = null, notes = null, style = {}, tags = [], layer, kind } = duplicateInput(feature, geometryOf(feature))
    const own: Record<string, unknown> = { ...properties }
    for (const key of NAMING) {
      if (own[key] == null || Array.isArray(own[key]) || !Number.isFinite(Number(own[key]))) continue
      const twin = ids.get(Number(own[key]))
      if (twin != null) own[key] = twin
      else if (key === 'from_id' || key === 'to_id' || key === 'climbs_on') delete own[key]
    }
    const state: ElementState = { geometry, layer, kind, name, notes, status: 'active', variant_id: feature.properties.variant_id ?? null, style: style ?? {}, tags: tags ?? [], properties: own }
    return { is: 'made', id: ids.get(feature.properties.id)!, state, making: { copyOf: feature.properties.id } }
  })
}

/** Another plant in the same hole: its species changes, the rest of its sheet stays. */
export function swapped(features: readonly MapFeature[], species: number, variety: number | null): Change[] {
  return features.flatMap((feature) => {
    const before = stateOf(feature)
    const properties: Record<string, unknown> = { ...before.properties, species_id: species }
    if (variety != null) properties.variety_id = variety
    else delete properties.variety_id
    const change = edited(feature.properties.id, before, { ...before, properties })
    return change ? [change] : []
  })
}

/** The kinds an element can become: those of its family that are drawn the same way. */
export function kindsLike(feature: MapFeature): ElementSpec[] {
  const spec = elementFor(feature.properties.kind)
  if (!spec) return []
  const type = feature.geometry.type
  const same = (one: ElementSpec) => one.pickable && one.geometries.includes(type as never)
  const section = ELEMENT_FAMILIES.flatMap((family) => family.sections).find((one) => one.specs.some(({ kind }) => kind === spec.kind))
  const near = section?.specs.filter(same) ?? []
  const family = ELEMENT_FAMILIES.find((one) => one.sections.includes(section!))
  const others = family?.sections.filter((one) => one !== section).flatMap((one) => one.specs.filter(same)) ?? []
  return [...near, ...others].filter(({ kind, layer }) => kind !== spec.kind && layer === spec.layer)
}

/** A bench becomes a table: where it stands, its side and its notes stay, its sizes are the new one's unless the person had set them. */
export function become(feature: MapFeature, next: ElementSpec): Change[] {
  const before = stateOf(feature)
  const was = elementFor(feature.properties.kind)
  const known = new Set(was?.fields.map((field) => field.key) ?? [])
  const takes = new Map(next.fields.map((field) => [field.key as string, field]))
  const properties: Record<string, unknown> = { ...next.defaults }
  for (const [key, value] of Object.entries(before.properties)) {
    const field = takes.get(key)
    // A size nobody touched is the old kind's own.
    const usual = JSON.stringify(was?.defaults[key]) === JSON.stringify(value)
    if (field ? !usual && (field.type !== 'select' || (field.options as readonly unknown[] | undefined)?.includes(value)) : !known.has(key) && !(key in (was?.defaults ?? {}))) properties[key] = value
  }
  if (takes.has('rotation_deg') && before.properties.rotation_deg != null) properties.rotation_deg = before.properties.rotation_deg
  const change = edited(feature.properties.id, before, { ...before, kind: next.kind, layer: next.layer, properties })
  return change ? [change] : []
}
