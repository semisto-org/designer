// What a person must be able to rely on when it rains on their works: a swale
// or a pond holds what its card says, whatever the cells of the simulation.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyDesigns, type Design, type GridPoint } from '../../../app/frontend/relief/design.ts'
import { RainSimulation, type RainOptions } from '../../../app/frontend/relief/hydro.ts'
import { compareRain, networkIO, rainFates, rainKept, rainWorks, shareOfBase, soilUnder, waterSheets, workWater } from '../../../app/frontend/relief/rainWorks.ts'
import { WaterNetwork } from '../../../app/frontend/relief/waterNetwork.ts'

const SIDE = 64
const FACTORS = [1, 2, 4]
const land = (f: (c: number, r: number) => number) => Float32Array.from({ length: SIDE * SIDE }, (_, i) => f(i % SIDE, Math.floor(i / SIDE)))
/** Falling 8 % to the south, and falling as much to the south-east. */
const slope = land((_c, r) => 40 - r * 0.08)
const diagonalSlope = land((c, r) => 40 - (c + r) * 0.08 * Math.SQRT1_2)

/** A swale's capacity as on its card: half its section × its length. */
const swale = (points: GridPoint[], width = 1.2, depth = 0.4): Design & { capacity: number } => ({
  id: 'swale', type: 'swale', points, width, depth, berm: 0.4,
  capacity: (points.slice(1).reduce((sum, p, k) => sum + Math.hypot(p.x - points[k].x, p.y - points[k].y), 0) * width * depth) / 2,
})
const disc = (x: number, y: number, radius: number) => Array.from({ length: 24 }, (_, k) => ({ x: x + radius * Math.cos((k * Math.PI) / 12), y: y + radius * Math.sin((k * Math.PI) / 12) }))
const pond = (x: number, y: number, radius: number, more: object = {}): Design & { capacity: number } => {
  const area = 12 * radius * radius * Math.sin(Math.PI / 12)
  return { id: 'pond', type: 'pond', ring: disc(x, y, radius), depth: 1.2, berm: 0.3, capacity: area * 1.2 * 0.5, filled: true, ...more }
}
const onContour = swale([{ x: 12.3, y: 40.4 }, { x: 52.6, y: 40.4 }])
const onDiagonal = swale([{ x: 48.2, y: 24.3 }, { x: 20.1, y: 52.4 }])

/** The rain on a land with works; the bare land beside it runs only when compared. */
function rainOn(heights: Float32Array, designs: Design[], factor: number, options: Partial<RainOptions> = {}, compared = false) {
  const grid = { heights, cols: SIDE, rows: SIDE, cell: 1, factor }
  const works = rainWorks(grid, designs, applyDesigns(heights, SIDE, SIDE, 1, designs).footprints)
  const rain: Partial<RainOptions> = { intensity: 30, infiltration: 0, duration: 60, ...options }
  const bare = new Float32Array(works.ground.length).fill(rain.infiltration!)
  const sim = new RainSimulation(works.ground, works.cols, works.rows, works.cellSize, { ...rain, infiltrationMap: soilUnder(works, bare), crestMap: works.crest?.crest ?? null, seepMap: works.crest?.seep ?? null }, works.stores)
  const base = new RainSimulation(works.land, works.cols, works.rows, works.cellSize, { ...rain, infiltrationMap: bare })
  const dt = Math.min(1, 0.25 * works.cellSize)
  const run = (minutes: number, each?: () => void) => {
    while (sim.time < minutes * 60) { sim.step(dt); if (compared) base.step(dt); each?.() }
  }
  return { works, sim, base, run }
}
const near = (value: number, wanted: number, share: number, message: string) => assert.ok(Math.abs(value - wanted) <= share * wanted, `${message}: ${value.toFixed(2)} for ${wanted.toFixed(2)}`)

/** Half an hour is enough to fill these works, and keeps the finest cells quick to run. */
const STORM = { duration: 30 }

