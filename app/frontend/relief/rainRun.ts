// The rain on a land as designed, without the page: the soil of each cell,
// the works dug in it, the network of roofs and pipes beside it. The 3D view
// (controller.ts) plays it before one's eyes; relief/ideas counts with it, in
// a worker, what each of two ideas keeps of the same storm. One set-up for
// both, so a figure and the picture never disagree.

import type { Geometry } from 'geojson'
import { pointsAlong, ringCells, type Design, type Footprint, type GridPoint } from './design.ts'
import { toGrid, toLngLat, type GridMeta } from './grid.ts'
import { RainSimulation, type RainOptions } from './hydro.ts'
import { networkIO, rainWorks, soilUnder, worksHeld, type RainWorks } from './rainWorks.ts'
import { buildSoilMaps, calibrateRates, SOIL_STATES, type LandcoverClass, type SoilSettings, type SoilState } from './soil.ts'
import type { SoilEffect } from './waterDesigns.ts'
import { WaterNetwork } from './waterNetwork.ts'
import type { WaterFeature } from '../map/water/collection.ts'

type Id = number | string

/** The grid, and how many of its cells across one cell of the rain is. */
export type RainGrid = { meta: GridMeta; factor: number }
export type RainSoil = SoilSettings & { percolation: number; measurements?: Array<{ lng: number; lat: number; rateMmH: number }> }
export type Storm = { intensity: number; duration: number; soilState: SoilState }
export type Strip = { id: Id; ring: GridPoint[]; effect: SoilEffect }

/** All that one storm needs to know of a land and of what was designed on it. */
export type RainLand = RainGrid & {
  heights: Float32Array
  landcover: Uint8Array | null
  landcoverClasses: Record<string, LandcoverClass>
  soil: RainSoil
  designs: Design[]
  footprints: Footprint[]
  strips: Strip[]
  effects: ReadonlyMap<Id, SoilEffect>
  features: WaterFeature[]
}

/** A time step the water can take without swinging: up to ~1 s on a 2 m cell. */
export const rainStep = ({ meta, factor }: RainGrid): number => Math.min(1, 0.25 * meta.cellSizeM * factor)

/** The cells of the rain under cells of the grid. */
export function rainCells({ meta, factor }: RainGrid, cells: number[]): number[] {
  const simCols = Math.floor(meta.cols / factor)
  const simRows = Math.floor(meta.rows / factor)
  const set = new Set<number>()
  for (const i of cells) {
    const c = Math.floor((i % meta.cols) / factor)
    const r = Math.floor(Math.floor(i / meta.cols) / factor)
    if (c < simCols && r < simRows) set.add(r * simCols + c)
  }
  return [...set]
}

/** The cell of the rain under a point, or null off the grid. */
export function rainCellAt(grid: RainGrid, position: number[]): number | null {
  const { meta } = grid
  const { x, y } = toGrid(meta, position)
  const [col, row] = [Math.round(x / meta.cellSizeM), Math.round(y / meta.cellSizeM)]
  if (col < 0 || row < 0 || col >= meta.cols || row >= meta.rows) return null
  return rainCells(grid, [row * meta.cols + col])[0] ?? null
}

/** The cells of the rain under a roof, a terrace or a path. */
export function cellsUnder(grid: RainGrid, surface: Geometry): number[] {
  const { meta, factor } = grid
  if (surface.type === 'Polygon') {
    const ring = surface.coordinates[0].map((p) => toGrid(meta, p))
    const cells = rainCells(grid, ringCells(meta.cols, meta.rows, meta.cellSizeM, ring))
    if (cells.length) return cells
  }
  const line = surface.type === 'Polygon' ? surface.coordinates[0] : surface.type === 'LineString' ? surface.coordinates : []
  const points = pointsAlong(line.map((p) => toGrid(meta, p)), (meta.cellSizeM * factor) / 2)
  return [...new Set(points.flatMap((p) => rainCellAt(grid, toLngLat(meta, p)) ?? []))]
}

/** What the soil drinks and holds, cell by cell: modelled, then set right by the person's infiltration tests (measured beats modelled). */
export function rainSoil({ meta, factor }: RainGrid, landcover: Uint8Array | null, classes: Record<string, LandcoverClass>, soil: RainSoil): { rate: Float32Array; storage: Float32Array } {
  const maps = buildSoilMaps(meta.cols, meta.rows, factor, landcover, classes, {
    uniformRate: soil.uniformRate, storage: soil.storage, rateFactor: soil.rateFactor, storageFactor: soil.storageFactor,
  })
  const measured = (soil.measurements ?? []).map((m) => ({ ...toGrid(meta, [m.lng, m.lat]), rate: m.rateMmH }))
  if (measured.length > 0) calibrateRates(maps.rate, Math.floor(meta.cols / factor), Math.floor(meta.rows / factor), meta.cellSizeM * factor, measured)
  return maps
}

export function rainOptions(storm: Storm, soil: RainSoil, maps: { rate: Float32Array; storage: Float32Array }): Partial<RainOptions> {
  return {
    intensity: storm.intensity,
    duration: storm.duration,
    infiltration: soil.uniformRate * soil.rateFactor,
    infiltrationMap: maps.rate,
    storageMap: maps.storage,
    initialFill: SOIL_STATES[storm.soilState] ?? 0.5,
    percolation: soil.percolation,
  }
}

