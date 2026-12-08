import { booleanIntersects, booleanPointInPolygon, booleanWithin } from '@turf/turf'
import type { Feature, Geometry, MultiPolygon, Polygon } from 'geojson'

type Element = { geometry: Geometry | null; properties: { id: number; layer?: string; kind?: string | null } }

/** The elements one can isolate: a surface that holds others (a bed, a patch, a zone, a guild). */
export function canIsolate(feature: Element): boolean {
  const type = feature.geometry?.type
  return (type === 'Polygon' || type === 'MultiPolygon') && feature.properties.layer !== 'existing'
}

/**
 * The surface and what stands in it: plants and points inside, lines and
 * surfaces drawn entirely within, and a line that crosses it (the drip line
 * of a bed, a path through it). The rest of the map fades around.
 */
export function idsInside(features: Element[], surface: Element): number[] {
  const area = { type: 'Feature', geometry: surface.geometry, properties: {} } as Feature<Polygon | MultiPolygon>
  const ids = [surface.properties.id]
  for (const f of features) {
    const g = f.geometry
    if (!g || f.properties.id === surface.properties.id) continue
    try {
      const inside = g.type === 'Point'
        ? booleanPointInPolygon(g.coordinates, area)
        : g.type === 'LineString' || g.type === 'MultiLineString'
          ? booleanIntersects(g, area)
          : booleanWithin(g, area)
      if (inside) ids.push(f.properties.id)
    } catch {
      // A shape turf cannot read (a degenerate ring): left out, not fatal.
    }
  }
  return ids
}
