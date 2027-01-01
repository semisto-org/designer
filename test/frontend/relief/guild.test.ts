import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { guildAround, rolesOf, ROLES } from '../../../app/frontend/relief/guild/guild.ts'
import { scenePlants, type GrowingPatchData, type GrowingPlantData, type GrowingPlantsData, type GrowthInputs } from '../../../app/frontend/relief/growth.ts'
import { toLngLat, type GridMeta } from '../../../app/frontend/relief/grid.ts'

const meta: GridMeta = { west: 552_000, north: 6_500_000, step: 1.57, cellSizeM: 1, cols: 200, rows: 200 } as GridMeta
const APPLE = { speciesId: 1, name: 'Pommier', strata: 'sub_canopy', heightM: 5, spreadM: 5, maturityYears: 12 }
const GOUMI = { speciesId: 2, name: 'Goumi', strata: 'shrub', heightM: 2.5, spreadM: 2.5, maturityYears: 6 }
const CURRANT = { speciesId: 3, name: 'Cassissier', strata: 'shrub', heightM: 1.5, spreadM: 1.5, maturityYears: 4 }
const COMFREY = { speciesId: 4, name: 'Consoude', strata: 'herbaceous', heightM: 1, spreadM: 0.8, maturityYears: 2 }
const STRAWBERRY = { speciesId: 5, name: 'Fraisier', strata: 'ground_cover', heightM: 0.2, spreadM: 0.3, maturityYears: 2 }
const KIWI = { speciesId: 6, name: 'Kiwaï', strata: 'vine', heightM: 5, spreadM: 3, maturityYears: 6 }
const fixes = (id: number) => id === 2

const inputs = (of: object): GrowthInputs => ({ varietyId: null, latinName: null, foliage: null, plantType: null, indicative: false, ...of }) as GrowthInputs
let last = 0
const plant = (of: object, x: number, y: number, more: Partial<GrowingPlantData> = {}): GrowingPlantData => {
  const [lng, lat] = toLngLat(meta, { x, y })
  return { ...inputs(of), id: ++last, training: null, graft: null, lng, lat, number: null, ownName: null, plantedOn: null, ...more }
}
const square = (x: number, y: number, side: number) => [[x, y], [x + side, y], [x + side, y + side], [x, y + side], [x, y]].map(([a, b]) => toLngLat(meta, { x: a, y: b }))
const patch = (of: object, x: number, y: number, side: number, quantity: number): GrowingPatchData => ({ id: ++last, name: null, ring: square(x, y, side), lines: [{ ...inputs(of), quantity, shown: quantity }] })
const read = (plants: GrowingPlantData[], patches: GrowingPatchData[] = [], at = { x: 50, y: 50 }) => {
  const data: GrowingPlantsData = { today: '2026-12-31', origin: '2026-12-31', plants, patches }
  return guildAround(at, meta, data, scenePlants(meta, data), fixes, 0)
}

test('a species holds the layer of its sheet, and feeds the soil only when its sheet says so', () => {
  assert.deepEqual(rolesOf('sub_canopy', false), ['tree'])
  assert.deepEqual(rolesOf('shrub', false), ['shrub'])
  // A nitrogen-fixing shrub leaves the place of the fruit shrubs free.
  assert.deepEqual(rolesOf('shrub', true), ['nitrogen'])
  assert.deepEqual(rolesOf('ground_cover', true), ['nitrogen', 'ground'])
  // A root layer names no place of the guild: none is made up.
  assert.deepEqual(rolesOf('root', false), [])
})

test('an apple alone: five layers are missing, the soil under it stays bare all along', () => {
  const guild = read([plant(APPLE, 50, 50)])!
  assert.deepEqual(guild.missing, ['nitrogen', 'shrub', 'herb', 'ground', 'climber'])
  assert.ok(Math.abs(guild.soil.areaM2 - Math.PI * 2.5 ** 2) < 1, `the ground under its grown crown (${guild.soil.areaM2})`)
  assert.ok(guild.soil.bare.every((share) => share === 1), 'a crown three metres up keeps no weed away')
  assert.equal(guild.soil.closes, null)
  assert.equal(guild.layers.tree!.height.length, 31)
  assert.ok(guild.layers.tree!.height[0] < guild.layers.tree!.height[15])
})

