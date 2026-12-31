import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { genusOf, leafKindOf } from '../../../app/frontend/relief/leafKinds.ts'
import { growModel, PART, type Builder, type ModelSpec } from '../../../app/frontend/relief/livingModels.ts'
import { BUDGETS, DetailGovernor, drawnSize, KEPT_IDLE, LEVELS, levelFor, modelRequest, outworn, shareDetail } from '../../../app/frontend/relief/livingDetail.ts'
import { CROWN_FORMS, plantHeading, sizeAt, type ScenePlant } from '../../../app/frontend/relief/growth.ts'
import { PlantLayer } from '../../../app/frontend/relief/plantModels.ts'
import type { LivingPlants, LivingState } from '../../../app/frontend/relief/livingPlants.ts'

const plant = (over: Partial<ScenePlant> = {}): ScenePlant => ({
  x: 0, y: 0, form: 'tree', strata: 'canopy', heightM: 14, spreadM: 10, maturityYears: 20, training: 'free',
  start: 0, plant: 0, patch: null, seed: 5, foliage: 'deciduous', ...over,
})
const requestAt = (p: ScenePlant, year: number, level: 0 | 1 | 2 = 0) => modelRequest(p, sizeAt(p, year)!, year, level)

test('leaves follow the genus, then the form and the texture on the sheet', () => {
  assert.equal(genusOf('Juglans regia'), 'juglans')
  assert.equal(genusOf('× Sorbopyrus auricularis'), 'sorbopyrus')
  assert.equal(genusOf('×Cuprocyparis leylandii'), 'cuprocyparis')
  assert.equal(genusOf(null), null)
  assert.equal(leafKindOf({ genus: 'juglans', form: 'tree' }), 'pinnate')
  assert.equal(leafKindOf({ genus: 'quercus', form: 'tree' }), 'lobed')
  assert.equal(leafKindOf({ genus: 'unknown', form: 'tree', crownForm: 'conical' }), 'needle')
  assert.equal(leafKindOf({ genus: null, form: 'clump', look: { leafTexture: 'coarse' } }), 'big')
})

test('every kind of plant grows a sound model, at every level and age', () => {
  const plants: ScenePlant[] = [
    ...CROWN_FORMS.map((crownForm) => plant({ crownForm })),
    plant({ training: 'pollard' }), plant({ training: 'coppice' }), plant({ training: 'chop_and_drop' }),
    plant({ graft: { trunk: 1.8, vigor: 'vigorous' }, genus: 'malus', flowering: [4], fruiting: [9] }),
    plant({ form: 'bush', strata: 'shrub', heightM: 1.5, spreadM: 1.5, flowering: [5], fruiting: [8] }),
    plant({ form: 'climber', strata: 'vine', heightM: 6, spreadM: 2 }),
    plant({ form: 'mat', strata: 'ground_cover', heightM: 0.05, spreadM: 0.4, flowering: [5], fruiting: [6] }),
    ...['rheum', 'carex', 'mentha', 'geranium', 'fragaria'].map((genus) => plant({ form: 'clump', strata: 'herbaceous', heightM: 0.7, spreadM: 0.8, genus, flowering: [6], fruiting: [7] })),
  ]
  for (const p of plants) for (const year of [0, 4, 30]) for (const level of [0, 1, 2] as const) {
    const { spec, key } = requestAt(p, year, level)
    const model = growModel(spec)
    const count = model.position.length / 3
    assert.ok(model.triangles > 0 && model.triangles < 12_000, `${key}: ${model.triangles} triangles`)
    assert.ok(model.position.every(Number.isFinite), key)
    assert.equal(model.info.length, count * 4)
    assert.ok(model.index.every((i) => i < count), key)
    let top = 0
    for (let i = 1; i < model.position.length; i += 3) top = Math.max(top, model.position[i])
    assert.ok(top > spec.height * 0.6 && top < spec.height * 1.7 + spec.radius * 0.3, `${key}: ${top} m for ${spec.height} m`)
  }
})

test('a model is the same each time, and lighter from afar', () => {
  const near = requestAt(plant(), 20).spec
  assert.deepEqual(growModel(near), growModel(near))
  const [full, middle, light] = LEVELS.map(({ detail }) => growModel({ ...near, detail }).triangles)
  assert.ok(full > middle * 2 && middle > light, `${full} ${middle} ${light}`)
})

test('an evergreen carries no bare twigs, a deciduous tree does', () => {
  const parts = (spec: ModelSpec) => new Set(growModel(spec).info.filter((_, i) => i % 4 === 0))
  const spec = (builder: Builder, evergreen: boolean): ModelSpec => ({ ...requestAt(plant(), 20).spec, builder, evergreen })
  assert.ok(parts(spec('crown', false)).has(PART.twig))
  assert.ok(!parts(spec('crown', true)).has(PART.twig))
})

test('trees of about the same size share a model', () => {
  const p = plant()
  const a = modelRequest(p, { height: 10, spread: 8 }, 20, 0)
  const b = modelRequest({ ...p, seed: p.seed + 3 }, { height: 10.2, spread: 8.1 }, 20, 0)
  assert.equal(a.key, b.key)
  assert.equal(modelRequest(p, { height: 4, spread: 3 }, 6, 0).family, a.family)
  assert.notEqual(modelRequest(p, { height: 4, spread: 3 }, 6, 0).key, a.key)
})

