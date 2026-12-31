// Two ideas side by side: what differs, what a gesture parts, what is carried
// across. What the person must be able to count on: the other idea never
// moves under them, and nothing stands twice.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apart } from '../../../app/frontend/relief/ideas/apart.ts'
import { carried } from '../../../app/frontend/relief/ideas/carry.ts'
import { differences, twinOf } from '../../../app/frontend/relief/ideas/pair.ts'
import { edited, stateOf, undone, type Change } from '../../../app/frontend/map/editor/steps.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

const [LNG, LAT] = [4.96, 50.32]
/** Metres east and north of a corner of the land. */
const spot = (x: number, y: number): [number, number] => [LNG + x / (111_320 * Math.cos((LAT * Math.PI) / 180)), LAT + y / 111_320]
let last = 100
const element = (kind: string, layer: string, geometry: MapFeature['geometry'], properties: Record<string, unknown> = {}, variant: number | null = null, id = ++last) => ({
  type: 'Feature', id, geometry,
  properties: { id, layer, kind, name: null, notes: null, status: 'active', source: 'human', rationale: null, style: {}, tags: [], lockVersion: 0, updatedAt: '', variant_id: variant, ...properties },
}) as unknown as MapFeature
const plant = (x: number, y: number, species: number, variant: number | null = null, more = {}) => element('plant', 'plants', { type: 'Point', coordinates: spot(x, y) }, { species_id: species, ...more }, variant)
const line = (kind: string, layer: string, points: number[][], more = {}, variant: number | null = null) => element(kind, layer, { type: 'LineString', coordinates: points.map(([x, y]) => spot(x, y)) }, more, variant)
const pond = (x: number, y: number, more = {}, variant: number | null = null) => element('pond', 'water', { type: 'Polygon', coordinates: [[[x, y], [x + 8, y], [x + 8, y + 6], [x, y + 6], [x, y]].map(([a, b]) => spot(a, b))] }, { planned: true, ...more }, variant)
const ids = (features: MapFeature[]) => features.map((feature) => feature.properties.id)
const counter = () => { let n = 0; return () => --n }
/** Each of `copies` was made from the one that has its place in `firsts`: what the map keeps of it. */
const copiedFrom = (firsts: MapFeature[], copies: MapFeature[]) => {
  const roots = new Map(copies.map((copy, i) => [copy.properties.id, firsts[i].properties.id]))
  return (id: number) => roots.get(id) ?? id
}

test('an idea just copied differs in nothing', () => {
  const plan = [plant(0, 0, 1, 1), plant(4, 0, 1, 1), pond(30, 30, {}, 1)]
  const copy = plan.map((feature) => ({ ...feature, id: feature.properties.id + 900, properties: { ...feature.properties, id: feature.properties.id + 900, variant_id: 2 } })) as MapFeature[]
  const found = differences(plan, copy)
  assert.deepEqual([found.first, found.second, found.moves, found.changed], [[], [], [], []])
  assert.equal(found.same.length, 3)
})

test('an orchard carried uphill is one move, whatever its species, and what stays apart is only in one idea', () => {
  const orchard = [[0, 0, 1], [6, 0, 1], [12, 0, 2], [0, 6, 2], [6, 6, 3]]
  const first = [...orchard.map(([x, y, species]) => plant(x, y, species, 1)), plant(80, 80, 9, 1)]
  const second = [...orchard.map(([x, y, species]) => plant(x + 22, y + 31, species, 2)), pond(60, 10, { name: 'La mare' }, 2)]
  const found = differences(first, second, copiedFrom(first.slice(0, 5), second.slice(0, 5)))
  assert.equal(found.moves.length, 1)
  assert.equal(found.moves[0].pairs.length, 5)
  assert.ok(Math.abs(found.moves[0].metres - Math.hypot(22, 31)) < 0.1)
  assert.deepEqual(ids(found.first), ids([first[5]]))
  assert.deepEqual(ids(found.second), ids([second[5]]))
})

test('a tree of the same species is another tree, however near: only the one copied from it is the same', () => {
  for (const metres of [5, 60]) {
    const found = differences([plant(0, 0, 1, 1)], [plant(metres, 0, 1, 2)])
    assert.deepEqual([found.moves.length, found.first.length, found.second.length], [0, 1, 1])
  }
  const [here, there] = [plant(0, 0, 1, 1), plant(60, 0, 1, 2)]
  assert.equal(differences([here], [there], copiedFrom([here], [there])).moves.length, 1)
})

test('dragged 50 m, a shared tree is still itself, and its neighbour of the same species is never moved for it', () => {
  // Both ideas shared the two apple trees; the second idea dragged one across the land.
  const [far, near] = [plant(0, 0, 1, 1), plant(6, 0, 1, 1)]
  const [dragged, other] = [plant(50, 0, 1, 2), plant(6, 0, 1, 2)]
  const root = copiedFrom([far, near], [dragged, other])
  const found = differences([far, near], [dragged, other], root)
  assert.deepEqual([found.moves.map((move) => ids(move.pairs.map((pair) => pair.second))), found.same.length, found.first, found.second], [[[dragged.properties.id]], 1, [], []])
  const { changes } = carried([far], 2, found, counter())
  assert.deepEqual(changes.map((change) => [change.is, change.id]), [['edited', dragged.properties.id]])
  // Thrown away in the second idea, it is made there anew: the neighbour stays where it is.
  const without = differences([far, near], [other], root)
  const again = carried([far], 2, without, counter()).changes
  assert.ok(again.length === 1 && again[0].is === 'made' && again[0].making?.twin && again[0].making.copyOf === far.properties.id)
})

