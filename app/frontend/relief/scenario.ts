// What the 3D view shows: the land as it is today, or the project (one of
// its variants). Shared by the editor's 3D and the public one, so both
// leave out the same elements and plants.

import { isPlanned, isToRemove } from '../map/scenario.ts'
import type { GrowingPlantsData } from './growth.ts'

type Feature = { properties?: Record<string, unknown> | null }

/** The land as it is, the project, or one variant of it (its id). */
export type SceneView = 'existing' | 'project' | number

/** Whether the elements hold anything that differs between the land and the project. */
export function hasProject(features: readonly Feature[]): boolean {
  return features.some((f) => isPlanned(f.properties) || isToRemove(f.properties))
}

/** The elements of a view: the land leaves out what is still a project, a project what it takes away. */
export function featuresOf<F extends Feature>(features: readonly F[], view: SceneView): F[] {
  if (view === 'existing') return features.filter((f) => !isPlanned(f.properties))
  const ofOne = typeof view === 'number' ? ofVariant(features, view) : features
  return ofOne.filter((f) => !isToRemove(f.properties))
}

/** One variant's own elements, with the common project and what is on the ground. */
export function ofVariant<F extends Feature>(features: readonly F[], variantId: number | null): F[] {
  if (variantId == null) return [...features]
  return features.filter((f) => {
    const own = (f.properties as { variant_id?: number | null } | null)?.variant_id
    return own == null || own === variantId
  })
}

/** The growing plants, patches and hedges of the elements kept. */
export function grownIn(data: GrowingPlantsData, features: readonly Feature[]): GrowingPlantsData {
  const ids = new Set(features.map((f) => (f.properties as { id?: number } | null)?.id))
  return {
    ...data,
    plants: data.plants.filter((p) => ids.has(p.id)),
    patches: data.patches.filter((p) => ids.has(p.id)),
    ...(data.hedges ? { hedges: data.hedges.filter((h) => ids.has(h.id)) } : {}),
  }
}
