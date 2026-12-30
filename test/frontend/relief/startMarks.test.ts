import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toLngLat, type GridMeta } from '../../../app/frontend/relief/grid.ts'
import { awaiting, buildingNear, hedgeLine, hedgeState, houseState, lengthM, marksOf, measuredOn, shadedShare, shadowReach, treeState, wallsState } from '../../../app/frontend/relief/start/marks.ts'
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

test('set down before the finer relief, a tree and a hedge say that they wait, and get the height it measures', () => {
  // What the server answers for a tree without a crown, a hedge without a height: the usual ones, no one's.
  const tree = feature(treeState(meta, at(21, 24), null, true), { crown_diameter_m: 6 })
  const hedge = feature(hedgeState(meta, [at(45, 10), at(45, 35)], null, true), { height_m: 2 })
  const typed = feature(treeState(meta, at(21, 24), null, true), { height_m: 9 })
  const wide = feature(treeState(meta, at(21, 24), null, true), { crown_diameter_m: 9 })
  const bare = feature(treeState(meta, at(5, 55), null, true))
  // Set down on a relief that shows trees: whatever it said, nothing waits.
  const told = feature(hedgeState(meta, [at(45, 10), at(45, 35)], 1.5, false))
  const seen = feature(treeState(meta, at(20, 25), { at: at(20, 25), heightM: 13, crownM: 12 }, true))
  const all = [tree, hedge, typed, wide, bare, told, seen]
  assert.deepEqual(awaiting(all, () => false), [tree, hedge, typed, wide, bare])
  assert.deepEqual(awaiting(all, (one) => one === tree.properties.id), [hedge, typed, wide, bare], 'what is on its way to the map goes first')
  assert.deepEqual(awaiting([feature(treeState(meta, at(1, 1), null, true), {})].map((f) => ({ ...f, properties: { ...f.properties, id: -4 } })), () => false), [], 'the map does not know it yet')

  const after = new Map(measuredOn(canopy(), awaiting(all, () => false)).map((change) => [change.id, change.to]))
  const said = (f: MapFeature, key: string) => after.get(f.properties.id)?.[`properties.${key}`]
  for (const f of [tree, hedge, typed, wide, bare]) assert.deepEqual(said(f, 'height_awaited'), [], 'it waits no more, whatever was seen')
  assert.ok(Math.abs(Number(said(tree, 'height_m')?.[0]) - 13) <= 0.5)
  assert.ok(Math.abs(Number(said(tree, 'crown_diameter_m')?.[0]) - 12) <= 1)
  assert.deepEqual(said(hedge, 'height_m'), [3])
  assert.equal(said(typed, 'height_m'), undefined, 'a height someone wrote stays')
  assert.equal(said(wide, 'crown_diameter_m'), undefined, 'the width of a crown too')
  assert.ok(Number(said(wide, 'height_m')?.[0]) > 12)
  assert.equal(said(bare, 'height_m'), undefined, 'on bare ground there is nothing to say')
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
})

test('a tall tree throws its shadow on the land as it is, not on a level floor', () => {
  const noon = { azimuth: Math.PI, altitude: (16.2 * Math.PI) / 180 }
  const at = { x: 30, y: 55 }
  const land = (north: number) => ({ meta, ground: Float32Array.from({ length: COLS * ROWS }, (_, i) => 200 + (55 - Math.floor(i / COLS)) * north) })
  const reach = (north: number, height = 13) => Math.round(shadowReach(land(north), at, height, noon)!)
  assert.equal(reach(0), 45)
  // The land rises 5 cm a metre behind it; then it falls as much.
  assert.equal(reach(0.05), 38)
  assert.equal(reach(-0.05, 9), 37)
  // In the evening sun it goes east.
  const evening = { azimuth: (3 * Math.PI) / 2, altitude: Math.PI / 4 }
  const step = { meta, ground: Float32Array.from({ length: COLS * ROWS }, (_, i) => (i % COLS >= 36 ? 203 : 200)) }
  assert.ok(Math.abs(shadowReach(step, at, 10, evening)! - 7) < 0.1)
  // Past the relief, or under the horizon, there is nothing to say.
  assert.equal(shadowReach(land(-0.29), at, 13, noon), null)
  assert.equal(shadowReach(land(0), at, 13, { ...noon, altitude: -0.1 }), null)
})
