// What the hand that draws (relief/stroke) needs of the 3D view, and nothing
// more: the ground under the pointer, the eye that looks at it, the plants
// see-through under the hand. Given by ReliefController#strokeLand. Types only.

import type { ContourField } from '../contourTrace.ts'
import type { GridMeta } from '../grid.ts'
import type { ScenePlant } from '../growth.ts'
import type { PlantFit, PlantNeeds } from '../plantFit.ts'
import type { MapFeature } from '@/types'

/** A point of the ground: grid metres, position on the globe, altitude. */
export type GroundSpot = { x: number; y: number; lng: number; lat: number; altitude: number }

/**
 * The eye of the view: a 4 × 4 matrix (by columns) from (x, y, altitude, 1) in
 * grid metres to the screen's clip space, and how many times the relief's
 * heights are stretched (what stands on it keeps its size).
 */
export type Eye = { matrix: ArrayLike<number>; width: number; height: number; rise: number }

export type StrokeLand = {
  meta: GridMeta
  /** The relief as it is before any digging. */
  heights: ArrayLike<number>
  /** [longitude, latitude] of the place. */
  location: [number, number]
  contours: () => ContourField
  groundPoint: (event: { clientX: number; clientY: number }) => GroundSpot | null
  /** Altitude of the ground shown, works dug, at a point in grid metres. */
  altitude: (p: { x: number; y: number }) => number
  eye: () => Eye | null
  /** How well a spot suits a plant the year shown; null until the terrain has been read (`read`). `own`: the plant already stands there, and does not shade itself. */
  fit: (p: { x: number; y: number }, needs: PlantNeeds, own?: boolean) => PlantFit | null
  /** The crown that takes from a plant the light it needs there: from the year shown (`from` null), or from a later one. Null: none does. */
  shaded: (p: { x: number; y: number }, needs: PlantNeeds, own?: boolean) => { name: string | null; from: number | null } | null
  read: () => Promise<void>
  /** What already grows and shows: the washes pass behind it. */
  plants: () => readonly ScenePlant[]
  /** The plants under the hand, see-through, at the year shown; none takes them away. */
  ghosts: (plants: readonly ScenePlant[]) => void
  moveGhost: (index: number, p: { x: number; y: number }) => void
  /** The Pencil never turns the land: the view holds still under it. */
  hold: (on: boolean) => void
  /** The year shown, in years of the plan. */
  year: () => number

  // ---- For the empty hand (relief/repair) ----
  /** The elements the 3D shows, as the map has them now. */
  features: () => readonly MapFeature[]
  /** The elements under a pointer, the one it points at first. */
  under: (event: { clientX: number; clientY: number; pointerType?: string }) => number[]
  /** These elements are in hand; null sets them down, `back` where they stood (else where the map is about to say). */
  lift: (ids: ReadonlySet<number> | null, back?: boolean) => void
  /** What stands of them in 3D follows the hand: where each spot goes, by how much each turns (degrees, clockwise). */
  carry: (place: (id: number, p: { x: number; y: number }) => { x: number; y: number }, turn: (id: number) => number, shadows: boolean) => void
  /** The plant of an element, and what it asks for. */
  standing: (id: number) => { plant: ScenePlant; needs: PlantNeeds } | null
  /** How many plants a patch counts; null when it does not say. */
  planted: (id: number) => number | null
  /** How wide each plant element is in a given year, and its storey. */
  grown: (year: number) => Map<number, { spread: number; height: number; tall: boolean; strata: string; spreadIn: (year: number) => number }>
  /** How spots suit a plant in a given year, some elements apart; null until the terrain has been read. */
  suits: (year: number, apart: ReadonlySet<number>) => ((p: { x: number; y: number }, needs: PlantNeeds) => PlantFit) | null
}
