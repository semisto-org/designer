// What a reload finds again of two ideas seen side by side (relief/ideas):
// which one lay beside, in which half, at what age and under what light. For
// this window only, and forgotten as soon as one closes them.

import type { Day, Year } from './figures.ts'
import type { Half } from './types.ts'

export type Opened = { half: Half; other: number; year: Year | null; day: Day | null }

const keyOf = (mapId: number) => `terranova.3d.ideas.${mapId}`

export function openedOn(mapId: number): Opened | null {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(keyOf(mapId)) ?? 'null') as Opened | null
    return kept && (kept.half === 'first' || kept.half === 'second') && Number.isFinite(kept.other) ? kept : null
  } catch { return null }
}

export function keepOpened(mapId: number, opened: Opened | null) {
  try {
    if (opened) window.sessionStorage.setItem(keyOf(mapId), JSON.stringify(opened))
    else window.sessionStorage.removeItem(keyOf(mapId))
  } catch { /* no storage: a reload shows the plan alone */ }
}
