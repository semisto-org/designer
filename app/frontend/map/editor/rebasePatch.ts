import { merge3, type Json } from '@/collab/merge'
import { storedProperties } from '@/map/drawing/catalog'
import type { MapFeature } from '@/types'
import type { FeaturePatch } from './EditorContext'

/**
 * Two people changed the same element at once: this tab's save met a newer
 * copy (409). Lay this tab's change on the newer copy instead of throwing
 * it away: what only the other changed stays, what only this tab changed
 * goes through, and where both changed the same value this tab's wins and
 * is reported in `clashes` (« notes », « properties.height_m »…).
 */
export function rebasePatch(current: MapFeature, patch: FeaturePatch, theirs: MapFeature): { patch: FeaturePatch; clashes: string[] } {
  const clashes: string[] = []
  const out: Record<string, unknown> = {}
  for (const [key, mine] of Object.entries(patch)) {
    if (key === 'swap_number') {
      out[key] = mine
      continue
    }
    const [base, other] = key === 'properties'
      ? [storedProperties(current), storedProperties(theirs)]
      : key === 'geometry'
        ? [current.geometry, theirs.geometry]
        : [current.properties[key], theirs.properties[key]]
    const merged = merge3((base ?? null) as Json, (mine ?? null) as Json, (other ?? null) as Json)
    clashes.push(...merged.clashes.map((path) => (path ? `${key}.${path}` : key)))
    out[key] = merged.value
  }
  return { patch: out as FeaturePatch, clashes }
}