test('an older idea, of which nobody knows what was copied from what: a copy is added, nothing is moved', () => {
  const [mine, its] = [plant(0, 0, 1, 1), plant(3, 0, 1, 2)]
  const { changes } = carried([mine], 2, differences([mine], [its]), counter())
  assert.deepEqual(changes.map((change) => change.is), ['made'])
  // At the very same place, it is there already.
  const [a, b] = [plant(9, 0, 1, 1), plant(9, 0, 1, 2)]
  assert.deepEqual(carried([a], 2, differences([a], [b]), counter()), { changes: [], count: 0, already: 1 })
})

test('a copy of a copy is the same thing as the first, in every idea', () => {
  const [first, copy, again] = [pond(0, 0, {}, 1), pond(20, 0, {}, 2), pond(40, 0, {}, 3)]
  const root = copiedFrom([first, first], [copy, again])
  assert.equal(differences([copy], [again], root).moves.length, 1)
  assert.equal(differences([first], [again], root).moves.length, 1)
})

test('a pond is the same pond wherever it was dragged; a deeper one, or one drawn again, has changed', () => {
  const one = pond(0, 0, { name: 'La mare', depth_m: 1 }, 1)
  const against = (other: MapFeature) => { const { moves, changed, same } = differences([one], [other], copiedFrom([one], [other])); return [moves.length, changed.length, same.length] }
  assert.deepEqual(against(pond(70, 40, { name: 'La mare', depth_m: 1 }, 2)), [1, 0, 0])
  assert.deepEqual(against(pond(0, 0, { name: 'La mare', depth_m: 1.6 }, 2)), [0, 1, 0])
  const wider = { ...one, id: 900, properties: { ...one.properties, id: 900, variant_id: 2 }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [14, 0], [14, 6], [0, 6], [0, 0]].map(([x, y]) => spot(x, y))] } } as MapFeature
  assert.deepEqual(against(wider), [0, 1, 0])
})

test('moving what both share moves it here only, and one step back shares it again', () => {
  const shared = pond(0, 0)
  const after = { ...stateOf(shared), geometry: pond(20, 0).geometry }
  const { changes, parted } = apart([edited(shared.properties.id, stateOf(shared), after)!], { idea: 2, others: [1, 3], elements: [shared], fresh: counter() })
  assert.equal(parted, 1)
  assert.deepEqual(changes.map((change) => change.is), ['edited', 'made', 'made'])
  const [here, ...kept] = changes
  assert.ok(here.is === 'edited')
  assert.deepEqual([here.from.variant_id, here.to.variant_id], [[null], [2]])
  assert.deepEqual(kept.map((change) => change.is === 'made' && [change.state.variant_id, change.state.geometry === shared.geometry, change.making?.copyOf]), [[1, true, shared.properties.id], [3, true, shared.properties.id]])
  assert.deepEqual([...changes].reverse().map(undone).map((change) => change.is), ['taken', 'taken', 'edited'])
})

test('what both share, taken away here, stays in the other idea: the very same element', () => {
  const shared = plant(0, 0, 1)
  const { changes } = apart([{ is: 'taken', id: shared.properties.id, state: stateOf(shared) }], { idea: 2, others: [1], elements: [shared], fresh: counter() })
  assert.deepEqual(changes, [{ is: 'edited', id: shared.properties.id, from: { variant_id: [null] }, to: { variant_id: [1] } }])
})

test('a ditch parts with the pond it leaves, and leaves its own idea\'s pond', () => {
  const water = pond(0, 0)
  const ditch = line('ditch', 'water', [[8, 3], [30, 3]], { planned: true, from_id: water.properties.id })
  const drain = line('ditch', 'water', [[8, 3], [30, 20]], { planned: true, from_id: water.properties.id }, 1)
  const move = edited(water.properties.id, stateOf(water), { ...stateOf(water), geometry: pond(5, 5).geometry })!
  const { changes, parted } = apart([move], { idea: 2, others: [1], elements: [water, ditch, drain], fresh: counter() })
  assert.equal(parted, 2)
  const made = changes.filter((change) => change.is === 'made')
  assert.deepEqual(made.map((change) => change.is === 'made' && change.state.kind), ['pond', 'ditch'])
  assert.equal(made[1].is === 'made' && made[1].state.properties.from_id, made[0].id)
  // The other idea's own drain leaves its copy of the pond.
  const drained = changes.find((change) => change.id === drain.properties.id)
  assert.deepEqual(drained?.is === 'edited' && drained.to, { 'properties.from_id': [made[0].id] })
})

