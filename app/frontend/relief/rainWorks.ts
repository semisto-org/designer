// The water works as the rain simulation sees them, and what became of the
// water. Pure functions (no three.js, no DOM), tested in test/frontend/relief.
//
// The simulation runs on cells of 2 m or more: a trench 1.2 m wide dug into
// them held anything but its real volume, and leaked at every step of a
// diagonal. So a work is not dug into that grid: what it holds is a store
// beside it (WaterStore, relief/hydro.ts), of the capacity its card gives.
// - The ground of its cells is the level it spills at: a pond is a sheet at
//   its water level that overflows at its spillway (or its lowest shore), a
//   trench the channel that leads the water on, its hollows filled since the
//   store holds their water.
// - A swale holds what its level allows: a line that falls more than its
//   berm is high keeps water at its low end only.
// - What stands across the flow (a check dam, a hedge bank) keeps the pool
//   the grid draws behind it, up to the level it spills at.
//
// Coordinates: metres on the relief grid, x east, y SOUTH.
import {
  digDesigns, downsampleCrest, downsampleDesigned, heightAt, outletOf, pondLevel, ringCells, spillSurface,
  type BarrierDesign, type Design, type Footprint, type GridPoint, type HalfMoonDesign, type PondDesign, type SwaleDesign,
} from './design.ts'
import { MinHeap } from './flow.ts'
import { downsample, type RainSimulation, type WaterStore } from './hydro.ts'
import type { NetworkIO } from './waterNetwork.ts'

type Id = number | string

export type ReliefGrid = {
  heights: ArrayLike<number>
  cols: number
  rows: number
  /** Side of a relief cell (m), and relief cells per side of a simulation cell. */
  cell: number
  factor: number
}

/** The store of a dug work, and how its water is drawn. */
export type WorkStore = WaterStore & {
  /** The outline its water shows in. */
  ring: GridPoint[]
  /** The bottom of the work (altitude, m), and its water's level for a volume (m³). */
  floor: number
  levelAt(volume: number): number
}

/** The water held on the grid behind a structure: under `surface`, in its cells. */
export type WorkPool = { id: Id; surface: number; cells: number[]; capacity: number }

export type RainWorks = {
  cols: number
  rows: number
  cellSize: number
  /** The land without the works, and the ground the rain runs on with them. */
  land: Float32Array
  ground: Float32Array
  crest: { crest: Float32Array; seep: Float32Array } | null
  stores: WorkStore[]
  pools: WorkPool[]
  /** Every design's simulation cells. */
  cells: Map<Id, number[]>
  /** The works that hold water, with the capacity shown for each (m³). */
  works: Array<{ id: Id; capacity: number }>
}

const FOUR: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]]
/** A pond's berm is this wide (m), as `digPond` heaps it. */
const POND_BERM_M = 2

type Blocks = { cols: number; rows: number; size: number; at(x: number, y: number): number | null }

function blocksOf({ cols, rows, cell, factor }: ReliefGrid): Blocks {
  const simCols = Math.floor(cols / factor)
  const simRows = Math.floor(rows / factor)
  return {
    cols: simCols, rows: simRows, size: cell * factor,
    at(x, y) {
      const c = Math.floor((x / cell + 0.5) / factor)
      const r = Math.floor((y / cell + 0.5) / factor)
      return c >= 0 && r >= 0 && c < simCols && r < simRows ? r * simCols + c : null
    },
  }
}

/** The simulation cells holding any of these relief cells, with how many each holds. */
function gathered(grid: ReliefGrid, blocks: Blocks, cells: readonly number[]): Map<number, number> {
  const out = new Map<number, number>()
  for (const i of cells) {
    const block = blocks.at((i % grid.cols) * grid.cell, Math.floor(i / grid.cols) * grid.cell)
    if (block != null) out.set(block, (out.get(block) ?? 0) + 1)
  }
  return out
}

/** The simulation cells an outline covers by half at least, or the one it covers most. */
function covered(grid: ReliefGrid, blocks: Blocks, ring: GridPoint[]): number[] {
  const counts = gathered(grid, blocks, ringCells(grid.cols, grid.rows, grid.cell, ring))
  const half = (grid.factor * grid.factor) / 2
  const cells = [...counts].filter(([, n]) => n >= half).map(([i]) => i)
  if (cells.length) return cells
  if (counts.size) return [[...counts].reduce((best, one) => (one[1] > best[1] ? one : best))[0]]
  const middle = blocks.at(ring.reduce((sum, p) => sum + p.x, 0) / ring.length, ring.reduce((sum, p) => sum + p.y, 0) / ring.length)
  return middle == null ? [] : [middle]
}

