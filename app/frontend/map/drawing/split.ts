// « Couper ici »: a line (a swale the AI drew across the car park, a hedge
// with a gap for a gate) cut in two at the point nearest to a click. Each
// part keeps the line's points on its side; the cut point ends the first and
// starts the second. Pure, so the tests can run it.
import { length as turfLength, lineString, nearestPointOnLine, point } from '@turf/turf'
import type { LineString, Position } from 'geojson'

/** Under this length (m), a part is a slip of the hand, not a line. */
export const MIN_PART_M = 0.5

/** The two parts of `line` cut at the point of it nearest to `at`; null when a part would be too short. */
export function splitLine(line: LineString, at: Position): [LineString, LineString] | null {
  const coords = line.coordinates
  if (coords.length < 2) return null
  const near = nearestPointOnLine(lineString(coords), point(at), { units: 'meters' })
  const cut = near.geometry.coordinates
  const index = near.properties.index ?? 0
  const first: Position[] = [...coords.slice(0, index + 1), cut]
  const second: Position[] = [cut, ...coords.slice(index + 1)]
  const clean = (list: Position[]) => list.filter((p, k) => k === 0 || p[0] !== list[k - 1][0] || p[1] !== list[k - 1][1])
  const a = clean(first)
  const b = clean(second)
  if (a.length < 2 || b.length < 2) return null
  const tooShort = (list: Position[]) => turfLength(lineString(list), { units: 'meters' }) < MIN_PART_M
  if (tooShort(a) || tooShort(b)) return null
  return [{ type: 'LineString', coordinates: a }, { type: 'LineString', coordinates: b }]
}