for (const factor of FACTORS) {
  for (const [name, heights, design] of [['on a contour', slope, onContour], ['on a contour across the grid', diagonalSlope, onDiagonal]] as const) {
    test(`a swale ${name} holds what its card says, then lets the rest by (cells × ${factor})`, () => {
      const { works, sim, run } = rainOn(heights, [design], factor, STORM)
      assert.equal(works.works[0].capacity, design.capacity)
      let most = 0
      run(30, () => { most = Math.max(most, workWater(works, sim, 'swale')) })
      near(workWater(works, sim, 'swale'), design.capacity, 0.01, 'full at the end of the storm')
      assert.ok(most <= design.capacity + 1e-6, `never more than full: ${most}`)
      // Once the slope has drained, all that is left on it is in the swale: nothing hides on the grid.
      run(65)
      near(rainKept(sim), design.capacity, 0.05, 'left on the slope later')
    })
  }

  test(`a pond on a slope starts full, stays full, and overflows (cells × ${factor})`, () => {
    const design = pond(32, 32, 6)
    const { works, sim, run } = rainOn(slope, [design], factor, STORM)
    assert.ok(Math.abs(workWater(works, sim, 'pond') - design.capacity) < 1e-6, 'full before the rain')
    let [least, most] = [Infinity, 0]
    run(30, () => { const water = workWater(works, sim, 'pond'); least = Math.min(least, water); most = Math.max(most, water) })
    near(least, design.capacity, 1e-6, 'never lower')
    near(most, design.capacity, 1e-6, 'never higher')
    run(65)
    assert.ok(rainKept(sim) < design.capacity * 0.03, `the rain went over it: ${rainKept(sim)} m³ kept`)
  })

  test(`the balance closes with a pond, a swale and a check dam (cells × ${factor})`, () => {
    const dam: Design = { id: 'dam', type: 'barrier', points: [{ x: 40, y: 54 }, { x: 58, y: 54 }], height: 0.4, width: 0.8, level: true, seep: 0.05, pool: 30 }
    const { sim, run } = rainOn(slope, [pond(20, 52, 5), onContour, dam], factor, { ...STORM, infiltration: 12 })
    const start = sim.stored()
    run(45)
    const { rained, infiltrated, outflow, stored } = rainFates(sim)
    assert.ok(start > 46 && infiltrated > 0 && outflow > 0 && stored > 0)
    assert.ok(Math.abs(rained - infiltrated - outflow - stored) < rained * 1e-3, `rained ${rained}, found ${infiltrated + outflow + stored}`)
    assert.ok(Math.abs(rained + start - sim.infiltrated - sim.outflow - sim.stored()) < rained * 1e-3)
  })
}

test('without rain nothing moves: a pond keeps its water, and none of it is a gain or a loss', () => {
  const design = pond(32, 32, 6)
  const { works, sim, base, run } = rainOn(slope, [design], 2, { intensity: 0, infiltration: 12 }, true)
  run(60)
  assert.ok(Math.abs(workWater(works, sim, 'pond') - design.capacity) < 1e-6)
  assert.equal(sim.outflow, 0)
  assert.deepEqual(compareRain(works, sim, base), { held: 0, gain: 0, gainPercent: null, soakedMore: 0 })
})

test('what the works add is the rain they hold', () => {
  const { works, sim, base, run } = rainOn(slope, [pond(20, 52, 5), onContour], 2, {}, true)
  run(150)
  const { held, gain, gainPercent } = compareRain(works, sim, base)
  near(held, onContour.capacity, 0.01, 'held, without the water the pond had')
  near(gain, onContour.capacity, 0.06, 'gained on the bare slope')
  assert.equal(gainPercent, null, 'next to nothing was left without them')
})

test('a gain has a percentage only when there was something to compare it with', () => {
  assert.equal(shareOfBase(5, 50), 10)
  assert.equal(shareOfBase(-5, 50), -10)
  assert.equal(shareOfBase(-54, 6), null)
  assert.equal(shareOfBase(14, 3), null)
  assert.equal(shareOfBase(0.2, 0.4), null)
  assert.ok(Object.is(shareOfBase(-0.0001, 50), 0), 'no « −0 % »')
})