/**
 * The soil of the designed land: where a hedge bank or a grass strip stands,
 * it drinks more, and grass slows the water. Null when no work changes it.
 */
export function designedSoil(grid: RainGrid, works: RainWorks, { strips, effects }: Pick<RainLand, 'strips' | 'effects'>, rate: Float32Array): { rate: Float32Array; speed: Float32Array | null } | null {
  const n = works.land.length
  const { meta } = grid
  const changes: Array<{ cells: number[]; effect: SoilEffect }> = []
  for (const [id, effect] of effects) {
    const cells = works.cells.get(id)
    if (cells) changes.push({ cells, effect })
  }
  for (const strip of strips) changes.push({ cells: rainCells(grid, ringCells(meta.cols, meta.rows, meta.cellSizeM, strip.ring)), effect: strip.effect })
  if (!changes.length) return null
  const out = Float32Array.from(rate)
  let speed: Float32Array | null = null
  const factors = new Float32Array(n).fill(1)
  for (const { cells, effect } of changes) {
    for (const i of cells) {
      if (i >= n) continue
      factors[i] = Math.max(factors[i], effect.rateFactor)
      if (effect.speed) {
        speed ??= new Float32Array(n)
        speed[i] = speed[i] > 0 ? Math.min(speed[i], effect.speed) : effect.speed
      }
    }
  }
  for (let i = 0; i < n; i++) out[i] *= factors[i]
  return { rate: out, speed }
}

/** The rain on the land with its works. */
export function rainOnWorks(works: RainWorks, options: Partial<RainOptions>, maps: { rate: Float32Array; storage: Float32Array }, designed: { rate: Float32Array; speed: Float32Array | null } | null): RainSimulation {
  return new RainSimulation(works.ground, works.cols, works.rows, works.cellSize, {
    ...options, infiltrationMap: soilUnder(works, designed?.rate ?? maps.rate),
    speedMap: designed?.speed ?? null, crestMap: works.crest?.crest ?? null, seepMap: works.crest?.seep ?? null,
  }, works.stores)
}

/** What the network takes from the rain on the relief: the share of the roofs and terraces, and what a pipe draws from a work. */
export function joinNetwork(grid: RainGrid, sim: RainSimulation, network: WaterNetwork | null) {
  for (const store of sim.stores) store.piped = network?.drains(store.id) ?? false
  sim.setOptions({ rainMap: network?.rainShares(sim.depth.length, sim.cellSize * sim.cellSize, (surface) => cellsUnder(grid, surface)) ?? null })
}

/**
 * The rain of the last `elapsed` seconds through the network: the roofs and
 * terraces fill the tanks, a full tank or pond passes its overflow on, and
 * what reaches a pond, a swale or the ground is poured onto the relief.
 * `before`: the rain fallen (m³) at the step before.
 */
export function stepNetwork(grid: RainGrid, works: RainWorks, sim: RainSimulation, network: WaterNetwork, soil: RainSoil, before: number, elapsed: number) {
  const area = sim.depth.length * sim.cellSize * sim.cellSize
  const infiltration = (soil.uniformRate * soil.rateFactor) / 1000 / 3600
  network.step((sim.rained - before) / area, elapsed, networkIO(works, sim, (position) => rainCellAt(grid, position), infiltration))
}

/** Steps of the rain between two passes of the network, as the view takes them at its usual speed. */
const STEPS = 8

/**
 * What the works of a land hold (m³) of a storm when it ends: ponds, swales,
 * banks, tanks. The water the ponds had before it is told apart (`before`): a
 * full pond keeps nothing more. Heavy: for a worker. `rest` is awaited now and
 * then, and stops it by throwing.
 */
export async function heldAfter(land: RainLand, storm: Storm, rest: () => Promise<void> = async () => {}): Promise<{ held: number; before: number; rained: number }> {
  const { meta, factor, heights } = land
  const works = rainWorks({ heights, cols: meta.cols, rows: meta.rows, cell: meta.cellSizeM, factor }, land.designs, land.footprints)
  const maps = rainSoil(land, land.landcover, land.landcoverClasses, land.soil)
  const sim = rainOnWorks(works, rainOptions(storm, land.soil, maps), maps, designedSoil(land, works, land, maps.rate))
  const known = new WaterNetwork(land.features)
  const network = known.active ? known : null
  joinNetwork(land, sim, network)
  const there = works.stores.reduce((sum, store) => sum + store.start, 0)
  const dt = rainStep(land)
  let before = 0
  for (let pass = 0; sim.raining; pass++) {
    let elapsed = 0
    for (let s = 0; s < STEPS && sim.raining; s++, elapsed += dt) sim.step(dt)
    if (network) stepNetwork(land, works, sim, network, land.soil, before, elapsed)
    before = sim.rained
    if (pass % 24 === 23) await rest()
  }
  return { held: worksHeld(works, sim, network), before: there, rained: sim.rained }
}
