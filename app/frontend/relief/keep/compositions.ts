// What grows in each patch, and in each hedge that says its species, as the
// map has it. An element and its composition are
// two things for the server and come to the page by two ways: the planting of
// the map (map/plants/store), and the answer to a gesture that changed it, which
// is newer until the planting has been read again.

import { currentPlanting } from '@/map/plants/store'
import type { PatchPlant } from '@/map/editor/steps'
import type { MapFeature } from '@/types'
import type { PatchState, PlantingState } from '@/types/plants'

type HedgeItems = NonNullable<PlantingState['hedges']>[string]['items']

const GROWS_IN = new Set(['patch', 'hedge', 'windbreak', 'hedge_bank'])
/** Several species may grow in it. */
export const isComposed = (kind: string) => GROWS_IN.has(kind)

let open: { mapId: number; compositions: Compositions } | null = null
/** Those of the open map: one memory for its history, its names and its 3D. */
export function compositionsOf(mapId: number): Compositions {
  if (open?.mapId !== mapId) open = { mapId, compositions: new Compositions(mapId) }
  return open.compositions
}

class Compositions {
  private readonly mapId: number
  private readonly told = new Map<number, { items: PatchPlant[]; over: PlantingState | null }>()

  constructor(mapId: number) { this.mapId = mapId }

  /** Undefined: nobody told the page yet. */
  of(id: number): PatchPlant[] | undefined {
    const planting = currentPlanting(this.mapId)
    const told = this.told.get(id)
    if (told?.over === planting) return told.items
    const items: PatchState['items'][number][] | HedgeItems | undefined = planting?.patches[id]?.items ?? planting?.hedges?.[id]?.items
    return items?.map(({ speciesId, varietyId, strata, density, count, position }) => ({ species_id: speciesId, variety_id: varietyId, strata, density, count, position })) ?? told?.items
  }

  /** Changed from this page: the 3D follows it until its own list of plants says the same. */
  changed(id: number): PatchPlant[] | undefined { return this.told.has(id) ? this.of(id) : undefined }

  /** What grows in an element: as this page is changing it, else as the map has it. A hedge that says nothing: no species yet. */
  in(feature: MapFeature): PatchPlant[] | undefined {
    const { id, kind, items } = feature.properties
    return (items as PatchPlant[] | undefined) ?? this.of(id) ?? (kind !== 'patch' && id > 0 && currentPlanting(this.mapId) ? [] : undefined)
  }

  /** An element with what grows in it. */
  with(feature: MapFeature | undefined): MapFeature | undefined {
    if (!feature || !isComposed(feature.properties.kind) || feature.properties.items) return feature
    const items = this.in(feature)
    return items ? { ...feature, properties: { ...feature.properties, items } as MapFeature['properties'] } : feature
  }

  /** News of the server: what it says of a composition is noted here, and the element goes on without it. */
  hear(features: readonly MapFeature[]): MapFeature[] {
    return features.map((feature) => {
      if (!Array.isArray(feature.properties.items)) return feature
      const { items, ...properties } = feature.properties
      this.told.set(feature.properties.id, { items: items as PatchPlant[], over: currentPlanting(this.mapId) })
      return { ...feature, properties: properties as MapFeature['properties'] }
    })
  }
}
