import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { letSunThrough } from '../../../app/frontend/relief/clearGlass.ts'
import { drawsOf, shelve, SunCasters, SunShelf } from '../../../app/frontend/relief/sunCasters.ts'
import { BUDGETS, LEVELS, sunDetail } from '../../../app/frontend/relief/livingDetail.ts'
import { LivingPlants } from '../../../app/frontend/relief/livingPlants.ts'
import { PlantLayer } from '../../../app/frontend/relief/plantModels.ts'
import type { ScenePlant } from '../../../app/frontend/relief/growth.ts'

// The sheet of leaves is painted on a canvas: here, one that takes any stroke and keeps none.
const pen: unknown = new Proxy({}, {
  get: (_, name) => (name === 'getImageData' ? (_x: number, _y: number, width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }) : () => pen),
  set: () => true,
})
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => pen }) } })

const sent = (counts: number[], tops: number[]) => counts.reduce((sum, count) => sum + tops.find((top) => count <= top)!, 0)
const triangle = (size: number) => ({ position: Float32Array.of(0, 0, 0, size, 0, 0, 0, size, 0), index: null })

test('the plants are cast in a handful of draws that fold the fewest vertices', () => {
  assert.deepEqual(drawsOf([]), [])
  assert.deepEqual(drawsOf([300, 300, 300]), [300])
  // Many small ones, a few large: the small ones never carry the vertices of the large.
  const garden = [...Array(900).fill(180), ...Array(100).fill(1200), ...Array(60).fill(1500), 3300, 5800]
  const tops = drawsOf(garden, 4)
  assert.ok(tops.length <= 4)
  assert.equal(tops[0], 180)
  assert.equal(tops[tops.length - 1], 5800)
  // As good as any other way to cut it.
  const sizes = [180, 1200, 1500, 3300]
  let best = Infinity
  for (let mask = 0; mask < 1 << sizes.length; mask++) {
    const cuts = [...sizes.filter((_, k) => mask & (1 << k)), 5800]
    if (cuts.length <= 4) best = Math.min(best, sent(garden, cuts))
  }
  assert.equal(sent(garden, tops), best)
})

test('a model lies on the shelf vertex after vertex, in the order it is drawn', () => {
  const words = new Uint32Array(10 * 8)
  const floats = new Float32Array(words.buffer)
  const count = shelve({
    position: [0, 0, 0, 1, 2, 3, 4, 5, 6], index: [2, 1, 0], uv: Uint16Array.of(1, 2, 3, 4, 65535, 6),
    anchor: [9, 9, 9, 8, 8, 8, 7, 7, 7], info: [0, 0, 0, 0, 3, 200, 0, 0, 4, 0, 0, 1],
  }, words, 1)
  assert.equal(count, 3)
  assert.deepEqual([...floats.subarray(8, 11)], [4, 5, 6])
  assert.deepEqual([...floats.subarray(12, 15)], [7, 7, 7])
  assert.deepEqual([words[11] & 65535, words[11] >>> 16], [65535, 6])
  assert.deepEqual([words[23] & 255, words[23] >> 8], [3, 200])
  // A plain shape: its own points for anchors, and a part no season opens or closes.
  shelve({ position: [1, 2, 3], index: null }, words, 5)
  assert.deepEqual([...floats.subarray(44, 47)], [1, 2, 3])
  assert.ok(words[47] > 5)
})

test('the shelf widens, then says it is full, and starts again on demand', () => {
  const shelf = new SunShelf(1024, 2048)
  const big = { position: new Float32Array(900 * 3), index: null }
  const first = shelf.texture.value
  assert.ok(shelf.put('a', big))
  assert.ok(shelf.put('a', big))
  assert.equal(shelf.texture.value, first)
  assert.ok(shelf.put('b', big))
  assert.notEqual(shelf.texture.value, first)
  assert.equal(shelf.get('b')!.first, 900)
  assert.equal(shelf.put('c', big), false)
  const { round } = shelf
  shelf.clear()
  assert.equal(shelf.round, round + 1)
  assert.equal(shelf.get('a'), undefined)
  assert.ok(shelf.put('c', big))
  // On the GPU already, only its own rows follow; not there yet, all of it goes at once.
  assert.equal(shelf.texture.value.updateRanges.length, 0)
  shelf.texture.value.onUpdate!(shelf.texture.value)
  assert.ok(shelf.put('d', big))
  assert.deepEqual(shelf.texture.value.updateRanges, [{ start: 900 * 8, count: 124 * 8 }, { start: 1024 * 8, count: 776 * 8 }])
})

test('the casters stand for the shadow map only, and say the space they take', () => {
  const shelf = new SunShelf(1024)
  const casters = new SunCasters(shelf, new THREE.MeshLambertMaterial())
  shelf.put('small', triangle(1))
  assert.equal(casters.group.visible, false)
  casters.begin()
  assert.equal(casters.add('unknown', new THREE.Matrix4(), [1, 0, 0]), false)
  assert.ok(casters.add('small', new THREE.Matrix4().makeTranslation(10, 0, 0), [1, 0, 0]))
  casters.lay()
  assert.deepEqual([casters.box.min.x, casters.box.max.x], [10, 11])
  assert.ok(casters.fresh)
  shelf.clear()
  assert.equal(casters.fresh, false)
})