test('a whole edge: every layer is there, the soil closes, and the year it does is said', () => {
  const guild = read([plant(APPLE, 50, 50), plant(GOUMI, 53.5, 50), plant(CURRANT, 50, 52.6), plant(COMFREY, 48.4, 50.6), plant(KIWI, 57, 47)], [patch(STRAWBERRY, 47, 47, 7, 540)])!
  assert.deepEqual(guild.missing, [])
  assert.equal(guild.ids.length, 6)
  const { bare, closes } = guild.soil
  assert.ok(bare[0] > 0.6, `newly planted (${bare[0]})`)
  assert.ok(closes != null && closes >= 1 && closes <= 8, `closes in year ${closes}`)
  assert.ok(bare[closes!] <= 0.1 && bare[closes! - 1] > 0.1)
  for (let year = 1; year < 31; year++) assert.ok(bare[year] <= bare[year - 1] + 1e-9, 'nothing dies here: it only closes')
  assert.equal(guild.layers.ground!.named[0].count, 540)
})

test('what stood there before, what an AI proposes and another guild further off are not of it', () => {
  const guild = read([plant(APPLE, 50, 50), plant({ ...APPLE, name: 'Noyer' }, 53, 50, { existing: true }), plant(GOUMI, 47, 50, { draft: true }), plant(APPLE, 62, 50)])!
  assert.equal(guild.members.length, 1)
  assert.equal(guild.layers.nitrogen, undefined)
  // Crowns that nearly touch hold together, from one to the next.
  assert.equal(read([plant(APPLE, 50, 50), plant(APPLE, 56, 50), plant(APPLE, 62, 50)])!.members.length, 3)
})

test('a climber on its shed belongs to the edge a few steps away', () => {
  const guild = read([plant(APPLE, 50, 50), plant(KIWI, 58, 50)])!
  assert.ok(guild.layers.climber)
  assert.ok(Math.abs(guild.soil.areaM2 - Math.PI * 2.5 ** 2) < 1, 'up its wall it takes no ground')
})

test('a climber belongs to the edge it was offered for, and does not bring in all that grows around its pergola', () => {
  const [apple, kiwi, other] = [plant(APPLE, 50, 50), plant(KIWI, 63, 50), plant(APPLE, 72, 50)]
  assert.equal(read([apple, kiwi, other])!.members.length, 2)
  // Taken from the climber itself: the nearest edge, not both.
  assert.deepEqual(read([apple, kiwi, other], [], { x: 64, y: 50 })!.ids, [kiwi.id, other.id])
})

test('a carpet at the density of its layer closes once it is grown; half as many plants close half of it', () => {
  const whole = read([], [patch(STRAWBERRY, 47, 47, 6, 216)])!
  assert.equal(whole.soil.closes, 2)
  const half = read([], [patch(STRAWBERRY, 47, 47, 6, 108)])!
  assert.ok(Math.abs(half.soil.bare[15] - 0.5) < 0.02)
  assert.equal(half.soil.closes, null)
})

test('a support plant cut out opens the soil again', () => {
  const { bare } = read([plant(GOUMI, 50, 50, { support: true, supportUntil: 8 })])!.soil
  assert.ok(bare[7] < 0.2 && bare[9] === 1)
})

test('nothing of the project near the spot: no guild', () => {
  assert.equal(read([]), null)
  assert.equal(read([plant(APPLE, 80, 50)]), null)
  assert.equal(read([plant({ ...APPLE }, 50, 50, { existing: true })]), null)
})

test('a large edge is read well within an image', () => {
  const plants = Array.from({ length: 180 }, (_, i) => plant([APPLE, GOUMI, CURRANT, COMFREY][i % 4], 40 + (i % 20) * 1.1, 45 + Math.floor(i / 20) * 1.2))
  const patches = [patch(STRAWBERRY, 40, 45, 12, 1500), patch(COMFREY, 52, 45, 9, 160)]
  const data: GrowingPlantsData = { today: '2026-12-31', origin: '2026-12-31', plants, patches }
  const scene = scenePlants(meta, data)
  assert.ok(scene.length > 1500)
  const times = Array.from({ length: 40 }, () => { const from = performance.now(); guildAround({ x: 50, y: 50 }, meta, data, scene, fixes, 0); return performance.now() - from })
  // The best of many: the first ones compile, the others wait for whatever else this machine is doing.
  assert.ok(Math.min(...times) < 16, `${Math.min(...times).toFixed(1)} ms`)
  assert.equal(ROLES.length, 6)
})

// The same guilds are read by Ruby for the MCP (Guild, test/models/guild_test.rb).
test('the cases shared with the server still read the same', async () => {
  const { readCase } = await import('../../../script/guild_cases.ts')
  const cases = JSON.parse(readFileSync(new URL('../../fixtures/files/guild_cases.json', import.meta.url), 'utf8'))
  for (const one of cases) assert.deepEqual(readCase(one), one.expected, `${one.name}: run node --experimental-strip-types script/guild_cases.ts, then change Guild too`)
})