/** The points of a line every `step` metres, with the distance from its start and the value between its vertices'. */
function along(points: readonly GridPoint[], values: readonly number[], step: number): Array<GridPoint & { value: number; at: number }> {
  const out: Array<GridPoint & { value: number; at: number }> = []
  let start = 0
  for (let k = 0; k < points.length - 1; k++) {
    const [a, b] = [points[k], points[k + 1]]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const n = Math.max(1, Math.ceil(length / step))
    for (let s = k ? 1 : 0; s <= n; s++) {
      const t = s / n
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, value: values[k] + (values[k + 1] - values[k]) * t, at: start + length * t })
    }
    start += length
  }
  return out
}

/** The cells a line crosses, each touching the next by a side: water cannot slip between two of them. */
function crossed(blocks: Blocks, samples: ReadonlyArray<GridPoint & { value: number }>): Map<number, number> {
  const sums = new Map<number, [sum: number, n: number]>()
  const add = (i: number, value: number) => {
    const known = sums.get(i)
    if (known) { known[0] += value; known[1]++ } else sums.set(i, [value, 1])
  }
  let previous: number | null = null
  for (const { x, y, value } of samples) {
    const i = blocks.at(x, y)
    if (i != null && previous != null && i !== previous) {
      const [c, r] = [i % blocks.cols, Math.floor(i / blocks.cols)]
      const [pc, pr] = [previous % blocks.cols, Math.floor(previous / blocks.cols)]
      if (c !== pc && r !== pr) add(pr * blocks.cols + c, value)
    }
    if (i != null) add(i, value)
    previous = i
  }
  return new Map([...sums].map(([i, [sum, n]]) => [i, sum / n]))
}

/** The cells touching a cell by a side: fewer than four on the edge of the grid. */
function around(blocks: Blocks, i: number): number[] {
  const c = i % blocks.cols
  const r = (i - c) / blocks.cols
  return FOUR.flatMap(([dc, dr]) => (c + dc < 0 || r + dr < 0 || c + dc >= blocks.cols || r + dr >= blocks.rows ? [] : [i + dr * blocks.cols + dc]))
}

/**
 * The ground of a trench's cells: its bottom, its hollows filled up to where
 * the water gets out. The store holds that water; the channel leads the rest
 * along the line, or lets it over its lowest edge.
 */
function channel(ground: Float32Array, blocks: Blocks, bottoms: ReadonlyMap<number, number>) {
  const heap = new MinHeap(bottoms.size * 5 + 1)
  const level = new Map<number, number>()
  for (const [i, bottom] of bottoms) {
    const next = around(blocks, i)
    // Off the grid the water leaves.
    let out = next.length < 4 ? -Infinity : Infinity
    for (const j of next) if (!bottoms.has(j)) out = Math.min(out, ground[j])
    if (out < Infinity) heap.push(i, Math.max(bottom, out))
  }
  while (heap.size) {
    const key = heap.keys[0]
    const i = heap.pop()
    if (level.has(i)) continue
    level.set(i, key)
    for (const j of around(blocks, i)) if (bottoms.has(j) && !level.has(j)) heap.push(j, Math.max(bottoms.get(j)!, key))
  }
  for (const [i, at] of level) ground[i] = Math.min(ground[i], at)
}

/** The outline of a trench `width` m wide along a line. */
function strip(points: readonly GridPoint[], width: number): GridPoint[] {
  const normal = (a: GridPoint, b: GridPoint) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: -(b.y - a.y) / length, y: (b.x - a.x) / length }
  }
  const sides = points.map((p, k) => {
    const before = k ? normal(points[k - 1], p) : normal(p, points[k + 1])
    const after = k < points.length - 1 ? normal(p, points[k + 1]) : before
    const [x, y] = [before.x + after.x, before.y + after.y]
    const length = Math.hypot(x, y) || 1
    return { x: (x / length) * (width / 2), y: (y / length) * (width / 2) }
  })
  return [...points.map((p, k) => ({ x: p.x + sides[k].x, y: p.y + sides[k].y })), ...points.map((p, k) => ({ x: p.x - sides[k].x, y: p.y - sides[k].y })).reverse()]
}