test('detail goes to the largest on the screen first, within the budget', () => {
  assert.equal(levelFor(500), 0)
  assert.equal(levelFor(10), null)
  // Held a little below its threshold, once taken.
  assert.equal(levelFor(LEVELS[0].pixels * 0.95), 1)
  assert.equal(levelFor(LEVELS[0].pixels * 0.95, 0), 0)
  const none = new Int8Array(4).fill(-1)
  assert.deepEqual([...shareDetail([300, 400, 0, 12], none, 900_000)], [0, 0, -1, -1])
  // Room for one: the largest has it, the other a lighter model.
  assert.deepEqual([...shareDetail([300, 400, 0, 12], none, LEVELS[0].triangles + LEVELS[1].triangles)], [1, 0, -1, -1])
  assert.deepEqual([...shareDetail([300, 400, 0, 12], none, 0)], [-1, -1, -1, -1])
})

test('a machine that stutters gets a lighter garden, and keeps it', () => {
  const governor = new DetailGovernor()
  for (let i = 0; i < 100; i++) governor.frame(17)
  assert.equal(governor.budget, BUDGETS[0])
  // A hidden tab is not a slow machine.
  for (let i = 0; i < 100; i++) governor.frame(5000)
  assert.equal(governor.budget, BUDGETS[0])
  for (let i = 0; i < 14; i++) governor.frame(80)
  assert.equal(governor.budget, BUDGETS[1])
  for (let i = 0; i < 100; i++) governor.frame(17)
  assert.equal(governor.budget, BUDGETS[1])
  for (let i = 0; i < 28; i++) governor.frame(300)
  assert.equal(governor.budget, 0)
  governor.reset()
  assert.equal(governor.budget, BUDGETS[0])
  assert.equal(new DetailGovernor(true).budget, BUDGETS[1])
})

test('a plant drawn branch by branch hides its simple shape and still answers the pointer', () => {
  let hide: (hidden: Uint8Array) => void = () => {}
  let state: LivingState | null = null
  const living = { group: new THREE.Group(), attach: (_: unknown, __: unknown, h: typeof hide) => { hide = h }, setState: (s: LivingState) => { state = s }, setDots() {}, detach() {} }
  const layer = new PlantLayer([plant({ foliage: 'evergreen' }), plant({ x: 30, foliage: 'evergreen' })], new Float32Array(2), { living: living as unknown as LivingPlants })
  layer.setYear(30)
  assert.equal(state!.year, 30)
  const crown = layer.group.children.at(-2) as THREE.InstancedMesh
  // Where the crowns drawn stand: the second plant is 30 m further east.
  const drawnAt = () => Array.from({ length: crown.count }, (_, slot) => crown.instanceMatrix.array[slot * 16 + 12])
  const [first, second] = drawnAt()
  assert.equal(second - first, 30)
  hide(Uint8Array.of(1, 0))
  assert.deepEqual(drawnAt(), [second])
  layer.group.updateMatrixWorld(true)
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 8, 60), new THREE.Vector3(0, 0, -1))
  assert.equal(layer.pick(ray), 0)
  // Picking leaves what is drawn alone, and another year keeps it hidden.
  assert.deepEqual(drawnAt(), [second])
  layer.setYear(10)
  assert.deepEqual(drawnAt(), [second])
  hide(Uint8Array.of(0, 0))
  assert.deepEqual(drawnAt(), [first, second])
})

test('an espalier up close is flat across its wires and turned along them; a free tree is round', () => {
  const pear = plant({ strata: 'sub_canopy', training: 'espalier', kept: { height: 2, width: 4 }, bearing: 0 })
  const flat = drawnSize(pear, { height: 2, spread: 4 })
  assert.equal(flat.radius, 2)
  assert.ok(flat.depth <= 0.25)
  assert.equal(plantHeading(pear), Math.PI / 2, 'its width, drawn from east to west, turned north to south')
  const free = drawnSize(plant(), { height: 8, spread: 6 })
  assert.equal(free.depth, free.radius)
})

test('walking round the garden again and again keeps no more models than what is drawn and the last few', () => {
  const drawn = new Map<string, { used: number }>()
  let most = 0
  for (let turn = 1; turn <= 300; turn++) {
    // Ten plants in sight, others at every step; the same garden seen three times over.
    for (let i = 0; i < 10; i++) drawn.set(`m${((turn % 100) * 3 + i)}`, { used: turn })
    for (const key of outworn(drawn, turn)) drawn.delete(key)
    for (let i = 0; i < 10; i++) assert.ok(drawn.has(`m${((turn % 100) * 3 + i)}`), 'what is drawn stays')
    most = Math.max(most, drawn.size)
  }
  assert.equal(most, 10 + KEPT_IDLE)
  // The oldest goes first.
  assert.deepEqual(outworn(new Map([['a', { used: 3 }], ['b', { used: 1 }], ['c', { used: 9 }], ['d', { used: 2 }]]), 9, 1), ['d', 'b'])
})
