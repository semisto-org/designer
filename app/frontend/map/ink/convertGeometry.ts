import type { Geometry, Position } from 'geojson'
import { localFrame, simplify } from './stroke.ts'

/** How far (in meters) the simplified line may stray from the stroke. */
export const TOLERANCE_M = { line: 0.15, surface: 0.25 }

/** The geometry an element takes from a stroke's centre line. */
export function strokeGeometry(line: Position[], surface: boolean): Geometry | null {
  if (line.length < 2) return null
  const frame = localFrame(line[0])
  const metres = line.map((p) => frame.toM(p))
  let kept = simplify(metres, surface ? TOLERANCE_M.surface : TOLERANCE_M.line)
  if (!surface) return kept.length >= 2 ? { type: 'LineString', coordinates: kept.map((p) => frame.toLngLat(p)) } : null
  // A surface closes on itself, whether or not the hand came all the way back.
  const first = kept[0]
  const last = kept[kept.length - 1]
  if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.01) kept = kept.slice(0, -1)
  if (kept.length < 3) return null
  const ring = [...kept, kept[0]].map((p) => frame.toLngLat(p))
  return { type: 'Polygon', coordinates: [ring] }
}