const share = (part: number, whole: number) => (whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0)
/** The share of the simulation cells a bed of `area` m² covers. */
const bedShare = (area: number, cells: readonly number[], blocks: Blocks) => share(area, cells.length * blocks.size * blocks.size)

/** A bowl fills like a cone upside down: its depth goes with the square root of what it holds. */
const bowlDepth = (volume: number, capacity: number, depth: number) => depth * Math.sqrt(share(volume, capacity))

function ringArea(ring: readonly GridPoint[]): number {
  let sum = 0
  for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) sum += (ring[j].x + ring[k].x) * (ring[j].y - ring[k].y)
  return Math.abs(sum) / 2
}

/** Whether water at `level` over these cells finds lower ground, or the edge of the relief, without rising. */
function runsOff(ground: Float32Array, blocks: Blocks, cells: readonly number[], level: number): boolean {
  const seen = new Set(cells)
  const stack = [...cells]
  while (stack.length) {
    const i = stack.pop()!
    const next = around(blocks, i)
    if (next.length < 4) return true
    for (const j of next) {
      if (ground[j] < level - 0.01) return true
      if (seen.has(j) || ground[j] > level + 0.01) continue
      seen.add(j)
      stack.push(j)
    }
  }
  return false
}

/** A pond, a basin, a wetland, a dry pond: a sheet at its level, that overflows at its outlet. */
function pondStore(grid: ReliefGrid, blocks: Blocks, land: Float32Array, ground: Float32Array, design: PondDesign): WorkStore | null {
  const { ring } = design
  const cells = covered(grid, blocks, ring)
  if (!cells.length) return null
  const level = pondLevel(grid.heights, grid.cols, grid.rows, grid.cell, ring)
  const depth = design.depth ?? 1
  for (const i of cells) ground[i] = level
  const own = new Set(cells)
  // The way out, cut to the level through the berm and until lower ground.
  const cut = (outlet: GridPoint) => {
    const { edge, dx, dy } = outletOf(ring, outlet)
    const inside = -Math.max(blocks.size, grid.cell)
    const farthest = POND_BERM_M + 3 * blocks.size
    const samples = along([{ x: edge.x + dx * inside, y: edge.y + dy * inside }, { x: edge.x + dx * farthest, y: edge.y + dy * farthest }], [inside, farthest], blocks.size / 4)
    for (const [i, reach] of crossed(blocks, samples)) {
      if (own.has(i)) continue
      ground[i] = Math.min(ground[i], level)
      if (reach > POND_BERM_M + grid.cell && land[i] <= level) break
    }
  }
  if (design.spillway) cut(design.spillway)
  // No spillway drawn, or one the water cannot reach: it goes over the lowest shore.
  if (!runsOff(ground, blocks, cells, level)) {
    cut(ring.reduce((lowest, p) => (heightAt(grid.heights, grid.cols, grid.rows, grid.cell, p.x, p.y) < heightAt(grid.heights, grid.cols, grid.rows, grid.cell, lowest.x, lowest.y) ? p : lowest)))
  }
  const capacity = design.capacity ?? ringArea(ring) * depth * 0.5
  return {
    id: design.id, cells, capacity, start: design.filled ? capacity : 0, volume: 0, sheet: true,
    bed: design.filled ? 0 : bedShare(ringArea(ring), cells, blocks),
    ring, floor: level - depth, levelAt: (volume) => level - depth + bowlDepth(volume, capacity, depth),
  }
}

/** Half-moons: a bowl each, with its part of what they hold together. */
function halfMoonStores(grid: ReliefGrid, blocks: Blocks, ground: Float32Array, design: HalfMoonDesign): WorkStore[] {
  const radius = design.radius ?? 1.5
  const depth = design.depth ?? 0.2
  const capacity = (design.capacity ?? design.centres.length * ((Math.PI * radius * radius) / 2) * depth * 0.5) / Math.max(1, design.centres.length)
  return design.centres.flatMap((centre): WorkStore[] => {
    const ring = Array.from({ length: 24 }, (_, k) => ({ x: centre.x + radius * Math.cos((k / 12) * Math.PI), y: centre.y + radius * Math.sin((k / 12) * Math.PI) }))
    const cells = blocks.at(centre.x, centre.y) == null ? [] : covered(grid, blocks, ring)
    if (!cells.length) return []
    const floor = heightAt(grid.heights, grid.cols, grid.rows, grid.cell, centre.x, centre.y) - depth
    channel(ground, blocks, new Map(cells.map((i) => [i, floor])))
    return [{
      id: design.id, cells, capacity, start: 0, volume: 0, bed: bedShare((Math.PI * radius * radius) / 2, cells, blocks),
      ring, floor, levelAt: (volume) => floor + bowlDepth(volume, capacity, depth),
    }]
  })
}

