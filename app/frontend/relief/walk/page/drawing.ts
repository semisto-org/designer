// The walk's land as a drawing seen from above, from the same frozen copy:
// what shows while the relief comes, and in its place where a browser cannot
// draw it. Pure (test/frontend/relief).

import type { Geometry, Position } from 'geojson'
import { scenePlants, sizeAt, type PlantStrata } from '../../growth.ts'
import { toGrid, type GridMeta } from '../../grid.ts'
import { featuresOf, grownIn } from '../../scenario.ts'
import type { Garden } from '../edition.ts'

export type Shape = { id: number; look: 'water' | 'stream' | 'path' | 'way' | 'house' | 'bed' | 'fence' | 'hedge' | 'ground'; d: string; closed: boolean }
export type Crown = { x: number; y: number; start: number; strata: PlantStrata; plant: Parameters<typeof sizeAt>[0]; from: number }
export type Frame = { x: number; y: number; width: number; height: number }

const WATERLINES = ['swale', 'ditch', 'river', 'diversion', 'spillway']
const WAYS = ['path', 'track', 'path_existing', 'footbridge', 'steps']
const HOUSES = ['building', 'greenhouse', 'shelter', 'shed', 'fruit_store', 'poultry_house', 'tiny_house', 'light_dwelling', 'caravan', 'mobile_home', 'living_wagon', 'animal_shelter']
const FENCES = ['fence', 'wall', 'gate', 'climber_support']
const HEDGES = ['hedge', 'existing_hedge', 'windbreak', 'dead_hedge', 'hedge_bank']

function lookOf(layer: string, kind: string, surface: boolean): Shape['look'] | null {
  if (HOUSES.includes(kind)) return 'house'
  if (HEDGES.includes(kind)) return 'hedge'
  if (FENCES.includes(kind)) return 'fence'
  if (WAYS.includes(kind)) return surface ? 'path' : 'way'
  if (WATERLINES.includes(kind)) return surface ? 'water' : 'stream'
  if (layer === 'water') return surface ? 'water' : null
  if (['raised_bed', 'cold_frame', 'nursery_bed', 'mulch_area', 'patch'].includes(kind)) return 'bed'
  return surface ? 'ground' : null
}

const round = (value: number) => Math.round(value * 10) / 10

function pathOf(meta: GridMeta, geometry: Geometry): { d: string; closed: boolean } | null {
  const line = (points: Position[], close: boolean) => points.map((p, i) => { const at = toGrid(meta, p); return `${i ? 'L' : 'M'}${round(at.x)} ${round(at.y)}` }).join('') + (close ? 'Z' : '')
  if (geometry.type === 'LineString') return { d: line(geometry.coordinates, false), closed: false }
  if (geometry.type === 'MultiLineString') return { d: geometry.coordinates.map((l) => line(l, false)).join(''), closed: false }
  if (geometry.type === 'Polygon') return { d: geometry.coordinates.map((ring) => line(ring, true)).join(''), closed: true }
  if (geometry.type === 'MultiPolygon') return { d: geometry.coordinates.flat().map((ring) => line(ring, true)).join(''), closed: true }
  return null
}

const ORDER: Shape['look'][] = ['ground', 'bed', 'path', 'water', 'way', 'stream', 'hedge', 'fence', 'house']

export function metaOf(garden: Garden): GridMeta {
  const { west, north, step, cols, rows, cellSizeM } = garden.terrain
  return { west, north, step, cols, rows, cellSizeM }
}

/** What is on the land as it is (`today`) or in the garden, drawn from above. */
export function drawn(garden: Garden, today: boolean): { shapes: Shape[]; crowns: Crown[] } {
  const meta = metaOf(garden)
  const features = featuresOf(garden.features, today ? 'existing' : 'project')
  const shapes = features.flatMap((feature) => {
    const { id, layer, kind } = feature.properties as unknown as { id: number; layer: string; kind: string }
    const path = pathOf(meta, feature.geometry)
    const look = path && lookOf(layer, kind, path.closed)
    return path && look ? [{ id, look, ...path }] : []
  }).sort((a, b) => ORDER.indexOf(a.look) - ORDER.indexOf(b.look))
  const crowns = scenePlants(meta, grownIn(garden.growing, features))
    // A hedge is drawn as its line, a climber as what it climbs on.
    .filter((plant) => plant.strata !== 'vine' && !plant.hedge)
    .map((plant) => ({ x: round(plant.x), y: round(plant.y), start: plant.start, strata: plant.strata, plant, from: plant.spreadM }))
    // The wide ones under the narrow ones, as on a plan.
    .sort((a, b) => b.from - a.from)
  return { shapes, crowns }
}

/** How wide a crown is in a year (m); null when nothing stands there. */
export const crownAt = (crown: Crown, year: number) => sizeAt(crown.plant, year - crown.start)?.spread ?? null

/** The part of the grid the drawing shows: the land, or what one looks at. */
export function frameOf(garden: Garden, around?: { center: [number, number]; widthM: number } | null): Frame {
  const meta = metaOf(garden)
  if (around) {
    const at = toGrid(meta, around.center)
    return { x: at.x - around.widthM / 2, y: at.y - around.widthM / 2, width: around.widthM, height: around.widthM }
  }
  const points = garden.boundary ? garden.boundary.coordinates.flat(2).map((p) => toGrid(meta, p)) : []
  if (!points.length) return { x: 0, y: 0, width: meta.cols * meta.cellSizeM, height: meta.rows * meta.cellSizeM }
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)]
  const margin = 8
  const [x, y] = [Math.min(...xs) - margin, Math.min(...ys) - margin]
  return { x, y, width: Math.max(...xs) + margin - x, height: Math.max(...ys) + margin - y }
}

export function outline(garden: Garden): string {
  return garden.boundary ? pathOf(metaOf(garden), garden.boundary)!.d : ''
}