test('a trench down the slope holds water at its low end only, and says so', () => {
  const design = swale([{ x: 32, y: 12 }, { x: 32, y: 52 }], 1, 0.4)
  const { works, sim, run } = rainOn(slope, [design], 2)
  run(60)
  const water = workWater(works, sim, 'swale')
  assert.equal(works.works[0].capacity, design.capacity)
  assert.ok(water > 0.5 && water < design.capacity * 0.4, `${water} of ${design.capacity}`)
})

test('a keyline falling 1 % leads what it cannot hold to its low end', () => {
  // 40 m along the slope, falling 1 %.
  const keyline = { ...swale([{ x: 12, y: 32 }, { x: 52, y: 37 }], 1, 0.3), berm: 0.2 }
  const below = (sim: RainSimulation, from: number, to: number) => {
    let sum = 0
    for (let c = from / 2; c < to / 2; c++) sum += sim.fluxB[22 * sim.cols + c]
    return sum
  }
  const { sim, base, run } = rainOn(slope, [keyline], 2, {}, true)
  run(55)
  assert.ok(below(sim, 12, 32) < below(base, 12, 32) * 0.75, `less under its high half: ${below(sim, 12, 32)} vs ${below(base, 12, 32)}`)
  assert.ok(below(sim, 44, 60) > below(base, 44, 60) * 1.2, `more under its low end: ${below(sim, 44, 60)} vs ${below(base, 44, 60)}`)
})

for (const factor of FACTORS) {
  test(`a pond spills at its spillway (cells × ${factor})`, () => {
    // On flat ground falling a hair to the south, the spillway is cut to the east.
    const flat = land((_c, r) => 40 - r * 0.004)
    const { works, sim, run } = rainOn(flat, [pond(32, 32, 6, { spillway: { x: 38.2, y: 32 }, spillwayWidth: 1 })], factor, { intensity: 60 })
    run(30)
    const size = works.cellSize
    const at = (x: number, y: number) => Math.floor(y / size) * works.cols + Math.floor(x / size)
    const water = (x: number, y: number) => works.ground[at(x, y)]
    const level = works.stores[0].levelAt(works.stores[0].capacity)
    assert.ok(water(39.5, 32.5) <= level + 1e-4, 'the berm is cut at the spillway')
    assert.ok(factor === 4 || water(24.5, 32.5) > level + 0.2, 'and stands across from it')
    assert.ok(Math.abs(workWater(works, sim, 'pond') - works.stores[0].capacity) < 1e-6)
    assert.ok(sim.depth[at(32, 32)] < 0.05, `no water piles up over a full pond: ${sim.depth[at(32, 32)]} m`)
  })
}

test('a swale drinks its water after the rain, a pond never', () => {
  const { works, sim, base, run } = rainOn(slope, [pond(20, 52, 5), onContour], 2, { infiltration: 12 }, true)
  run(60)
  const [before, full] = [workWater(works, sim, 'swale'), workWater(works, sim, 'pond')]
  const soaked = sim.infiltrated - base.infiltrated
  run(120)
  // 12 mm/h through a bed of 40 × 1.2 m: about 0.6 m³ an hour.
  near(before - workWater(works, sim, 'swale'), 0.58, 0.15, 'drunk in an hour')
  assert.ok(sim.infiltrated - base.infiltrated > soaked + 0.5)
  assert.equal(workWater(works, sim, 'pond'), full)
})

test('half-moons fill each on its own', () => {
  const design: Design = { id: 'moons', type: 'half_moon', centres: [20, 30, 40].map((x) => ({ x: x + 0.3, y: 38.2 })), radius: 1.5, depth: 0.2, capacity: 1.06 }
  for (const factor of FACTORS) {
    const { works, sim, run } = rainOn(slope, [design], factor, STORM)
    assert.equal(works.stores.length, 3)
    run(30)
    near(workWater(works, sim, 'moons'), 1.06, 0.01, `full (cells × ${factor})`)
  }
})

