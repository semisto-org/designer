import { useSyncExternalStore } from 'react'

/**
 * What the map puts forward right now: the ids kept at full strength, why
 * (shown on the bar that lets it go) and how much the rest fades. One focus
 * at a time: a new one replaces the last. Set by « Les montrer sur la
 * carte » (what changed since a visit, an AI's proposal), « Isoler » on a
 * bed or a zone, and the quick switcher's « Sur cette carte ».
 */
export type Focus = {
  ids: number[]
  /** What the bar says: « 7 éléments modifiés », « Massif A »… */
  label: string
  /** dim: the rest at half strength; isolate: the rest a ghost. */
  strength: 'dim' | 'isolate'
  /** The element a person isolated (a bed, a zone), kept selected. */
  anchorId?: number | null
  /** false: the same focus, updated (an element added or gone): the map stays where it is. */
  reframe?: boolean
}

let focus: Focus | null = null
const listeners = new Set<() => void>()

export const focusStore = {
  get: () => focus,
  set(next: Focus | null) {
    focus = next && next.ids.length ? { ...next, ids: [...new Set(next.ids)] } : null
    listeners.forEach((listener) => listener())
  },
  clear() {
    if (focus) focusStore.set(null)
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
}

export function useFocus(): Focus | null {
  return useSyncExternalStore(focusStore.subscribe, () => focus)
}
