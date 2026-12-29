// What the stroke says of itself while it is drawn: the very figures its
// sheet will give afterwards. Measured on the geometry about to be saved
// (map/editor/measure.ts), with the formulas of map/drawing/computed.ts and
// MapFeature::WaterCapacity. Lengths are the server's, on the ellipsoid;
// surfaces are turf's, on its sphere, a fifth of a percent apart.
// Tested in test/frontend/relief.

import type { Geometry } from 'geojson'
import { measure } from '../../map/editor/measure.ts'

export type WaterFigures = { lengthM: number | null; areaM2: number | null; holdsM3: number | null }

/** A swale's trench holds half its section × length, a pond's bowl half its area × depth. */
export function waterFigures(geometry: Geometry, properties: Record<string, unknown>): WaterFigures {
  const { length, area } = measure(geometry)
  const depth = Number(properties.depth_m) || 0
  const width = Number(properties.width_m) || 0
  const line = geometry.type === 'LineString'
  const holds = line ? (length ?? 0) * width * depth * 0.5 : (area ?? 0) * depth * 0.5
  return { lengthM: line ? length : null, areaM2: line ? null : area, holdsM3: holds > 0 ? holds : null }
}

const powers = [1, 10, 100, 1000, 10_000, 100_000, 1_000_000]

/** Two figures that count: 1 234 m² reads « 1 200 ». A model has no more to say while the hand moves. */
export function roundly(value: number): number {
  if (value < 10) return Math.round(value * 10) / 10
  const step = (powers.find((p) => value < p * 100) ?? 1_000_000)
  return Math.round(value / step) * step
}