/**
 * A swale, a keyline, a ditch. Its section is half of width × depth, as on
 * its card; its water lies level, up to the lowest point of its berm: what
 * stands under that level, all along the line, is what it really holds.
 */
function trenchStore(grid: ReliefGrid, blocks: Blocks, ground: Float32Array, design: SwaleDesign, taken: ReadonlySet<number>): { store: WorkStore; capacity: number } | null {
  const { points } = design
  if (!points || points.length < 2) return null
  const width = design.width ?? 2
  const depth = design.depth ?? 0.5
  const samples = along(points, points.map((p) => heightAt(grid.heights, grid.cols, grid.rows, grid.cell, p.x, p.y)), blocks.size / 4)
  const all = crossed(blocks, samples)
  const free = new Map([...all].filter(([i]) => !taken.has(i)))
  const levels = free.size ? free : all
  if (!levels.size) return null
  channel(ground, blocks, new Map([...levels].map(([i, level]) => [i, level - depth])))

  const length = samples[samples.length - 1].at
  const section = design.capacity != null && length > 0 ? design.capacity / length : (width * depth) / 2
  // m³ of each stretch for a depth of water in it: a V up to its brim, then upright between the bank and the berm.
  const stretches = samples.slice(1).map((s, k) => ({ bottom: (s.value + samples[k].value) / 2 - depth, length: s.at - samples[k].at }))
  const held = (surface: number) => stretches.reduce((sum, { bottom, length: along }) => {
    const h = (surface - bottom) / depth
    return h <= 0 ? sum : sum + along * section * (h <= 1 ? h * h : 2 * h - 1)
  }, 0)
  const lowest = samples.reduce((least, s) => Math.min(least, s.value), Infinity)
  const highest = samples.reduce((most, s) => Math.max(most, s.value), -Infinity)
  const usable = Math.min(design.capacity ?? Infinity, held(lowest + (design.berm ?? 0.4)))
  const cells = [...levels.keys()]
  const levelAt = (volume: number) => {
    let [low, high] = [lowest - depth, highest + (design.berm ?? 0.4)]
    for (let k = 0; k < 24; k++) {
      const middle = (low + high) / 2
      if (held(middle) < volume) low = middle
      else high = middle
    }
    return high
  }
  return {
    capacity: design.capacity ?? usable,
    store: { id: design.id, cells, capacity: usable, start: 0, volume: 0, bed: bedShare(length * width, cells, blocks), ring: strip(points, width), floor: lowest - depth, levelAt },
  }
}

