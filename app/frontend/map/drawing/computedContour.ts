import type { Geometry, LineString, Position } from 'geojson'

/** Beyond this from its computed contour, an element was moved elsewhere: the line says nothing of it any more. */
const NEAR_M = 15

/**
 * The contour as computed on the relief under an element traced with
 * « Suivre la courbe » (`properties.contour_line`), or null when there is none
 * or when the element has since been moved away from it (a copy, a drag).
 */
export function computedContour(geometry: Geometry, properties: Record<string, unknown>): LineString | null {
  if (geometry.type !== 'LineString') return null
  const stored = properties.contour_line as { coordinates?: unknown } | null | undefined
  const line = stored && typeof stored === 'object' ? stored.coordinates : null
  if (!Array.isArray(line) || line.length < 2) return null
  if (!line.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return null
  const near = geometry.coordinates.filter((p) => distanceM(p, line as Position[]) <= NEAR_M).length
  return near * 2 >= geometry.coordinates.length ? { type: 'LineString', coordinates: line as Position[] } : null
}

/** Metres from a point to a line, on a plane tangent at the point. */
function distanceM([lng, lat]: Position, line: Position[]): number {
  const ky = 111_320
  const kx = ky * Math.cos((lat * Math.PI) / 180)
  let best = Infinity
  for (let i = 0; i + 1 < line.length; i++) {
    const ax = (line[i][0] - lng) * kx
    const ay = (line[i][1] - lat) * ky
    const dx = (line[i + 1][0] - lng) * kx - ax
    const dy = (line[i + 1][1] - lat) * ky - ay
    const length2 = dx * dx + dy * dy
    const t = length2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length2)) : 0
    best = Math.min(best, Math.hypot(ax + dx * t, ay + dy * t))
  }
  return best
}