test('the sun gives a plant the detail of its size, never the finest', () => {
  const levels = sunDetail([0, 0.3, 1.5, 6, 40], new Int8Array(5).fill(-1), BUDGETS[0])
  assert.deepEqual([...levels], [-1, -1, 2, 1, 1])
  // Within what the machine can draw: the largest first.
  const few = sunDetail(new Float32Array(1000).fill(8).fill(20, 0, 10), new Int8Array(1000).fill(-1), BUDGETS[1])
  assert.ok([...few].filter((level) => level >= 0).length < 1000)
  assert.ok([...few.subarray(0, 10)].every((level) => level === 1))
  assert.ok([...few].reduce((sum, level) => sum + (level < 0 ? 0 : LEVELS[level].triangles), 0) <= BUDGETS[1] * 0.3)
})

const orchard = (): ScenePlant[] => Array.from({ length: 12 }, (_, i) => ({
  x: (i % 4) * 9, y: Math.floor(i / 4) * 9, form: i % 3 ? 'tree' : 'bush', strata: i % 3 ? 'canopy' : 'shrub', heightM: 8, spreadM: 6, maturityYears: 15,
  training: 'free', start: 0, plant: i, patch: null, seed: i, foliage: 'deciduous',
}))
const wait = async (done: () => boolean) => { for (let i = 0; i < 400 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 5)) }

test('only the plants, the year and the month have the shadows cast again, never the eye', async () => {
  const living = new LivingPlants()
  living.castFrom(new SunShelf())
  const layer = new PlantLayer(orchard(), new Float32Array(12), { living })
  layer.place({ x0: 18, z0: 18, zBase: 0, exaggeration: 1 })
  layer.setMonth(7)
  layer.setYear(12)
  const eye = new THREE.PerspectiveCamera(40, 1.5, 0.5, 2000)
  const look = (x: number, z: number, now: number) => {
    eye.position.set(x, 12, z)
    eye.lookAt(0, 3, 0)
    living.update(eye, 900, now, false)
  }
  look(40, 0, 0)
  // Until the leaves are painted, their own meshes cast.
  assert.equal(living.castShadows(), null)
  await wait(() => living.settled)
  const casters = living.castShadows()!
  assert.ok(casters)
  const drawn = () => casters.group.children.map((mesh) => (mesh as THREE.InstancedMesh)).filter((mesh) => mesh.visible)
    .map((mesh) => [mesh.count, ...(mesh.instanceMatrix.array as Float32Array).slice(0, mesh.count * 16)])
  const { castings } = living
  const before = drawn()
  assert.equal(before.reduce((sum, [count]) => sum + count, 0), 12, 'every plant casts one model')
  // All around the garden, and away from it.
  for (let i = 1; i <= 24; i++) look(Math.cos(i / 4) * (20 + i * 6), Math.sin(i / 4) * (20 + i * 6), i * 1000)
  await wait(() => living.settled)
  assert.equal(living.castings, castings)
  assert.deepEqual(living.castShadows() && drawn(), before)
  // The year does.
  layer.setYear(3)
  living.castShadows()
  await wait(() => living.settled && living.castings > castings)
  assert.ok(living.castings > castings)
  assert.notDeepEqual(living.castShadows() && drawn(), before)
  living.dispose()
})

test('two lands side by side share the painted sheet and the shelf', async () => {
  const shelf = new SunShelf()
  const host = new LivingPlants()
  const guest = new LivingPlants(host)
  for (const living of [host, guest]) {
    living.castFrom(shelf)
    const layer = new PlantLayer(orchard(), new Float32Array(12), { living })
    layer.setYear(12)
  }
  guest.castShadows()
  host.castShadows()
  await wait(() => host.settled && guest.settled)
  const count = (living: LivingPlants) => living.castShadows()!.group.children.length
  assert.ok(count(host) > 0)
  assert.equal(count(host), count(guest))
  const material = (living: LivingPlants) => (living.castShadows()!.group.children[0] as THREE.Mesh).material
  assert.equal(material(host), material(guest))
  guest.dispose()
  assert.ok(host.castShadows())
  host.dispose()
})

test('the glass of a greenhouse casts no shadow, and what is cast after it does', () => {
  const mesh = new THREE.Mesh()
  letSunThrough(mesh, 3)
  const depth = new THREE.MeshDepthMaterial()
  const cast = (part: number | null) => {
    mesh.onBeforeShadow(...([null, mesh, null, null, mesh.geometry, depth, part == null ? null : { materialIndex: part }] as unknown as Parameters<THREE.Mesh['onBeforeShadow']>))
    const wrote = depth.depthWrite && depth.colorWrite
    mesh.onAfterShadow(...([null, mesh, null, null, mesh.geometry, depth, null] as unknown as Parameters<THREE.Mesh['onAfterShadow']>))
    return [wrote, depth.depthWrite && depth.colorWrite]
  }
  assert.deepEqual(cast(3), [false, true])
  assert.deepEqual(cast(1), [true, true])
  assert.deepEqual(cast(null), [true, true])
})
