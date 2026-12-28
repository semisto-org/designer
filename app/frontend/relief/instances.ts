// Pure helper (no three.js): tested in test/frontend/relief/.

/**
 * Copies to the GPU's arrays, side by side, the instances of one shape that
 * are drawn: `matrices` (16 numbers each) and `paints` (3) in, `matrixOut`
 * and `paintOut` out. Left out: those of a hidden plant (`owners` gives the
 * plant of each instance) and those absent now, whose matrix is all zeros.
 * Returns how many are drawn.
 */
export function gatherInstances(
  matrices: Float32Array, paints: Float32Array, owners: ArrayLike<number>, hidden: ArrayLike<number>,
  matrixOut: Float32Array, paintOut: Float32Array,
): number {
  let count = 0
  for (let slot = 0; slot < owners.length; slot++) {
    const at = slot * 16
    // The first column holds the instance's width, turned around the vertical.
    if (hidden[owners[slot]] || !(matrices[at] || matrices[at + 2])) continue
    for (let k = 0; k < 16; k++) matrixOut[count * 16 + k] = matrices[at + k]
    for (let k = 0; k < 3; k++) paintOut[count * 3 + k] = paints[slot * 3 + k]
    count++
  }
  return count
}