/** The works on the simulation grid. `footprints`: the designs' cells on the relief (applyDesigns). */
export function rainWorks(grid: ReliefGrid, designs: readonly Design[], footprints: readonly Footprint[]): RainWorks {
  const { heights, cols, rows, cell, factor } = grid
  const blocks = blocksOf(grid)
  const land = downsample(heights, cols, rows, factor).heights
  const out: RainWorks = { cols: blocks.cols, rows: blocks.rows, cellSize: blocks.size, land, ground: land, crest: null, stores: [], pools: [], cells: new Map(), works: [] }
  if (!designs.length) return out

  // On the relief: the soil moved, the structures and the ponds' berms. The rest is held beside it.
  const raised = designs.flatMap((design): Design[] => (design.type === 'swale' || design.type === 'half_moon' ? [] : [design.type === 'pond' ? { ...design, depth: 0 } : design]))
  const dug = digDesigns(heights, cols, rows, cell, raised)
  const ground = downsampleDesigned(heights, dug.flow, cols, rows, factor)
  out.ground = ground
  out.crest = dug.flow === dug.heights ? null : downsampleCrest(dug.crest, dug.seep, cols, rows, factor)

  const taken = new Set<number>()
  const add = (design: Design, stores: WorkStore[], capacity: number) => {
    out.stores.push(...stores)
    if (stores.length) out.works.push({ id: design.id, capacity })
    out.cells.set(design.id, stores.flatMap((store) => store.cells))
    for (const store of stores) for (const i of store.cells) taken.add(i)
  }
  // The ponds first: a swale that ends in one pours into it.
  for (const design of designs) {
    if (design.type !== 'pond' || (design.ring?.length ?? 0) < 3) continue
    const store = pondStore(grid, blocks, land, ground, design)
    if (store) add(design, [store], store.capacity)
  }
  for (const design of designs) {
    if (design.type !== 'half_moon') continue
    const stores = halfMoonStores(grid, blocks, ground, design)
    add(design, stores, design.capacity ?? stores.reduce((sum, store) => sum + store.capacity, 0))
  }
  for (const design of designs) {
    if (design.type !== 'swale') continue
    const trench = trenchStore(grid, blocks, ground, design, taken)
    if (trench) add(design, [trench.store], trench.capacity)
  }
  for (const store of out.stores) store.volume = store.start

  designs.forEach((design, k) => {
    if (out.cells.has(design.id) || !footprints[k]) return
    const cells = [...gathered(grid, blocks, footprints[k].cells).keys()]
    out.cells.set(design.id, cells)
    if (design.type !== 'barrier') return
    const pool = poolOf(out, design, cells)
    out.pools.push(pool)
    out.works.push({ id: design.id, capacity: pool.capacity })
  })
  // Listed in the order they were drawn.
  const order = new Map(designs.map((design, k) => [design.id, k]))
  out.works.sort((a, b) => order.get(a.id)! - order.get(b.id)!)
  return out
}

/** What a structure across the flow holds on the grid, up to the level it spills at. */
function poolOf(works: RainWorks, design: BarrierDesign, cells: number[]): WorkPool {
  const { ground, crest, cols, rows, cellSize } = works
  // A porous structure lets the water through, but holds it up to its crest.
  const wall = crest ? ground.map((z, i) => (crest.crest[i] > z ? crest.crest[i] : z)) : ground
  const { surface, flooded } = spillSurface(wall, cols, rows, cells)
  const wet = flooded.filter((i) => wall[i] < surface)
  return { id: design.id, surface, cells: wet, capacity: wet.reduce((sum, i) => sum + surface - ground[i], 0) * cellSize * cellSize }
}

// ---- What became of the water ------------------------------------------------

/** m³ a work holds now: never more than its capacity. */
export function workWater(works: RainWorks, sim: RainSimulation, id: Id): number {
  let volume = 0
  for (const store of works.stores) if (store.id === id) volume += Math.min(store.volume, store.capacity)
  for (const pool of works.pools) {
    if (pool.id === id) for (const i of pool.cells) volume += Math.min(sim.depth[i], Math.max(0, pool.surface - works.ground[i])) * sim.cellSize * sim.cellSize
  }
  return volume
}

/** The water that was there before the rain and still is (m³): full ponds. */
const older = (store: WaterStore) => Math.min(store.volume, store.start)

/** m³ of this rain still in the cells marked by `domain` (every cell without it), the works' included. */
export function rainKept(sim: RainSimulation, domain: ArrayLike<number> | null = null): number {
  let sum = 0
  for (let i = 0; i < sim.depth.length; i++) if (!domain || domain[i]) sum += sim.depth[i]
  sum *= sim.cellSize * sim.cellSize
  for (const store of sim.stores) {
    const inside = domain ? store.cells.reduce((n, i) => n + (domain[i] ? 1 : 0), 0) / store.cells.length : 1
    sum += (store.volume - older(store)) * inside
  }
  return sum
}

/** What the network beside the relief gathered, holds and gave to the soil (relief/waterNetwork.ts), m³. */
export type NetworkTotals = { collected: number; held: number; soaked: number }
const NO_NETWORK: NetworkTotals = { collected: 0, held: 0, soaked: 0 }

/**
 * Where the rain went (m³): rained = infiltrated + outflow + stored. The
 * water the ponds held before it is in none of them.
 */
export function rainFates(sim: RainSimulation, network: NetworkTotals | null = null) {
  const { collected, held, soaked } = network ?? NO_NETWORK
  return {
    rained: sim.rained - sim.collected + collected,
    infiltrated: sim.infiltrated + soaked,
    outflow: sim.outflow,
    stored: rainKept(sim) + held,
  }
}

