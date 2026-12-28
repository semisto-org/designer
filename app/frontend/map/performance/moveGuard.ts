// Pure helper (no MapLibre, no aliases): tested with node:test in
// test/frontend/performance/.

/** So many moves of one layer… */
export const MOVES = 60
/** …within this time is no one's gesture: it is a loop. */
export const WITHIN_MS = 20_000
/** How long the layer then stays put; twice as long each time it starts again. */
export const REST_MS = 10_000
const LONGEST_REST_MS = 10 * 60_000

type Layer = { moves: number[]; restUntil: number; restMs: number }

/**
 * Notices the layers that never settle. Moving a layer changes the style,
 * which wakes every overlay listening to `styledata`: when two of them want
 * opposite orders, each move brings the next and the map redraws for ever, on
 * a page nobody touches. The machine heats, a modest one stops answering.
 * Past a number of moves no real use reaches, the layer is left where it is
 * for a while: a wrong order, at worst, instead of a loop.
 */
export class MoveGuard {
  private layers = new Map<string, Layer>()
  private readonly onLoop: (id: string) => void

  constructor(onLoop: (id: string) => void) {
    this.onLoop = onLoop
  }

  /** Whether the layer may move now; counts the move when it may. */
  allows(id: string, now: number): boolean {
    let layer = this.layers.get(id)
    if (!layer) this.layers.set(id, layer = { moves: [], restUntil: 0, restMs: REST_MS })
    if (now < layer.restUntil) return false
    layer.moves.push(now)
    if (layer.moves.length <= MOVES) return true
    if (now - layer.moves.shift()! > WITHIN_MS) return true
    layer.moves = []
    layer.restUntil = now + layer.restMs
    layer.restMs = Math.min(layer.restMs * 2, LONGEST_REST_MS)
    this.onLoop(id)
    return false
  }
}
