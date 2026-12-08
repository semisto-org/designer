import type { Polygon, Position } from 'geojson'

export type Pixel = { x: number; y: number }

/** Pixels the pointer must travel before a new point joins the lasso. */
export const LASSO_STEP_PX = 4

/** Whether `next` is far enough from the last point kept to join the lasso. */
export function farEnough(points: Pixel[], next: Pixel, step = LASSO_STEP_PX): boolean {
  const last = points[points.length - 1]
  return !last || Math.hypot(next.x - last.x, next.y - last.y) >= step
}

/**
 * The lasso drawn on screen as a closed polygon on the ground, or null when
 * it encloses nothing (fewer than three points, or a line that only went
 * back and forth).
 */
export function lassoPolygon(points: Pixel[], unproject: (p: Pixel) => Position): Polygon | null {
  if (points.length < 3) return null
  let doubled = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length]
    doubled += a.x * b.y - b.x * a.y
  }
  if (Math.abs(doubled) / 2 < 16) return null
  const ring = points.map(unproject)
  ring.push(ring[0])
  return { type: 'Polygon', coordinates: [ring] }
}

/** The screen box around the lasso, to ask the map what is drawn under it. */
export function lassoBox(points: Pixel[]): [Pixel, Pixel] {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y)
  return [{ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) }]
}
