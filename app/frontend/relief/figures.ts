// Silhouettes set down for scale in the 3D view (the « Silhouette » element of
// the notes layer): an adult, a child, a class of twenty, a donkey, a horse,
// a sheep, a chicken, at their real size beside the trees. Pure functions, no
// three.js: figureModels.ts builds the sprites from them.

import type { Geometry } from 'geojson'
import { toGrid, type GridMeta } from './grid.ts'

export type FigureKind = 'adult' | 'child' | 'group' | 'donkey' | 'horse' | 'sheep' | 'chicken'
export const FIGURE_KINDS: readonly FigureKind[] = ['adult', 'child', 'group', 'donkey', 'horse', 'sheep', 'chicken']

/** One silhouette drawn: its shape, its size in metres. */
export type FigureShape = 'adult' | 'child' | 'donkey' | 'horse' | 'sheep' | 'chicken'
export const FIGURE_SIZES: Record<FigureShape, { width: number; height: number }> = {
  adult: { width: 0.6, height: 1.75 },
  child: { width: 0.45, height: 1.2 },
  donkey: { width: 1.7, height: 1.25 },
  horse: { width: 2.4, height: 1.7 },
  sheep: { width: 1.2, height: 0.85 },
  chicken: { width: 0.45, height: 0.45 },
}

/** One silhouette standing on the grid (metres). */
export type FigureSpot = { id: string; featureId: number | null; shape: FigureShape; x: number; y: number }

type Feature = { geometry?: Geometry | null; properties?: Record<string, unknown> | null }

/** The figure a card names, else an adult. */
export function figureKind(value: unknown): FigureKind {
  return FIGURE_KINDS.includes(value as FigureKind) ? (value as FigureKind) : 'adult'
}

/** The same small shuffle for the same spot: a group stands the same way each time. */
function scatter(seed: number, k: number): number {
  const s = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453
  return s - Math.floor(s)
}

/**
 * The silhouettes among the map's elements. A group is twenty people, three
 * children among them, standing loosely within a few metres of its point.
 * An element rejected, still an AI's draft or taken away stands none.
 */
export function figureSpots(meta: GridMeta, features: readonly Feature[]): FigureSpot[] {
  const spots: FigureSpot[] = []
  for (const feature of features) {
    const props = feature.properties ?? {}
    if (props.kind !== 'scale_figure') continue
    if ((props.status && props.status !== 'active') || typeof props.removed_on === 'string') continue
    const geometry = feature.geometry
    if (geometry?.type !== 'Point' || geometry.coordinates.length < 2) continue
    const { x, y } = toGrid(meta, geometry.coordinates)
    const featureId = typeof props.id === 'number' ? props.id : null
    const id = String(props.id ?? spots.length)
    const kind = figureKind(props.figure)
    if (kind !== 'group') {
      spots.push({ id, featureId, shape: kind, x, y })
      continue
    }
    const seed = x * 0.37 + y * 0.71
    for (let k = 0; k < 20; k++) {
      // A sunflower spiral, loosened: about 0.8 m between people.
      const r = 0.75 * Math.sqrt(k + 0.5) + 0.25 * scatter(seed, k)
      const a = k * 2.39996 + 0.6 * scatter(seed, k + 40)
      spots.push({ id: `${id}-${k}`, featureId, shape: k % 7 === 3 ? 'child' : 'adult', x: x + r * Math.cos(a), y: y + r * Math.sin(a) })
    }
  }
  return spots
}
