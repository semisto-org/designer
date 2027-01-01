import type { PlantingState } from '@/types/plants'

/** What the 3D's plants take from the planting state: the patches' lines, the hedges' species, the palette's species, strata and roles. */
export function grownFrom(planting: Pick<PlantingState, 'patches' | 'palette' | 'hedges'>): string {
  return JSON.stringify([
    Object.entries(planting.patches).map(([id, patch]) => [id, patch.items.map((line) => [line.speciesId, line.varietyId, line.quantity])]),
    Object.entries(planting.hedges ?? {}).map(([id, hedge]) => [id, hedge.items.map((line) => [line.speciesId, line.varietyId])]),
    planting.palette.map((item) => [item.speciesId, item.varietyId, item.effectiveStrata, item.role]),
  ])
}
