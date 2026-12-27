import type { PlantingState } from '@/types/plants'

/** What the 3D's plants take from the planting state: the patches' lines, the palette's species, strata and roles. */
export function grownFrom(planting: Pick<PlantingState, 'patches' | 'palette'>): string {
  return JSON.stringify([
    Object.entries(planting.patches).map(([id, patch]) => [id, patch.items.map((line) => [line.speciesId, line.varietyId, line.quantity])]),
    planting.palette.map((item) => [item.speciesId, item.varietyId, item.effectiveStrata, item.role]),
  ])
}
