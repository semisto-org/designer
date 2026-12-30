// Where in the image a car passes: the few pixels to draw again while the rest
// of the picture stays as it is (stillImage.ts).

import * as THREE from 'three'

/** A part of the image, in pixels of the canvas, from its bottom left corner. */
export type Patch = { x: number; y: number; width: number; height: number }

/** The contact shade's noise repeats every five pixels at half the resolution: a patch starts on its beat, and its shade is that of the whole image. */
const BEAT = 10
/** Patches grow by steps, so that a car coming closer does not have its image made anew each time. */
const STEP = 160
/** Pixels left out all around once drawn: the smoothing lacks its neighbours there. */
export const RIM = 10
/** Over this share of the picture, the patches save nothing. */
const MOST = 0.5

/** The rectangle of the image that holds a sphere, or null when it comes up to the eye. */
export function patchOf(sphere: THREE.Sphere, camera: THREE.PerspectiveCamera, width: number, height: number): { left: number; right: number; bottom: number; top: number } | null {
  const { center, radius } = sphere
  const middle = center.clone().applyMatrix4(camera.matrixWorldInverse)
  if (-middle.z - radius <= camera.near) return null
  const out = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity }
  const corner = new THREE.Vector3()
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    corner.set(middle.x + x * radius, middle.y + y * radius, middle.z + z * radius).applyMatrix4(camera.projectionMatrix)
    const px = ((corner.x + 1) / 2) * width
    const py = ((corner.y + 1) / 2) * height
    out.left = Math.min(out.left, px)
    out.right = Math.max(out.right, px)
    out.bottom = Math.min(out.bottom, py)
    out.top = Math.max(out.top, py)
  }
  return out
}

/**
 * One patch per sphere in the image, all of one size, `least` at the smallest
 * (that of the image before). Null when drawing the whole picture costs no more.
 */
export function patchesFor(spheres: THREE.Sphere[], camera: THREE.PerspectiveCamera, width: number, height: number, least = { width: 0, height: 0 }): Patch[] | null {
  const places: Array<{ x: number; y: number }> = []
  let wide = least.width
  let high = least.height
  for (const sphere of spheres) {
    const found = patchOf(sphere, camera, width, height)
    if (!found) return null
    const left = Math.max(0, found.left)
    const right = Math.min(width, found.right)
    const bottom = Math.max(0, found.bottom)
    const top = Math.min(height, found.top)
    if (left >= right || bottom >= top) continue
    const x = Math.floor((left - RIM) / BEAT) * BEAT
    const y = Math.floor((bottom - RIM) / BEAT) * BEAT
    wide = Math.max(wide, Math.ceil((right + RIM - x) / STEP) * STEP)
    high = Math.max(high, Math.ceil((top + RIM - y) / STEP) * STEP)
    places.push({ x, y })
  }
  if (places.length * wide * high > width * height * MOST) return null
  return places.map((place) => ({ ...place, width: wide, height: high }))
}
