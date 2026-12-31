// What differs between two ideas, drawn on the land itself (relief/ideas): a
// thin dotted ring at first; on demand, what is only here in orange, what is
// only in the other as a white ghost, what moved with the way it went. Pure,
// tested in test/frontend/relief.

import type { MapFeature } from '@/types'
import type { Differences } from './pair.ts'
import type { Half } from './types.ts'

type XY = { x: number; y: number }
/** Things that went together: where they stand here, and in the other idea. */
export type Gone = { here: MapFeature[]; there: MapFeature[]; metres: number }
/** The differences seen from one of the two ideas. */
export type Side = { own: MapFeature[]; missing: MapFeature[]; moves: Gone[]; changed: MapFeature[] }

export function sideOf({ first, second, moves, changed }: Differences, half: Half): Side {
  const [here, there] = half === 'first' ? (['first', 'second'] as const) : (['second', 'first'] as const)
  return {
    own: half === 'first' ? first : second,
    missing: half === 'first' ? second : first,
    moves: moves.map(({ pairs, metres }) => ({ here: pairs.map((pair) => pair[here]), there: pairs.map((pair) => pair[there]), metres })),
    changed: changed.map((pair) => pair[here]),
  }
}

/** How many things are not the same in both. */
export const howMany = ({ first, second, moves, changed }: Differences) => first.length + second.length + changed.length + moves.reduce((sum, { pairs }) => sum + pairs.length, 0)

const isPlant = ({ properties: { layer, kind } }: MapFeature) => layer === 'plants' && kind === 'plant'
/** Plants are counted; a pond, a hedge, a path is called by its name. */
export const plantsAnd = (features: readonly MapFeature[]) => ({ plants: features.filter(isPlant).length, things: features.filter((feature) => !isPlant(feature)) })

/** An arrow lying on the ground, from where a thing stands in the other idea to where it stands here. */
export function arrow(from: XY, to: XY): XY[][] {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const length = Math.hypot(dx, dy)
  // Closer than that, the two rings say it.
  if (length < 2) return []
  const barb = Math.min(4, Math.max(1.2, length * 0.18))
  const angle = Math.atan2(dy, dx)
  const back = (turn: number) => ({ x: to.x - barb * Math.cos(angle + turn), y: to.y - barb * Math.sin(angle + turn) })
  return [[from, to], [back(0.5), to, back(-0.5)]]
}

export const middle = (points: readonly XY[]): XY | null => (points.length ? { x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length } : null)
