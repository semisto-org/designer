// A view of the 3D told in the map's own terms (centre, zoom, bearing,
// pitch), so that two people looking at the same relief can share it:
// « Suivre sa vue » sends one, whatever the size of each one's window.
// Pure functions, no three.js.

/** Where the eye looks: a point of the grid (m), how far from it, and from which side. Angles in degrees. */
export type SharedPose = { x: number; y: number; distance: number; bearing: number; pitch: number }

/** The same view as the map says it, and as it travels. */
export type SharedView = { center: [number, number]; zoom: number; bearing: number; pitch: number }

/** Metres per pixel at zoom 0 on the equator (512 px tiles, as MapLibre counts). */
const METRES_PER_PIXEL = 78_271.517
/** The camera's opening (scene.ts) and the height of an ordinary window. */
const OPENING = (40 * Math.PI) / 180
const WINDOW_PX = 800

const scale = (lat: number) => (METRES_PER_PIXEL * Math.cos((lat * Math.PI) / 180) * WINDOW_PX) / (2 * Math.tan(OPENING / 2))

export const zoomAt = (distance: number, lat: number) => Math.log2(scale(lat) / Math.max(1, distance))
export const distanceAt = (zoom: number, lat: number) => scale(lat) / 2 ** zoom

/** The camera's place around what it looks at (x east, y up, z south). */
export function eyeOffset({ distance, bearing, pitch }: Pick<SharedPose, 'distance' | 'bearing' | 'pitch'>): { x: number; y: number; z: number } {
  const b = (bearing * Math.PI) / 180
  const p = (Math.min(84, Math.max(0.05, pitch)) * Math.PI) / 180
  const flat = Math.sin(p) * distance
  return { x: -Math.sin(b) * flat, y: Math.cos(p) * distance, z: Math.cos(b) * flat }
}

/** The bearing, pitch and distance of a camera placed there. */
export function poseOf(offset: { x: number; y: number; z: number }): { distance: number; bearing: number; pitch: number } {
  const distance = Math.hypot(offset.x, offset.y, offset.z)
  const flat = Math.hypot(offset.x, offset.z)
  return {
    distance,
    bearing: flat < 1e-6 ? 0 : (Math.atan2(-offset.x, offset.z) * 180) / Math.PI,
    pitch: (Math.atan2(flat, offset.y) * 180) / Math.PI,
  }
}

/** A step of the way from one pose to another, turning by the shorter side. */
export function towards(from: SharedPose, to: SharedPose, share: number): SharedPose {
  const mix = (a: number, b: number) => a + (b - a) * share
  const turn = ((((to.bearing - from.bearing) % 360) + 540) % 360) - 180
  return {
    x: mix(from.x, to.x), y: mix(from.y, to.y), distance: mix(from.distance, to.distance),
    bearing: from.bearing + turn * share, pitch: mix(from.pitch, to.pitch),
  }
}

/** `share` of the way per frame at 60 frames a second, for a frame that took this long: a slow computer arrives as soon as a fast one. */
export const shareFor = (elapsedMs: number, share: number) => 1 - (1 - share) ** (Math.max(1, elapsedMs) / (1000 / 60))

/** Close enough that going on would not show. */
export function arrived(from: SharedPose, to: SharedPose): boolean {
  const near = to.distance * 0.002
  const turn = Math.abs(((((to.bearing - from.bearing) % 360) + 540) % 360) - 180)
  return Math.hypot(to.x - from.x, to.y - from.y) < near && Math.abs(to.distance - from.distance) < near && turn < 0.1 && Math.abs(to.pitch - from.pitch) < 0.1
}
