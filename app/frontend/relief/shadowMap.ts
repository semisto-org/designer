// The sun's shadow map: how fine it must be, and what it is kept in. The most
// a machine can afford (atmosphere.ts) is worth its weight close to a tree;
// from afar several of its texels fall under one pixel, and a map half as wide
// (a quarter of the memory, of the filling too) draws the same shadows.

import * as THREE from 'three'

/** Texels a map never goes under, per side. */
const LEAST = 1024
/** Pixels a texel of the shadow map may cover before it is worth a finer map, and the margin to come back to a lighter one. */
const COARSEST = 1.25
const HOLD = 0.8

/**
 * Texels per side for a map covering `span` metres, `most` being the largest
 * this machine affords, where a pixel shows `pixel` metres of the nearest
 * thing in the shade. `before`: its size until now, kept in the margin so
 * that a zoom does not hesitate between two.
 */
export function shadowTexels(most: number, span: number, pixel: number, before = 0): number {
  let size = most
  while (size > LEAST && span / (size / 2) <= pixel * COARSEST * (before && before >= size ? HOLD : 1)) size /= 2
  return size
}

/**
 * How near something of `box` can come to an eye that turns around `about`,
 * `reach` metres from it: the same from every side, so that a shadow map
 * sized for it does not change while the view turns.
 */
export function nearestTurning(box: THREE.Box3, about: THREE.Vector3, reach: number): number {
  if (box.isEmpty()) return reach
  const nearest = box.distanceToPoint(about)
  const far = (axis: 'x' | 'y' | 'z') => Math.max(Math.abs(box.min[axis] - about[axis]), Math.abs(box.max[axis] - about[axis]))
  return Math.max(0, nearest - reach, reach - Math.hypot(far('x'), far('y'), far('z')))
}

/** Metres the light may look through before two bytes of depth count in steps the bias (10 cm) no longer hides. */
const TWO_BYTES_REACH = 1500

/** How the depth is counted for a light that looks through `range` metres. */
export function shadowDepth(range: number): THREE.TextureDataType {
  return range <= TWO_BYTES_REACH ? THREE.UnsignedShortType : THREE.UnsignedIntType
}

/**
 * Three.js keeps a colour beside the depth of a shadow map, four bytes per
 * texel that nothing reads: here one byte (a target needs a colour), and the
 * depth in two where the scene allows it (`shadowDepth`).
 */
export function shadowTarget(size: number, depth: THREE.TextureDataType): THREE.WebGLRenderTarget {
  const depthTexture = new THREE.DepthTexture(size, size, depth)
  depthTexture.compareFunction = THREE.LessEqualCompare
  depthTexture.minFilter = THREE.LinearFilter
  depthTexture.magFilter = THREE.LinearFilter
  return new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, depthTexture })
}
