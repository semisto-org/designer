/**
 * Two people editing the same document (an offer, a sheet) at once: when a
 * save meets a teammate's newer copy, keep both people's work instead of
 * throwing one away. A three-way merge of plain JSON: `base` is the copy
 * both started from, `mine` this tab's, `theirs` the server's.
 *
 * - What only one side changed is kept from that side.
 * - Objects merge key by key.
 * - Lists of items that carry an `id` or a `key` merge item by item: a line
 *   added on either side stays, a line removed on one side and untouched on
 *   the other goes, a line changed by both merges field by field.
 * - A text both changed merges word by word (mergeText): one person's
 *   sentence and the other's paragraph both stay.
 * - When both changed the same value differently, this tab's value wins
 *   (the person is typing it) and its path is reported in `clashes`.
 */
import { mergeText } from './mergeText.ts'

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

export interface MergeResult<T> {
  value: T
  /** Paths both sides changed differently, e.g. « notes », « scope.a.measure ». */
  clashes: string[]
}

export function merge3<T>(base: T, mine: T, theirs: T): MergeResult<T> {
  const clashes: string[] = []
  const value = mergeValue(base as Json, mine as Json, theirs as Json, '', clashes) as T
  return { value, clashes }
}

/** Deep equality of two JSON values. */
export function same(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const other = b as Json[]
    return a.length === other.length && a.every((item, i) => same(item, other[i]))
  }
  const x = a as Record<string, Json>
  const y = b as Record<string, Json>
  const keys = new Set([...Object.keys(x), ...Object.keys(y)])
  for (const key of keys) if (!same(x[key], y[key])) return false
  return true
}

const isObject = (v: Json | undefined): v is Record<string, Json> => v != null && typeof v === 'object' && !Array.isArray(v)

function identity(item: Json): string | null {
  if (!isObject(item)) return null
  const id = item.id ?? item.key
  return typeof id === 'string' || typeof id === 'number' ? String(id) : null
}

const keyed = (list: Json[]) => list.length > 0 && list.every((item) => identity(item) != null)

function mergeValue(base: Json | undefined, mine: Json | undefined, theirs: Json | undefined, path: string, clashes: string[]): Json | undefined {
  if (same(mine, theirs)) return mine
  if (same(base, mine)) return theirs
  if (same(base, theirs)) return mine
  // Removed on one side, changed on the other: keep the change.
  if (mine === undefined || theirs === undefined) {
    clashes.push(path)
    return mine ?? theirs
  }
  if (isObject(mine) && isObject(theirs)) {
    const from = isObject(base) ? base : {}
    const out: Record<string, Json> = {}
    for (const key of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const merged = mergeValue(from[key], mine[key], theirs[key], path ? `${path}.${key}` : key, clashes)
      if (merged !== undefined) out[key] = merged
    }
    return out
  }
  if (Array.isArray(mine) && Array.isArray(theirs) && (keyed(mine) || keyed(theirs))) {
    const before = Array.isArray(base) ? base : []
    if ([...mine, ...theirs, ...before].every((item) => identity(item) != null)) return mergeList(before, mine, theirs, path, clashes)
  }
  if (typeof mine === 'string' && typeof theirs === 'string' && typeof base === 'string') {
    const text = mergeText(base, mine, theirs)
    if (text !== null) return text
  }
  clashes.push(path)
  return mine
}

function mergeList(base: Json[], mine: Json[], theirs: Json[], path: string, clashes: string[]): Json[] {
  const byId = (list: Json[]) => new Map(list.map((item) => [identity(item)!, item]))
  const was = byId(base)
  const mineById = byId(mine)
  const theirsById = byId(theirs)
  // Their order first (what the server has), then the lines only this tab added, in its order.
  const order = [...theirsById.keys(), ...[...mineById.keys()].filter((id) => !theirsById.has(id))]
  const out: Json[] = []
  for (const id of order) {
    const merged = mergeValue(was.get(id), mineById.get(id), theirsById.get(id), `${path}.${id}`, clashes)
    if (merged !== undefined) out.push(merged)
  }
  return out
}
