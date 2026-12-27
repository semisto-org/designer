// Coming close to the ground in the overview (pure geometry, no three.js).
//
// OrbitControls comes closer to the point it turns around by a share of the
// distance left, and stops at a minimum distance from it. That point used to
// hang where the starting view had put it, above or under the relief: zooming
// stopped in mid-air. `ReliefScene` now brings it back to the ground looked
// at, along the line of sight, at the start of every gesture.

/** How close (m) the camera comes to the ground looked at: a planting bed fills the screen. */
export const CLOSEST = 2
/** The camera never goes lower than this above the ground (m). */
export const CLEARANCE = 0.6
/** Nearest distance ever drawn (m), as on foot. */
const NEAREST = 0.1

type Vec3 = { x: number; y: number; z: number }

/** Distance between the camera and the point it turns around, for ground `ground` metres away. */
export function orbitDistance(ground: number, max: number): number {
  return Math.max(CLOSEST, Math.min(max, ground))
}

/** The point the camera turns around, `distance` ahead on its line of sight: what is on screen does not move. */
export function targetAhead(camera: Vec3, target: Vec3, distance: number): Vec3 {
  const dx = target.x - camera.x
  const dy = target.y - camera.y
  const dz = target.z - camera.z
  const length = Math.hypot(dx, dy, dz)
  if (!length) return { ...target }
  const k = distance / length
  return { x: camera.x + dx * k, y: camera.y + dy * k, z: camera.z + dz * k }
}

/**
 * The near plane: seen from far, the overview's own (`far`), which keeps
 * depths exact over the whole terrain; from close, near enough to cut
 * neither the grass nor a crown in front of the camera.
 */
export function nearPlane(distance: number, far: number): number {
  return Math.min(far, Math.max(NEAREST, distance / 100))
}

/** How much to raise a camera at height `y` over ground at `ground` (null off the terrain). */
export function liftAbove(y: number, ground: number | null): number {
  return ground == null ? 0 : Math.max(0, ground + CLEARANCE - y)
}
