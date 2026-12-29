// Marks too close together on the screen for a finger. Pure, tested in
// test/frontend/relief.

import type { Px } from '../stroke/recognise.ts'

/** Pushes spots that stand closer than `least` away from each other, each as little as can be. */
export function spread(spots: Px[], least: number) {
  for (let round = 0; round < 24; round++) {
    let still = true
    for (let i = 0; i < spots.length; i++) {
      for (let k = i + 1; k < spots.length; k++) {
        const [p, q] = [spots[i], spots[k]]
        const [dx, dy] = [q.x - p.x, q.y - p.y]
        const gap = Math.hypot(dx, dy)
        if (gap >= least - 0.5) continue
        still = false
        const by = (least - gap) / 2
        // One on the other: each its own way out.
        const [ux, uy] = gap > 0.01 ? [dx / gap, dy / gap] : [Math.cos(k * 2.4), Math.sin(k * 2.4)]
        p.x -= ux * by; p.y -= uy * by
        q.x += ux * by; q.y += uy * by
      }
    }
    if (still) return
  }
}
