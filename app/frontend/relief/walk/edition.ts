// A frozen walk made whole again: what the server left out because it was
// empty (Walks::Snapshot) gets the value the 3D view expects.

import type { MultiPolygon } from 'geojson'
import type { GrowingHedgeData, GrowingPatchData, GrowingPlantData, GrowingPlantsData, GrowthInputs } from '../growth.ts'
import type { OverlayFeature } from '../overlay.ts'
import type { LandcoverClassData, SoilModel, TerrainGridData } from '@/types/relief'
import type { Bare, PublicStop, WalkEdition, WalkFiles } from './types.ts'

export type Garden = {
  terrain: TerrainGridData
  boundary: MultiPolygon | null
  location: [number, number] | null
  timezone: string
  classes: Record<string, LandcoverClassData>
  features: OverlayFeature[]
  growing: GrowingPlantsData
  stops: PublicStop[]
  /** How many times the heights are raised, the eye the stops were kept with; null: the view's own. */
  exaggeration: number | null
}

const NOTHING = { speciesId: null, varietyId: null, name: null, latinName: null, genus: null, foliage: null, plantType: null, crownForm: null, indicative: false, flowering: [], fruiting: [], exposures: [], soilMoisture: [] }
const grows = (row: Bare) => ({ ...NOTHING, ...row }) as unknown as GrowthInputs

/** No rain falls on a client's walk: the soil is the plain one. */
export const SOIL: SoilModel = { soil: 'loam', uniformRate: 10, storage: 50, rateFactor: 1, storageFactor: 1, percolation: 0.5 }

export function thaw(edition: WalkEdition, files: WalkFiles): Garden {
  const { land, growth, terrain } = edition
  return {
    terrain: { ...terrain, version: edition.made_on, files, stats: {}, sources: {}, fetchedAt: null },
    boundary: land.boundary, location: land.location, timezone: land.timezone,
    classes: Object.fromEntries(Object.entries(land.classes).map(([code, row]) => [code, { ...row, label: '' }])),
    features: edition.features as OverlayFeature[],
    growing: {
      today: growth.today, origin: growth.origin,
      plants: growth.plants.map((row) => ({
        ...grows(row), training: null, number: null, ownName: null, plantedOn: null, ...row,
        graft: row.graft ? { form: null, trunkHeight: null, vigor: null, rootstock: null, ...(row.graft as Bare) } : null,
        kept: row.kept ? { height: null, width: null, ...(row.kept as Bare) } : null,
        measures: row.measures ? { height: null, crown: null, girth: null, on: null, ...(row.measures as Bare) } : null,
      }) as unknown as GrowingPlantData),
      patches: growth.patches.map((row) => ({ name: null, ...row, lines: (row.lines as Bare[]).map((line) => ({ quantity: 0, shown: 0, ...grows(line) })) }) as unknown as GrowingPatchData),
      hedges: growth.hedges.map((row) => ({ name: null, label: '', plantedOn: null, planned: false, plantedLongAgo: false, ...row, looks: ((row.looks as Bare[]) ?? []).map(grows) }) as unknown as GrowingHedgeData),
    },
    stops: edition.stops, exaggeration: edition.exaggeration,
  }
}
