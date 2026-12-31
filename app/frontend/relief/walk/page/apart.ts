// The numbers of the stops on the land: two places close to one another keep
// two numbers a finger can tell apart. Pure, tested in test/frontend/relief.

export type Spot = { x: number; y: number }

/** From one number's middle to the next, for a finger (px): 44 and a hair. */
export const FINGER_PX = 46
const ROUNDS = 24

/**
 * Where each number stands: on its place, or just aside when another is there.
 * Inside `width` × `height` for those whose place is. The same places give the same answer.
 */
export function apart(places: readonly Spot[], { width, height }: { width: number; height: number }, gap = FINGER_PX): Spot[] {
  const at = places.map(({ x, y }) => ({ x, y }))
  const half = gap / 2
  const inside = places.map(({ x, y }) => x >= 0 && y >= 0 && x <= width && y <= height)
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false
    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) {
        let [dx, dy] = [at[j].x - at[i].x, at[j].y - at[i].y]
        const far = Math.hypot(dx, dy)
        if (far >= gap - 0.5) continue
        // One on the other: side by side, in the order of the walk.
        if (far < 0.5) [dx, dy] = [1, 0]
        const push = (gap - far) / 2 / (far < 0.5 ? 1 : far)
        at[i].x -= dx * push
        at[i].y -= dy * push
        at[j].x += dx * push
        at[j].y += dy * push
        moved = true
      }
    }
    at.forEach((spot, i) => {
      if (!inside[i]) return
      spot.x = Math.max(half, Math.min(Math.max(half, width - half), spot.x))
      spot.y = Math.max(half, Math.min(Math.max(half, height - half), spot.y))
    })
    if (!moved) break
  }
  return at
}

export type Paper = { left: number; top: number; right: number; bottom: number }

/** The papers that lie over a number or over one another: folded, each takes a finger's room instead. */
export function folded(papers: readonly Paper[], stones: readonly Spot[], radius = FINGER_PX / 2): boolean[] {
  return papers.map((paper, i) =>
    stones.some(({ x, y }) => x + radius > paper.left && x - radius < paper.right && y + radius > paper.top && y - radius < paper.bottom)
    || papers.some((other, j) => j !== i && other.left < paper.right && other.right > paper.left && other.top < paper.bottom && other.bottom > paper.top))
}
