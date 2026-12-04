import * as maplibregl from 'maplibre-gl'
import type { Map as MapLibreMap } from 'maplibre-gl'

const REGION = 'locator-region'
const PLACE = 'locator-place'
const PRUNE = '#5b5781' // prune-600

/**
 * Where a place lies in its region (« Informations »): the region washed in
 * with its edge in pencil, the place as a plum dot, and its outline once
 * zoomed in. Idempotent; frames the whole region when it has an outline.
 */
export function installLocator(map: MapLibreMap, { point, boundary, region }: {
  point: [number, number]
  boundary: GeoJSON.Geometry | null
  region: GeoJSON.Geometry | null
}) {
  if (region && !map.getSource(REGION)) {
    map.addSource(REGION, { type: 'geojson', data: { type: 'Feature', geometry: region, properties: {} } })
    map.addLayer({ id: `${REGION}-fill`, type: 'fill', source: REGION, paint: { 'fill-color': PRUNE, 'fill-opacity': 0.08 } })
    map.addLayer({ id: `${REGION}-line`, type: 'line', source: REGION, paint: { 'line-color': PRUNE, 'line-width': 1.5, 'line-opacity': 0.7 } })
  }
  if (!map.getSource(PLACE)) {
    const features: GeoJSON.Feature[] = [{ type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties: {} }]
    if (boundary) features.push({ type: 'Feature', geometry: boundary, properties: {} })
    map.addSource(PLACE, { type: 'geojson', data: { type: 'FeatureCollection', features } })
    map.addLayer({ id: `${PLACE}-area`, type: 'line', source: PLACE, filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': PRUNE, 'line-width': 2 } })
    map.addLayer({
      id: `${PLACE}-dot`, type: 'circle', source: PLACE, filter: ['==', ['geometry-type'], 'Point'], maxzoom: 15,
      paint: { 'circle-radius': 7, 'circle-color': PRUNE, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 },
    })
  }
  if (region) {
    const bounds = new maplibregl.LngLatBounds(point, point)
    const walk = (c: unknown): void => {
      if (Array.isArray(c) && typeof c[0] === 'number') bounds.extend(c as [number, number])
      else if (Array.isArray(c)) c.forEach(walk)
    }
    if ('coordinates' in region) walk(region.coordinates)
    map.fitBounds(bounds, { padding: 16, duration: 0 })
  }
}
