// The map is given to the 3D view again whenever something of it may have
// changed: the gesture shown at once, the server's answer, then its echo. The
// last two mostly say what is already there: nothing is laid again for them.
// Pure, tested in test/frontend/relief.

import { same } from '../map/editor/steps.ts'
import type { GrowingPlantsData } from './growth.ts'

type Feature = { geometry?: unknown; properties?: Record<string, unknown> | null }

/** What changes at each save without changing what one sees. */
const SAVED = { lockVersion: 0, updatedAt: 0 }
const seen = (one: Feature): Feature => ({ ...one, properties: { ...one.properties, ...SAVED } })
const alike = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((one, i) => same(one, b[i]))

/** What came, went or changed between two states of the map: each such feature as it was and as it is. */
export function changedFeatures<F extends Feature>(before: readonly F[], after: readonly F[]): F[] {
  const was = new Map(before.map((one) => [one.properties?.id, one]))
  const changed: F[] = []
  for (const one of after) {
    const old = was.get(one.properties?.id)
    was.delete(one.properties?.id)
    if (old === one || (old && same(seen(old), seen(one)))) continue
    changed.push(...(old ? [old, one] : [one]))
  }
  return [...changed, ...was.values()]
}

export function sameGrowing(a: GrowingPlantsData | null | undefined, b: GrowingPlantsData): boolean {
  if (!a) return false
  return a === b || (a.today === b.today && a.origin === b.origin && alike(a.plants, b.plants) && alike(a.patches, b.patches) && alike(a.hedges ?? [], b.hedges ?? []))
}
