import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toLngLat, type GridMeta } from '../../../app/frontend/relief/grid.ts'
import { buildingNear, hedgeLine, hedgeState, houseState, lengthM, marksOf, measuredOn, shadedShare, shadowLength, treeState, wallsState } from '../../../app/frontend/relief/start/marks.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

const COLS = 60
const ROWS = 60
const meta: GridMeta = { west: 552_300, north: 6_502_500, step: 1.565, cols: COLS, rows: ROWS, cellSizeM: 1 }

/** Level ground with a round crown (x, y, half width, height) and a hedge along x = 45. */
function canopy() {
  const ground = new Float32Array(COLS * ROWS).fill(200)
  const surface = Float32Array.from(ground, (z, i) => {
    const [x, y] = [i % COLS, Math.floor(i / COLS)]
    const away = Math.hypot(x - 20, y - 25)
    if (away < 6) return z + 13 * Math.sqrt(1 - (away / 6) ** 2) + 0.2
    return x >= 44 && x <= 46 && y > 5 && y < 40 ? z + 3 : z
  })
  return { meta, ground, surface }
}

let id = 0
const feature = (state: ReturnType<typeof treeState>, more: Record<string, unknown> = {}): MapFeature => ({
  type: 'Feature', geometry: state.geometry,
  properties: { ...state.properties, ...more, id: ++id, layer: state.layer, kind: state.kind, name: state.name, notes: null, status: 'active', variantId: null, style: {}, tags: [], lockVersion: 0 },
}) as unknown as MapFeature
const at = (x: number, y: number) => ({ x, y })

test('a tall tree is written where its crown stands, with what the relief measured', () => {
  const state = treeState(meta, at(18, 25), { at: at(20, 25), heightM: 13, crownM: 12 })
  assert.deepEqual(state.geometry, { type: 'Point', coordinates: toLngLat(meta, at(20, 25)) })
  assert.equal(state.properties.height_m, 13)
  // Nothing measured, nothing said.
  assert.ok(!('height_m' in treeState(meta, at(18, 25), null).properties))
  assert.ok(!('height_m' in hedgeState(meta, [at(0, 0), at(9, 0)], null).properties))
})

test('the house is the one lived in, its height left to the relief', () => {
  const walls = wallsState(meta, [at(0, 0), at(12, 0), at(12, 8), at(0, 8)], 'Maison')
  assert.equal(walls.geometry.type, 'Polygon')
  assert.deepEqual(walls.properties, { dwelling: true })
  const barn = feature(houseState([[[4, 50], [4.1, 50], [4.1, 50.1], [4, 50]]], 'Grange'), { dwelling: false })
  const home = feature(walls)
  const hedge = feature(hedgeState(meta, [at(0, 0), at(3, 4)], null))
  const marks = marksOf([home, barn, hedge])
  assert.equal(marks.house, home)
  assert.equal(marks.hedge, hedge)
  assert.equal(marks.tree, null)
  assert.equal(Math.round(lengthM(hedgeLine(meta, hedge))), 5)
})

test('set down before the finer relief, a tree and a hedge get the height it measures', () => {
  const tree = feature(treeState(meta, at(21, 24), null))
  // What the server answers for a hedge without a height: the usual one, no one's.
  const hedge = feature(hedgeState(meta, [at(45, 10), at(45, 35)], null), { height_m: 2 })
  const told = feature(hedgeState(meta, [at(45, 10), at(45, 35)], 1.5))
  const other = feature(treeState(meta, at(21, 24), null))
  const changes = measuredOn(canopy(), [tree, hedge, told, other], new Set([tree, hedge, told].map((f) => f.properties.id)))
  const heights = new Map(changes.map((change) => [change.id, change.is === 'edited' ? change.to['properties.height_m']?.[0] : null]))
  assert.deepEqual([...heights.keys()], [tree.properties.id, hedge.properties.id])
  assert.ok(Math.abs(Number(heights.get(tree.properties.id)) - 13) <= 0.5)
  assert.equal(heights.get(hedge.properties.id), 3)
  // On bare ground there is nothing to say.
  assert.deepEqual(measuredOn(canopy(), [feature(treeState(meta, at(5, 55), null))], new Set([id])), [])
})

test('the building a finger means may be a little beside it', () => {
  const ring = [at(10, 10), at(20, 10), at(20, 18), at(10, 18), at(10, 10)].map((p) => toLngLat(meta, p))
  const house = { rings: [ring] } as never
  assert.equal(buildingNear([house], meta, at(15, 14), 4), house)
  assert.equal(buildingNear([house], meta, at(22, 14), 4), house)
  assert.equal(buildingNear([house], meta, at(30, 14), 4), null)
  assert.equal(buildingNear([{ rings: [ring], planned: true } as never], meta, at(15, 14), 4), null)
})

test('the shade is counted on the land alone, and grows as the sun goes down', () => {
  assert.equal(shadedShare([1, 0, 0, 0], [1, 1, 0, 0]), 0.5)
  assert.equal(shadedShare([1], [0]), null)
  assert.equal(Math.round(shadowLength(13, (16.2 * Math.PI) / 180)), 45)
  // Under the horizon it does not run away.
  assert.ok(Number.isFinite(shadowLength(13, -0.1)))
})
