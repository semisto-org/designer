// The small section shown while placing a tree (« Clique sur la carte pour
// planter un noyer »): the same tree 5, 15 and 30 years after planting,
// beside a person, all at one scale, so its size is seen before it is set
// down. Pure geometry in metres, no React: ScaleSection.tsx draws it.

import { PERSON_M, silhouette } from '../../components/plants/silhouette.ts'
import { plantSizeAt, type GrowingPlant } from '../time/growth.ts'

export const SCALE_YEARS = [5, 15, 30] as const

/** Plants that never stand taller than this need no section: a person looks down on them. */
const WORTH_DRAWING_M = 2.5

/** A calm step outdoors (m), to pace a crown's width on the land. */
export const STEP_M = 0.75

export type ScaleTree = { year: number; x: number; height: number; spread: number; wash: string[]; ink: string[] }
export type ScaleSection = { width: number; height: number; personX: number; trees: ScaleTree[]; steps: number }

export function scaleSection(plant: GrowingPlant): ScaleSection | null {
  if (plant.strata !== 'canopy' && plant.strata !== 'sub_canopy' && plant.strata !== 'shrub') return null
  const sizes = SCALE_YEARS.map((year) => ({ year, size: plantSizeAt({ ...plant, supportUntil: null }, year) }))
  const grown = sizes[sizes.length - 1].size
  if (!grown || grown.height < WORTH_DRAWING_M) return null
  const gap = Math.max(0.4, grown.height * 0.06)
  let x = gap + 0.3
  const personX = x
  x += 0.3 + gap
  const trees = sizes.flatMap(({ year, size }) => {
    const drawing = size && silhouette({
      strata: plant.strata, plantType: plant.plantType, heightM: size.height, spreadM: size.spread,
      crownForm: plant.growth.crownForm ?? null, rootSystem: null,
    })
    if (!size || !drawing) return []
    const tree = { year, x: x + size.spread / 2, height: size.height, spread: size.spread, wash: drawing.wash, ink: drawing.ink }
    x += size.spread + gap
    return [tree]
  })
  return { width: x, height: Math.max(PERSON_M, grown.height) * 1.08, personX, trees, steps: Math.round(grown.spread / STEP_M) }
}
