import type { Map as MapLibreMap } from 'maplibre-gl'
import { whenStyleReady } from './styleReady.ts'

/**
 * Sets a MapLibre global state property read by the paint, once the style
 * is there. The style is missing for a moment when Safari takes the WebGL
 * context back: `getGlobalState()` then throws, so the change waits for the
 * restored style (whenStyleReady). Returns a cancel, for an effect's cleanup.
 */
export function syncGlobalState(map: MapLibreMap, key: string, value: unknown): () => void {
  return whenStyleReady(map, () => {
    if (map.getGlobalState?.()[key] !== value) map.setGlobalStateProperty(key, value)
  })
}
