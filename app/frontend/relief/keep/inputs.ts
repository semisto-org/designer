// What the page already knows of a species, as the 3D needs it to grow one
// before the server's own list of growing plants comes back.

import { currentPlanting } from '@/map/plants/store'
import { growthKey } from '@/map/time/growth'
import { crownFormOf, type GrowthInputs } from '@/relief/growth'

export function inputsOf(mapId: number, speciesId: number, varietyId: number | null): GrowthInputs | null {
  const planting = currentPlanting(mapId)
  const item = planting?.palette.find((one) => one.speciesId === speciesId && one.varietyId === varietyId)
  const species = item?.species ?? planting?.species[speciesId]
  if (!planting || !species) return null
  const size = planting.growth?.[growthKey(speciesId, varietyId)]
  return {
    speciesId, varietyId, strata: item?.effectiveStrata ?? species.strata, name: item?.name ?? species.commonName ?? species.latinName, latinName: species.latinName,
    foliage: species.foliageType, plantType: species.plantType,
    heightM: size?.heightM ?? species.heightMaxM ?? 3, spreadM: size?.spreadM ?? species.crownM ?? 2, maturityYears: size?.maturityYears ?? 10,
    indicative: size?.indicative ?? true, crownForm: crownFormOf(size && 'crownForm' in size ? size.crownForm : null),
    flowering: [], fruiting: species.harvestMonths ?? [], exposures: species.exposures ?? [], soilMoisture: species.soilMoisture ?? [],
  }
}
