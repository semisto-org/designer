import { plantForm, type ScenePlant } from '@/relief/growth'
import type { PlantNeeds } from '@/relief/plantFit'
import type { SpeciesSummary } from '@/types/plants'
import { currentPlanting } from '@/map/plants/store'
import { growthKey } from '@/map/time/growth'
import { metOf, type MetItem } from '@/relief/guild/met'

/** A plant of the palette as the 3D stands it, not planted yet: `start` is the year it goes into the ground. */
export function palettePlant(mapId: number, item: MetItem, start: number): ScenePlant {
  const { species } = item
  const size = currentPlanting(mapId)?.growth?.[growthKey(item.speciesId, item.varietyId)] ?? metOf(mapId, item.speciesId, item.varietyId)?.growth
  return {
    x: 0, y: 0, form: plantForm(item.effectiveStrata, species.plantType), strata: item.effectiveStrata,
    heightM: size?.heightM ?? species.heightMaxM ?? 3,
    spreadM: size?.spreadM ?? species.crownM ?? 2,
    maturityYears: size?.maturityYears ?? 10,
    training: 'free', start, plant: null, patch: null, seed: (item.id ?? item.speciesId) * 7919,
    foliage: species.foliageType, flowering: [], fruiting: species.harvestMonths ?? [],
  }
}

/** What a species asks of its place, from its sheet: what the sheet does not say stays unsaid. */
export function needsOf(species: Pick<SpeciesSummary, 'exposures' | 'soilMoisture' | 'floweringMonths' | 'hardinessZone'>, strata: PlantNeeds['strata']): PlantNeeds {
  return { exposures: species.exposures ?? [], soilMoisture: species.soilMoisture ?? [], flowering: species.floweringMonths ?? [], hardinessZone: species.hardinessZone ?? null, strata }
}

/** What it asks of its place. */
export function paletteNeeds({ species, effectiveStrata }: MetItem): PlantNeeds {
  return needsOf(species, effectiveStrata)
}
