// A page that reloads (« Recharger » after a deploy, a stale chunk, F5, an
// iPad that dropped the tab) comes back to the view it had. What the person
// was looking at is written to this tab's storage as the page goes away, and
// forgotten when they leave the screen by themselves: opening a map from
// « Mes cartes » still shows the whole terrain.
const storageKey = (name: string) => `terranova:reload-view:${name}`

/** The view kept for this screen when the page went away under it, or null. */
export function readReloadView<T>(name: string, storage?: Pick<Storage, 'getItem'>): Partial<T> | null {
  try {
    const kept: unknown = JSON.parse((storage ?? window.sessionStorage).getItem(storageKey(name)) ?? 'null')
    return kept && typeof kept === 'object' && !Array.isArray(kept) ? (kept as Partial<T>) : null
  } catch {
    return null
  }
}

type Env = {
  page: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>
  document: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>
  storage: Pick<Storage, 'setItem' | 'removeItem'>
}

/**
 * Keeps `capture()` for the next load of this page, for as long as the screen
 * is mounted. Returns the cleanup, which forgets it.
 */
export function keepViewForReload<T extends object>(name: string, capture: () => T | null, env?: Env): () => void {
  let target: Env
  try {
    target = env ?? { page: window, document, storage: window.sessionStorage }
  } catch {
    // Storage refused (policy): a reload starts from the whole terrain.
    return () => {}
  }
  const save = () => {
    try {
      const view = capture()
      if (view) target.storage.setItem(storageKey(name), JSON.stringify(view))
    } catch {
      // Private mode or full storage: same.
    }
  }
  // A tablet may drop a hidden tab without any `pagehide`: save on hiding too.
  const onVisibility = () => { if (target.document.visibilityState === 'hidden') save() }
  target.page.addEventListener('pagehide', save)
  target.document.addEventListener('visibilitychange', onVisibility)
  return () => {
    target.page.removeEventListener('pagehide', save)
    target.document.removeEventListener('visibilitychange', onVisibility)
    try {
      target.storage.removeItem(storageKey(name))
    } catch {
      // ignore
    }
  }
}

export type MapCamera = { center: [number, number]; zoom: number; bearing: number; pitch: number }

/** A camera read back from storage, or null when it is not a usable one. */
export function parseCamera(value: unknown): MapCamera | null {
  const camera = value as Partial<MapCamera> | null | undefined
  if (!camera || !Array.isArray(camera.center) || camera.center.length !== 2) return null
  const numbers = [...camera.center, camera.zoom, camera.bearing, camera.pitch]
  if (!numbers.every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  if (Math.abs(camera.center[0]) > 180 || Math.abs(camera.center[1]) > 90) return null
  return camera as MapCamera
}
