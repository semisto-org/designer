import { plantForm, type ScenePlant } from '@/relief/growth'
import type { PlantNeeds } from '@/relief/plantFit'
import { currentPlanting } from '@/map/plants/store'
import { growthKey } from '@/map/time/growth'
import type { PaletteItem } from '@/types/plants'

/** A plant of the palette as the 3D stands it, not planted yet: `start` is the year it goes into the ground. */
export function palettePlant(mapId: number, item: PaletteItem, start: number): ScenePlant {
  const { species } = item
  const size = currentPlanting(mapId)?.growth?.[growthKey(item.speciesId, item.varietyId)]
  return {
    x: 0, y: 0, form: plantForm(item.effectiveStrata, species.plantType), strata: item.effectiveStrata,
    heightM: size?.heightM ?? species.heightMaxM ?? 3,
    spreadM: size?.spreadM ?? species.crownM ?? 2,
    maturityYears: size?.maturityYears ?? 10,
    training: 'free', start, plant: null, patch: null, seed: item.id * 7919,
    foliage: species.foliageType, flowering: [], fruiting: species.harvestMonths ?? [],
  }
}

/** What it asks of its place. */
export function paletteNeeds({ species, effectiveStrata }: PaletteItem): PlantNeeds {
  return { exposures: species.exposures ?? [], soilMoisture: species.soilMoisture ?? [], strata: effectiveStrata }
}
