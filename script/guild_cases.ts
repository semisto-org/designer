// Writes test/fixtures/files/guild_cases.json: guilds as the 3D reads them
// (relief/guild/guild.ts), for Ruby's Guild to be checked against (test/models/guild_test.rb).
// Run: node --experimental-strip-types script/guild_cases.ts
import { writeFileSync } from 'node:fs'
import { guildAround } from '../app/frontend/relief/guild/guild.ts'
import { toLngLat, type GridMeta } from '../app/frontend/relief/grid.ts'
import { scenePlants, type GrowingPlantsData } from '../app/frontend/relief/growth.ts'

const meta = { west: 552_000, north: 6_500_000, step: 1.57, cellSizeM: 1, cols: 200, rows: 200 } as GridMeta
const TODAY = '2026-12-31'
const kinds: Record<string, object> = {
  apple: { speciesId: 1, name: 'Pommier', strata: 'sub_canopy', heightM: 5, spreadM: 5, maturityYears: 12 },
  goumi: { speciesId: 2, name: 'Goumi', strata: 'shrub', heightM: 2.5, spreadM: 2.5, maturityYears: 6 },
  currant: { speciesId: 3, name: 'Cassissier', strata: 'shrub', heightM: 1.5, spreadM: 1.5, maturityYears: 4 },
  comfrey: { speciesId: 4, name: 'Consoude', strata: 'herbaceous', heightM: 1, spreadM: 0.8, maturityYears: 2 },
  strawberry: { speciesId: 5, name: 'Fraisier', strata: 'ground_cover', heightM: 0.2, spreadM: 0.3, maturityYears: 2 },
  kiwi: { speciesId: 6, name: 'Kiwaï', strata: 'vine', heightM: 5, spreadM: 3, maturityYears: 6 },
}
const FEEDS = [2]
let last = 0
const at = (x: number, y: number) => toLngLat(meta, { x, y })
const plant = (of: string, x: number, y: number, more = {}) => ({ ...kinds[of], id: ++last, varietyId: null, plantType: null, training: null, graft: null, lng: at(x, y)[0], lat: at(x, y)[1], plantedOn: null, ...more })
const patch = (of: string, x: number, y: number, side: number, quantity: number) => ({
  id: ++last, name: null, ring: [[0, 0], [side, 0], [side, side], [0, side], [0, 0]].map(([dx, dy]) => at(x + dx, y + dy)), lines: [{ ...kinds[of], varietyId: null, plantType: null, quantity, shown: quantity }],
})
const cases: Record<string, { plants: object[]; patches: object[]; spot?: [number, number] }> = {
  'an apple alone': { plants: [plant('apple', 50, 50)], patches: [] },
  'a whole guild': { plants: [plant('apple', 50, 50), plant('goumi', 53.5, 50), plant('currant', 50, 52.6), plant('comfrey', 48.4, 50.6), plant('kiwi', 57, 47)], patches: [patch('strawberry', 47, 47, 7, 294)] },
  'too far, not there yet, or there before': { plants: [plant('apple', 50, 50), plant('apple', 62, 50), plant('goumi', 47, 50, { draft: true }), plant('apple', 53, 50, { existing: true })], patches: [] },
  'from the pergola': { plants: [plant('apple', 50, 50), plant('kiwi', 63, 50), plant('apple', 72, 50)], patches: [], spot: [63, 50] },
  'half a carpet, and a shrub in it': { plants: [plant('currant', 50, 50)], patches: [patch('strawberry', 47, 47, 6, 108)] },
}

export function readCase({ growing, spot }: { growing: unknown; spot: [number, number] }) {
  const data = growing as GrowingPlantsData
  const guild = guildAround({ x: spot[0], y: spot[1] }, meta, data, scenePlants(meta, data), (id) => FEEDS.includes(id), 0)!
  return { ids: [...guild.ids].sort((a, b) => a - b), missing: guild.missing, bare: Object.fromEntries([0, 5, 15, 30].map((year) => [year, Math.round(guild.soil.bare[year] * 1000) / 1000])) }
}

const written = Object.entries(cases).map(([name, { plants, patches, spot = [50, 50] }]) => {
  const growing = { today: TODAY, origin: TODAY, plants, patches }
  return { name, spot, point: at(...spot), feeds: FEEDS, growing, expected: readCase({ growing, spot }) }
})
if (process.argv[1]?.endsWith('guild_cases.ts')) {
  writeFileSync(new URL('../test/fixtures/files/guild_cases.json', import.meta.url), `${JSON.stringify(written, null, 1)}\n`)
  console.log(written.map(({ name, expected }) => `${name}: ${JSON.stringify(expected)}`).join('\n'))
}
