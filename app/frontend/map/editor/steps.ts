// What a step of the history did to each element, written so that it can be
// kept (a reload, a network that went away) and done again either way: the
// values it changed, before and after, or the whole element it made or took
// away. The content decides, not the lock number: a step applies when what it
// changed still is as it left it, whatever else changed on the element since,
// and says which values clash when someone changed the same ones.
// Pure, tested in test/frontend/map.

import type { Geometry } from 'geojson'
import type { MapFeature } from '@/types'

/** What an element is made of, apart from its number and its versions. */
export type ElementState = {
  geometry: Geometry
  layer: string
  kind: string
  name: string | null
  notes: string | null
  status: string
  variant_id: number | null
  style: Record<string, unknown>
  tags: string[]
  properties: Record<string, unknown>
}

/** « geometry », « name », « properties.depth_m »: its value, or nothing when the element did not have it. */
export type Values = Record<string, [] | [unknown]>

/** What grows in a patch made at once with it. */
export type PatchPlant = { species_id: number; variety_id: number | null; density: number }
/** How a new element is made, besides what it is: the composition of the patch copied, or its own. */
export type Making = { copyOf?: number; items?: PatchPlant[] }

export type Change =
  | { is: 'edited'; id: number; from: Values; to: Values }
  | { is: 'made'; id: number; state: ElementState; making?: Making }
  | { is: 'taken'; id: number; state: ElementState }

const COLUMNS = ['layer', 'kind', 'name', 'notes', 'status', 'variant_id'] as const
/** What the server merges into the properties it gives (MapFeature#as_geojson). */
const MERGED = new Set(['id', ...COLUMNS, 'source', 'rationale', 'style', 'tags', 'lockVersion', 'updatedAt'])

export function stateOf(feature: MapFeature): ElementState {
  const p = feature.properties
  return {
    geometry: feature.geometry, layer: p.layer, kind: p.kind, name: p.name ?? null, notes: p.notes ?? null, status: p.status,
    variant_id: p.variant_id ?? null, style: p.style ?? {}, tags: p.tags ?? [],
    properties: Object.fromEntries(Object.entries(p).filter(([key]) => !MERGED.has(key))),
  }
}

/** The element as the page shows it, `like` giving what only the server knows (its version, who made it). */
export function featureOf(state: ElementState, id: number, like?: MapFeature): MapFeature {
  const { geometry, properties, ...own } = state
  const { source = 'human', rationale = null, lockVersion = 0, updatedAt = '' } = like?.properties ?? {}
  return { type: 'Feature', id, geometry, properties: { ...properties, ...own, id, source, rationale, lockVersion, updatedAt } as MapFeature['properties'] }
}

/** The same value, whatever the order its keys were written in. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((value, i) => same(value, (b as unknown[])[i]))
  const [ka, kb] = [Object.keys(a), Object.keys(b)]
  return ka.length === kb.length && ka.every((key) => key in b && same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
}

function flat({ properties, ...own }: ElementState): Map<string, unknown> {
  return new Map([...Object.entries(own), ...Object.entries(properties).map(([key, value]): [string, unknown] => [`properties.${key}`, value])])
}

const valueOf = (all: Map<string, unknown>, key: string): [] | [unknown] => (all.has(key) ? [all.get(key)] : [])
const alike = (a: [] | [unknown], b: [] | [unknown]) => a.length === b.length && same(a[0], b[0])

/** What changed between two states of an element, both ways; null when nothing did. */
export function edited(id: number, before: ElementState, after: ElementState): Extract<Change, { is: 'edited' }> | null {
  const [was, is] = [flat(before), flat(after)]
  const from: Values = {}
  const to: Values = {}
  for (const key of new Set([...was.keys(), ...is.keys()])) {
    const [a, b] = [valueOf(was, key), valueOf(is, key)]
    if (alike(a, b)) continue
    from[key] = a
    to[key] = b
  }
  return Object.keys(to).length ? { is: 'edited', id, from, to } : null
}

