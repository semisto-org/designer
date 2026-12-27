import type { Map as MapLibreMap } from 'maplibre-gl'

/**
 * Takes layers, sources and images off the map, for an effect's cleanup.
 * The style may already be gone (the map was removed first, or the browser
 * took the WebGL context back): then there is nothing left to take away.
 */
export function takeAway(map: MapLibreMap, { layers = [], sources = [], images = [] }: { layers?: string[]; sources?: string[]; images?: string[] }): void {
  if (!map.style) return
  for (const id of layers) if (map.getLayer(id)) map.removeLayer(id)
  for (const id of sources) if (map.getSource(id)) map.removeSource(id)
  for (const id of images) if (map.hasImage(id)) map.removeImage(id)
}