test('what is on the ground, and what an idea has of its own, is left as it is', () => {
  const [planted, own] = [plant(0, 0, 1, null, { planted_on: '2024-11-20' }), plant(9, 0, 1, 2)]
  const changes: Change[] = [planted, own].map((feature) => edited(feature.properties.id, stateOf(feature), { ...stateOf(feature), notes: 'à tailler' })!)
  assert.deepEqual(apart(changes, { idea: 2, others: [1], elements: [planted, own], fresh: counter() }), { changes, parted: 0 })
})

test('a new project belongs to the idea one draws in', () => {
  const [tree, built] = [stateOf(plant(0, 0, 1)), stateOf(element('bench', 'structures', { type: 'Point', coordinates: spot(3, 3) }))]
  const { changes } = apart([{ is: 'made', id: -1, state: tree }, { is: 'made', id: -2, state: built }], { idea: 2, others: [1], elements: [], fresh: counter() })
  assert.deepEqual(changes.map((change) => change.is === 'made' && change.state.variant_id), [2, null])
})

test('a hedge carried across is made there once; carried again, it is there already', () => {
  const hedge = line('hedge', 'structures', [[0, 0], [30, 0]], { planned: true, name: 'La bonne haie' }, 1)
  const found = differences([hedge], [])
  const { changes, count } = carried([hedge], 2, found, counter())
  assert.equal(count, 1)
  assert.ok(changes[0].is === 'made' && changes[0].state.variant_id === 2 && changes[0].making?.copyOf === hedge.properties.id)
  const twin = { ...hedge, properties: { ...hedge.properties, id: 999, variant_id: 2 } } as MapFeature
  assert.deepEqual(carried([hedge], 2, differences([hedge], [twin]), counter()), { changes: [], count: 0, already: 1 })
})

test('what the other idea had moved comes to this place instead of standing twice', () => {
  const [here, there] = [pond(0, 0, { name: 'La mare', depth_m: 1.2 }, 1), pond(40, 0, { name: 'La mare', depth_m: 0.8 }, 2)]
  const { changes } = carried([here], 2, differences([here], [there], copiedFrom([here], [there])), counter())
  assert.equal(changes.length, 1)
  assert.ok(changes[0].is === 'edited' && changes[0].id === there.properties.id)
  assert.deepEqual(changes[0].is === 'edited' && [changes[0].to.geometry, changes[0].to['properties.depth_m'], 'variant_id' in changes[0].to], [[here.geometry], [1.2], false])
})

test('a pipe carried across starts from that idea\'s pond, and from nothing when it has none', () => {
  const [here, there] = [pond(0, 0, { name: 'La mare' }, 1), pond(3, 0, { name: 'La mare' }, 2)]
  const pipe = line('pipe', 'water', [[8, 3], [30, 3]], { planned: true, from_id: here.properties.id }, 1)
  const with_ = carried([pipe], 2, differences([here, pipe], [there], copiedFrom([here], [there])), counter()).changes[0]
  assert.equal(with_.is === 'made' && with_.state.properties.from_id, there.properties.id)
  const without = carried([pipe], 2, differences([here, pipe], []), counter()).changes[0]
  assert.equal(without.is === 'made' && 'from_id' in without.state.properties, false)
  const both = carried([pipe, here], 2, differences([here, pipe], []), counter()).changes
  assert.equal(both[1].is === 'made' && both[1].state.properties.from_id, both[0].id)
})

test('the twin of a thing is known from either side', () => {
  const [a, b] = [plant(0, 0, 1, 1), plant(4, 0, 1, 2)]
  const found = differences([a], [b], copiedFrom([a], [b]))
  assert.equal(twinOf(found, a.properties.id)?.twin.properties.id, b.properties.id)
  assert.equal(twinOf(found, b.properties.id)?.twin.properties.id, a.properties.id)
})

test('a plant keeps its number, and the server numbers its copy', () => {
  const [here, there, shared] = [plant(0, 0, 1, 1, { number: 211 }), plant(2, 0, 1, 2, { number: 212, phase_id: 3 }), plant(30, 0, 1, null, { number: 5, planned: true })]
  const alone = plant(20, 20, 7, 1, { number: 213, phase_id: 4 })
  const { changes } = carried([here, alone], 2, differences([here, alone], [there], copiedFrom([here], [there])), counter())
  const made = changes.find((change) => change.is === 'made')
  assert.ok(made?.is === 'made' && !('number' in made.state.properties) && !('phase_id' in made.state.properties))
  const moved = changes.find((change) => change.is === 'edited')
  assert.ok(moved?.is === 'edited' && moved.id === there.properties.id && !Object.keys(moved.to).some((key) => /number|phase/.test(key)))
  const parted = apart([{ is: 'edited', id: shared.properties.id, from: { geometry: [shared.geometry] }, to: { geometry: [alone.geometry] } } as unknown as Change], { idea: 1, others: [2], elements: [shared], fresh: counter() })
  const kept = parted.changes.find((change) => change.is === 'made')
  assert.ok(kept?.is === 'made' && !('number' in kept.state.properties))
})
