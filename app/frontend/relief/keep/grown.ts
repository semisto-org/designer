// The plants the 3D stands, following the elements as the person left them: one
// carried, copied or changed for another species shows in its new place at
// once, before the server's own list of growing plants comes back.
// Pure, tested in test/frontend/relief.

import type { Position } from 'geojson'
import type { MapFeature } from '@/types'
import type { GrowingPatchData, GrowingPlantData, GrowingPlantsData, GrowthInputs } from '../growth.ts'
import { same } from '../../map/editor/steps.ts'

export type Kin = {
  /** The element a copy was made from. */
  of: (id: number) => number | undefined
  /** What the palette says of a species. */
  inputs: (speciesId: number, varietyId: number | null) => GrowthInputs | null
  /** What grows in a patch just drawn, before the server counts it. */
  lines: (feature: MapFeature) => GrowingPatchData['lines'] | null
  /** The number an element was first drawn with here: it keeps the look it had then. */
  drawnAs: (id: number) => number | undefined
}

const HEDGES = new Set(['existing_hedge', 'hedge', 'windbreak', 'hedge_bank'])
const idOf = (value: unknown) => (value == null || value === '' ? null : Number(value))

export function grownAs(data: GrowingPlantsData, elements: readonly MapFeature[], kin: Kin): GrowingPlantsData {
  const byId = new Map(elements.map((feature) => [feature.properties.id, feature]))
  const plants = data.plants.map((plant) => {
    const feature = byId.get(plant.id)
    return feature ? decided(placed(plant, feature, inputsFor(plant, feature)), feature) : plant
  })
  const patches = data.patches.map((patch) => {
    const ring = ringOf(byId.get(patch.id))
    return ring && !same(ring, patch.ring) ? { ...patch, ring } : patch
  })
  const hedges = data.hedges?.map((hedge) => {
    const line = lineOf(byId.get(hedge.id))
    const now = line && !same(line, hedge.line) ? { ...hedge, line } : hedge
    return line ? decided(now, byId.get(hedge.id)!) : now
  })
  const there = new Set([...plants, ...patches, ...(hedges ?? [])].map((one) => one.id))
  for (const feature of elements) {
    const { id, kind } = feature.properties
    if (there.has(id) || feature.properties.layer !== 'plants') continue
    const source = kin.of(id)
    if (kind === 'patch') {
      const ring = ringOf(feature)
      const lines = data.patches.find((patch) => patch.id === source)?.lines ?? kin.lines(feature)
      if (ring && lines) patches.push({ id, name: feature.properties.name, ring, lines })
    } else if (HEDGES.has(kind)) {
      const line = lineOf(feature)
      const like = hedges?.find((hedge) => hedge.id === source)
      if (line && like) hedges!.push({ ...like, id, line, name: feature.properties.name })
    } else if (feature.geometry.type === 'Point') {
      const { species_id: species, variety_id: variety } = feature.properties
      const like = data.plants.find((plant) => plant.id === source)
        ?? data.plants.find((plant) => plant.speciesId === idOf(species) && plant.varietyId === idOf(variety) && !plant.draft && !plant.existing)
      const inputs = like ?? (idOf(species) != null ? kin.inputs(idOf(species)!, idOf(variety)) : null)
      if (inputs) plants.push(decided(placed({ training: null, graft: null, number: null, ownName: null, plantedOn: null, lng: 0, lat: 0, ...inputs, ...(like && !source ? FRESH : {}), id }, feature, null), feature))
    }
  }
  return { ...data, plants: plants.map(asDrawn), patches: patches.map(asDrawn), ...(hedges ? { hedges } : {}) }

  function asDrawn<T extends { id: number; drawnAs?: number }>(one: T): T {
    const first = kin.drawnAs(one.id)
    return first == null ? one : { ...one, drawnAs: first }
  }

  /** Another species was chosen for it: it grows as that one does. */
  function inputsFor(plant: GrowingPlantData, feature: MapFeature): GrowthInputs | null {
    const [species, variety] = [idOf(feature.properties.species_id), idOf(feature.properties.variety_id)]
    if (species == null || plant.existing || (species === plant.speciesId && variety === (plant.varietyId ?? null))) return null
    return kin.inputs(species, variety) ?? data.plants.find((other) => other.speciesId === species) ?? null
  }
}

/** A plant of the same species, only just set: none of what was noted on the other one. */
const FRESH: Partial<GrowingPlantData> = { training: null, graft: null, kept: null, measures: null, number: null, ownName: null, plantedOn: null, plantedLongAgo: false, bearing: null, climbsOnM: null }

function placed(plant: GrowingPlantData, feature: MapFeature, inputs: GrowthInputs | null): GrowingPlantData {
  if (feature.geometry.type !== 'Point') return plant
  const [lng, lat] = feature.geometry.coordinates
  if (!inputs && plant.lng === lng && plant.lat === lat) return plant
  return { ...plant, ...(inputs ? growthOf(inputs) : {}), lng, lat }
}

/** An AI's proposal until a person accepts it, and again when they take that back: a ghost, with its reason. */
function decided<T extends { draft?: boolean; rationale?: string | null }>(one: T, feature: MapFeature): T {
  const { status, rationale } = feature.properties
  if ((status === 'draft') === !!one.draft) return one
  const { draft: _was, rationale: _why, ...plain } = one
  return (status === 'draft' ? { ...plain, draft: true, rationale: rationale ?? null } : plain) as T
}

/** Only how it grows: another plant's own place, number and age stay with it. */
function growthOf(i: GrowthInputs): GrowthInputs {
  return {
    speciesId: i.speciesId, varietyId: i.varietyId, strata: i.strata, name: i.name, latinName: i.latinName, genus: i.genus, foliage: i.foliage, plantType: i.plantType,
    heightM: i.heightM, spreadM: i.spreadM, maturityYears: i.maturityYears, indicative: i.indicative, crownForm: i.crownForm, flowering: i.flowering, fruiting: i.fruiting,
    exposures: i.exposures, soilMoisture: i.soilMoisture, look: i.look,
  }
}

const ringOf = (feature: MapFeature | undefined): Position[] | null => (feature?.geometry.type === 'Polygon' ? feature.geometry.coordinates[0] : null)
const lineOf = (feature: MapFeature | undefined): Position[] | null => (feature?.geometry.type === 'LineString' ? feature.geometry.coordinates : null)
