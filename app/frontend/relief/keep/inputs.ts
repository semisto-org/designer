// What the page already knows of a species, as the 3D needs it to grow one
// before the server's own list of growing plants comes back.

import { currentPlanting } from '@/map/plants/store'
import { growthKey } from '@/map/time/growth'
import { crownFormOf, type GrowthInputs } from '@/relief/growth'
import { metOf } from '@/relief/guild/met'

export function inputsOf(mapId: number, speciesId: number, varietyId: number | null): GrowthInputs | null {
  const planting = currentPlanting(mapId)
  // Not in the palette nor on the map yet: as the catalogue gave it when one asked for it.
  const met = metOf(mapId, speciesId, varietyId)
  const item = planting?.palette.find((one) => one.speciesId === speciesId && one.varietyId === varietyId) ?? met?.item
  const species = item?.species ?? planting?.species[speciesId]
  if (!species) return null
  const size = planting?.growth?.[growthKey(speciesId, varietyId)] ?? met?.growth
  return {
    speciesId, varietyId, strata: item?.effectiveStrata ?? species.strata, name: item?.name ?? species.commonName ?? species.latinName, latinName: species.latinName,
    foliage: species.foliageType, plantType: species.plantType,
    heightM: size?.heightM ?? species.heightMaxM ?? 3, spreadM: size?.spreadM ?? species.crownM ?? 2, maturityYears: size?.maturityYears ?? 10,
    indicative: size?.indicative ?? true, crownForm: crownFormOf(size && 'crownForm' in size ? size.crownForm : null),
    flowering: species.floweringMonths ?? [], fruiting: species.harvestMonths ?? [], exposures: species.exposures ?? [], soilMoisture: species.soilMoisture ?? [], hardinessZone: species.hardinessZone ?? null,
  }
}