/** The opposite of a change: what « Annuler » does. */
export function undone(change: Change): Change {
  if (change.is === 'edited') return { ...change, from: change.to, to: change.from }
  return { ...change, is: change.is === 'made' ? 'taken' : 'made' }
}

/**
 * An edit laid on the element as it is now: what else changed on it stays. A
 * value someone changed too is a clash; `mine` lays the edit over it all the same.
 */
export function laid(now: ElementState, change: { from: Values; to: Values }, mine = false): { state: ElementState; clashes: string[]; moved: boolean } {
  const all = flat(now)
  const clashes: string[] = []
  const state: ElementState = { ...now, properties: { ...now.properties } }
  let moved = false
  for (const [key, to] of Object.entries(change.to)) {
    const is = valueOf(all, key)
    if (alike(is, to)) continue
    if (!alike(is, change.from[key] ?? []) && !mine) { clashes.push(key); continue }
    moved = true
    if (key.startsWith('properties.')) {
      const own = key.slice('properties.'.length)
      if (to.length) state.properties[own] = to[0]
      else delete state.properties[own]
    } else if (to.length) {
      Object.assign(state, { [key]: to[0] })
    }
  }
  return { state, clashes, moved }
}

/** What to send for an element to become `after`: only the columns that differ, its properties whole (the server replaces them). */
export function patchOf(before: ElementState, after: ElementState): Partial<ElementState> {
  return Object.fromEntries(Object.entries(after).filter(([key, value]) => !same(value, before[key as keyof ElementState])))
}

/** One change per element: a group that touched one twice says where it started and where it ended. */
export function folded(changes: readonly Change[]): Change[] {
  const byId = new Map<number, Change>()
  const out: Change[] = []
  for (const change of changes) {
    const before = byId.get(change.id)
    if (before?.is === 'edited' && change.is === 'edited') {
      for (const [key, to] of Object.entries(change.to)) {
        before.from[key] ??= change.from[key]
        before.to[key] = to
      }
      continue
    }
    if (before?.is === 'made' && change.is === 'edited') {
      before.state = laid(before.state, change, true).state
      continue
    }
    const own = change.is === 'edited' ? { ...change, from: { ...change.from }, to: { ...change.to } } : { ...change }
    byId.set(change.id, own)
    out.push(own)
  }
  return out
}

/** An element that had a number of its own until the server gave it one: the steps kept follow. */
export function renamed(change: Change, ids: ReadonlyMap<number, number>): Change {
  const id = ids.get(change.id) ?? change.id
  if (change.is === 'edited') return { ...change, id, from: renamedValues(change.from, ids), to: renamedValues(change.to, ids) }
  const state = { ...change.state, properties: Object.fromEntries(Object.entries(change.state.properties).map(([key, value]) => [key, renamedValue(key, value, ids)])) }
  if (change.is === 'made' && change.making?.copyOf != null) return { ...change, id, state, making: { ...change.making, copyOf: ids.get(change.making.copyOf) ?? change.making.copyOf } }
  return { ...change, id, state }
}

/** The properties by which an element names another: a pipe's two ends, where a pond's soil goes, what a climber climbs on. */
export const NAMING = ['from_id', 'to_id', 'topsoil_to', 'subsoil_to', 'climbs_on'] as const

function renamedValue(key: string, value: unknown, ids: ReadonlyMap<number, number>): unknown {
  if (!(NAMING as readonly string[]).includes(key) || value == null) return value
  // A pond's soil shared between several places: [{ to: 12 }, { to: 14, m3: 5 }].
  if (Array.isArray(value)) return value.map((one) => (one && typeof one === 'object' && 'to' in one ? { ...one, to: renamedValue(key, one.to, ids) } : one))
  const id = ids.get(Number(value))
  return id == null ? value : typeof value === 'string' ? String(id) : id
}
const renamedValues = (values: Values, ids: ReadonlyMap<number, number>): Values => Object.fromEntries(
  Object.entries(values).map(([key, value]) => [key, value.length && key.startsWith('properties.') ? [renamedValue(key.slice('properties.'.length), value[0], ids)] : value]),
) as Values