export type RainComparison = {
  /** m³ of this rain in the works. */
  held: number
  /** m³ of this rain on the terrain, more than without the works, and what that adds (%): null when there was too little for a share to mean anything. */
  gain: number
  gainPercent: number | null
  /** m³ the soil drank more than without the works. */
  soakedMore: number
}

/** m³ of this rain in the works: ponds, swales, banks, tanks. */
export function worksHeld(works: RainWorks, sim: RainSimulation, network: NetworkTotals | null = null): number {
  const held = works.works.reduce((sum, { id }) => sum + workWater(works, sim, id), 0) - works.stores.reduce((sum, store) => sum + older(store), 0)
  return Math.max(0, held) + (network?.held ?? 0)
}

/** The same rain with and without the works, inside `domain`. */
export function compareRain(works: RainWorks, sim: RainSimulation, base: RainSimulation, domain: ArrayLike<number> | null = null, network: NetworkTotals | null = null): RainComparison {
  const { held: tanks, soaked } = network ?? NO_NETWORK
  const before = rainKept(base, domain)
  const gain = rainKept(sim, domain) + tanks - before
  return { held: worksHeld(works, sim, network), gain, gainPercent: shareOfBase(gain, before), soakedMore: sim.infiltrated + soaked - base.infiltrated }
}

/** A gain in whole percents of what there was, or null when that was next to nothing: +900 % of a puddle says nothing. */
export function shareOfBase(gain: number, base: number): number | null {
  if (base < 1 || Math.abs(gain) > base) return null
  return Math.round((gain / base) * 100) || 0
}

/** The deepest water (m), in the works or running over the ground. */
export function deepestWater(works: RainWorks | null, sim: RainSimulation): number {
  let deepest = 0
  for (let i = 0; i < sim.depth.length; i++) if (sim.depth[i] > deepest) deepest = sim.depth[i]
  for (const store of works?.stores ?? []) if (store.volume > 0) deepest = Math.max(deepest, store.levelAt(store.volume) - store.floor)
  return deepest
}

/** The dug relief seen by the network: where a pipe pours, and what leaves a full work through one. */
export function networkIO(works: RainWorks, sim: RainSimulation, cellAt: (position: number[]) => number | null, infiltration: number): NetworkIO {
  const cellArea = sim.cellSize * sim.cellSize
  return {
    inject(position, volume, to) {
      // Into the work the link leads to, wherever its end was drawn on the bank.
      const store = to == null ? undefined : works.stores.find((one) => one.id === to)
      if (store) {
        for (const i of store.cells) sim.depth[i] += volume / store.cells.length / cellArea
        return
      }
      const i = cellAt(position)
      if (i == null) sim.outflow += volume
      else sim.depth[i] += volume / cellArea
    },
    dug(id) {
      const stores = works.stores.filter((store) => store.id === id)
      if (stores.length) {
        return {
          water: stores.reduce((sum, store) => sum + store.volume, 0),
          capacity: stores.reduce((sum, store) => sum + store.capacity, 0),
          take(volume) {
            let left = volume
            for (const store of stores) {
              const taken = Math.min(left, Math.max(0, store.volume - store.capacity))
              store.volume -= taken
              left -= taken
            }
          },
        }
      }
      const pool = works.pools.find((one) => one.id === id)
      const cells = pool ? works.cells.get(id) : null
      if (!pool || !cells?.length) return null
      const water = cells.reduce((sum, i) => sum + sim.depth[i], 0) * cellArea
      return {
        water, capacity: pool.capacity,
        take(volume) {
          const keep = water > 0 ? Math.max(0, 1 - volume / water) : 0
          for (const i of cells) sim.depth[i] *= keep
        },
      }
    },
    infiltration,
  }
}

/** The water of the works, to draw as sheets: each outline and its level (m). */
export function waterSheets(works: RainWorks): Array<{ ring: GridPoint[]; level: number }> {
  return works.stores.filter((store) => store.volume > store.capacity * 0.01).map((store) => ({ ring: store.ring, level: store.levelAt(store.volume) }))
}

/** The infiltration (mm/h) with the works: a bed that holds its water all year drinks nothing. */
export function soilUnder(works: RainWorks, rate: Float32Array): Float32Array {
  const sealed = works.stores.filter((store) => store.bed === 0)
  if (!sealed.length) return rate
  const out = Float32Array.from(rate)
  for (const store of sealed) for (const i of store.cells) out[i] = 0
  return out
}