test('the water of a work is drawn at its level: a swale fills from its bottom to its brim', () => {
  const { works, sim, run } = rainOn(slope, [pond(20, 52, 5), onContour], 2)
  assert.equal(waterSheets(works).length, 1, 'only the pond before the rain')
  const levels: number[] = []
  for (const minute of [2, 5, 60]) {
    run(minute)
    levels.push(waterSheets(works)[1].level)
  }
  const ground = 40 - 40.4 * 0.08
  assert.ok(levels[0] > ground - 0.4 && levels[0] < levels[1] && levels[1] <= levels[2], levels.join(' '))
  assert.ok(Math.abs(levels[2] - ground) < 0.01, `brim ${levels[2]} vs ${ground}`)
  assert.ok(Math.abs(waterSheets(works)[0].level - (40 - 57 * 0.08)) < 0.01, 'the pond at the lowest ground of its shore')
  assert.ok(sim.time > 0)
})

test('roofs, tanks and pipes: the same rain is counted once, and the balance closes', () => {
  // Positions in grid metres stand for degrees here: only the links matter.
  const roof = { geometry: { type: 'Polygon' as const, coordinates: [[[4.8, 50.4], [4.80014, 50.4], [4.80014, 50.40009], [4.8, 50.40009], [4.8, 50.4]]] }, properties: { id: 1, kind: 'building', layer: 'existing' } }
  const pipe = (id: number, from: number | string, to: number | string | null, end = [4.802, 50.401]) => ({ geometry: { type: 'LineString' as const, coordinates: [[4.8, 50.4], end] }, properties: { id, kind: 'overflow_pipe', layer: 'water', from_id: from, to_id: to } })
  const tank = { geometry: { type: 'Point' as const, coordinates: [4.801, 50.4] }, properties: { id: 10, kind: 'water_tank', layer: 'water', capacity_l: 1000 } }
  const soakaway = { geometry: { type: 'Point' as const, coordinates: [4.801, 50.4] }, properties: { id: 12, kind: 'soakaway', layer: 'water', diameter_m: 1, depth_m: 1 } }
  // Roof → tank → swale; pond → soakaway → off the grid.
  const network = new WaterNetwork([roof, tank, soakaway, pipe(20, 1, 10), pipe(21, 10, 'swale'), pipe(22, 'pond', 12), pipe(23, 12, null)])
  const { works, sim, base } = rainOn(slope, [pond(20, 52, 5), onContour], 2, { infiltration: 5 })
  const roofCells = Array.from({ length: 25 }, (_, k) => (4 + Math.floor(k / 5)) * works.cols + 4 + (k % 5))
  sim.setOptions({ rainMap: network.rainShares(sim.depth.length, 4, () => roofCells) })
  for (const store of works.stores) store.piped = network.drains(store.id)
  const io = networkIO(works, sim, () => null, 5 / 1000 / 3600)
  let [seen, most] = [0, 0]
  while (sim.time < 90 * 60) {
    for (let k = 0; k < 8; k++) { sim.step(0.5); base.step(0.5) }
    network.step((sim.rained - seen) / (sim.depth.length * 4), 4, io)
    seen = sim.rained
    most = Math.max(most, workWater(works, sim, 'pond'))
  }
  const fates = rainFates(sim, network)
  assert.ok(network.stores.get(10)!.volume === 1 && network.soaked > 0 && network.collected > 2)
  assert.ok(Math.abs(fates.rained - base.rained) < base.rained * 1e-3, `the roof's rain is not counted twice: ${fates.rained} vs ${base.rained}`)
  assert.ok(Math.abs(fates.rained - fates.infiltrated - fates.outflow - fates.stored) < fates.rained * 1e-3, JSON.stringify(fates))
  assert.ok(most <= pond(20, 52, 5).capacity + 1e-6, 'the pond passes its overflow on through its pipe')
  assert.ok(Math.abs(works.stores[0].volume - works.stores[0].capacity) < 0.01, 'and keeps its water')
})
