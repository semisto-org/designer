import type { Polygon, Position } from 'geojson'
import type { MapFeature } from '../../types/index.ts'
import type { PlantingState, Strata } from '../../types/plants.ts'
import { isPlannedPlant } from '../scenario.ts'

/**
 * The plants listed on the annex of the plan at scale: every plant whose
 * numbered dot the printed map shows (inside the frame, kept by « Calques »,
 * the variant, the étiquette and the time strip), by number. A plan that
 * says « 127 » sends the reader to this list to learn it is a Reine-claude.
 * Pure (no React, no MapLibre), tested in test/frontend/drawing.
 */
export type PlantListRow = {
  featureId: number
  number: number
  speciesId: number | null
  /** The name the person gave the plant, else its species' common name, else its latin name. */
  name: string
  variety: string | null
  latinName: string | null
  strata: Strata | null
  /** In the ground (with the year when known), or still to plant. */
  planted: boolean
  plantedYear: number | null
  /** How the plant is to be kept, when its sheet says so: free, pollard, coppice, chop and drop. */
  training: 'free' | 'pollard' | 'coppice' | 'chop_and_drop' | 'espalier' | null
  /** The grafted fruit tree's form (bush, half standard, standard, custom), when it is one. */
  graftForm: string | null
  /** The named zone or patch the plant stands in (the smallest one), as written on the plan (« A1 »). */
  zone: string | null
}

const TRAININGS = ['free', 'pollard', 'coppice', 'chop_and_drop'] as const
const GRAFT_FORMS = ['bush', 'half_standard', 'standard', 'custom']
/** Drawn areas a plant can be said to stand in: the free zones and bubbles of « Zone », and the plants' patches. */
const AREA_KINDS = ['zone', 'bubble', 'patch']

type Area = { name: string; rings: Position[][][]; size: number }

/** Whether a point lies in a polygon (outer ring, minus its holes). */
function insidePolygon(point: Position, polygon: Position[][]): boolean {
  return polygon.length > 0 && insideRing(point, polygon[0]) && !polygon.slice(1).some((hole) => insideRing(point, hole))
}

/** A ring's area in square degrees: only compared with the others, to find the smallest area around a plant. */
function ringSize(ring: Position[]): number {
  let sum = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sum += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1])
  return Math.abs(sum / 2)
}

/** The named zones and patches of the map, smallest first. */
export function namedAreas(features: MapFeature[], shown: (feature: MapFeature) => boolean = (f) => f.properties.status === 'active'): Area[] {
  const areas: Area[] = []
  for (const feature of features) {
    const p = feature.properties
    const name = typeof p.name === 'string' ? p.name.trim() : ''
    if (!name || !AREA_KINDS.includes(String(p.kind)) || !shown(feature)) continue
    const g = feature.geometry
    const rings = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null
    if (!rings) continue
    areas.push({ name, rings, size: rings.reduce((sum, polygon) => sum + ringSize(polygon[0] ?? []), 0) })
  }
  return areas.sort((a, b) => a.size - b.size)
}

/** The name of the smallest named area around a point. */
export function areaAt(point: Position, areas: Area[]): string | null {
  return areas.find((area) => area.rings.some((polygon) => insidePolygon(point, polygon)))?.name ?? null
}

/** Whether a point lies inside a ring (ray casting; the frame is a small rectangle, so planar is exact enough). */
export function insideRing([x, y]: Position, ring: Position[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

const positiveInt = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN
  return Number.isInteger(n) && n > 0 ? n : null
}

/**
 * `shown`: whether the printed map draws this plant (layers, strata, variant,
 * étiquette, moment, drafts left out); `strataOf`: the strata it plays on this
 * map (its palette line's, else its species'); `areaShown`: the zones and
 * patches that may name where a plant stands (active ones by default).
 */
export function plantListRows(
  features: MapFeature[],
  data: PlantingState | null,
  frame: Polygon,
  shown: (feature: MapFeature) => boolean,
  strataOf: (feature: MapFeature) => Strata | null,
  areaShown?: (feature: MapFeature) => boolean,
): PlantListRow[] {
  const ring = frame.coordinates[0]
  const areas = namedAreas(features, areaShown)
  const rows: PlantListRow[] = []
  for (const feature of features) {
    const p = feature.properties
    if (p.layer !== 'plants' || p.kind !== 'plant' || feature.geometry.type !== 'Point') continue
    const number = positiveInt(p.number)
    if (number == null || !shown(feature) || !insideRing(feature.geometry.coordinates, ring)) continue
    const speciesId = positiveInt(p.species_id)
    const species = speciesId != null ? data?.species[String(speciesId)] : undefined
    const variety = species ? data?.varieties[String(positiveInt(p.variety_id))] : undefined
    const ownName = typeof p.name === 'string' && p.name.trim() ? p.name.trim() : null
    const planted = !isPlannedPlant(p)
    const year = planted && typeof p.planted_on === 'string' ? Number(p.planted_on.slice(0, 4)) : NaN
    rows.push({
      featureId: p.id,
      number,
      speciesId,
      name: ownName ?? species?.commonName ?? species?.latinName ?? '',
      variety: variety?.name ?? null,
      latinName: species?.latinName ?? null,
      strata: strataOf(feature),
      planted,
      plantedYear: Number.isFinite(year) && year > 1000 ? year : null,
      training: (TRAININGS as readonly unknown[]).includes(p.training) ? (p.training as PlantListRow['training']) : null,
      graftForm: typeof p.graft_form === 'string' && GRAFT_FORMS.includes(p.graft_form) ? p.graft_form : null,
      zone: areaAt(feature.geometry.coordinates, areas),
    })
  }
  return rows.sort((a, b) => a.number - b.number || a.featureId - b.featureId)
}

/** How many species the list holds, for its heading. */
export function speciesCount(rows: PlantListRow[]): number {
  return new Set(rows.flatMap((r) => (r.speciesId != null ? [r.speciesId] : []))).size
}
