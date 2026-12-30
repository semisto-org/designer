import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changedFeatures, sameGrowing } from '../../../app/frontend/relief/unchanged.ts'

const bench = (own: Record<string, unknown> = {}, x = 4.9) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x, 50.3] }, properties: { id: 1, kind: 'bench', lockVersion: 1, updatedAt: 'a', ...own } })

const sameFeatures = (a: ReturnType<typeof bench>[], b: ReturnType<typeof bench>[]) => !changedFeatures(a, b).length

test('the answer of the server to what is already shown changes nothing', () => {
  assert.ok(sameFeatures([bench()], [bench({ lockVersion: 2, updatedAt: 'b' })]))
  // Whatever the order its keys come in.
  assert.ok(sameFeatures([bench()], [{ properties: { updatedAt: 'c', kind: 'bench', id: 1, lockVersion: 3 }, geometry: { coordinates: [4.9, 50.3], type: 'Point' }, type: 'Feature' } as never]))
  assert.ok(!sameFeatures([bench()], [bench({}, 4.91)]))
  assert.ok(!sameFeatures([bench()], [bench({ name: 'Banc' })]))
  assert.ok(!sameFeatures([bench()], [bench({ id: 2 })]))
  assert.ok(!sameFeatures([bench()], []))
})

test('what changed is named, as it was and as it is; what left too', () => {
  const [stays, moved, gone] = [bench({ id: 1 }), bench({ id: 2 }), bench({ id: 3 })]
  assert.deepEqual(changedFeatures([stays, moved, gone], [stays, bench({ id: 2 }, 5), bench({ id: 4 })]).map((one) => [one.properties.id, one.geometry.coordinates[0]]), [[2, 4.9], [2, 5], [4, 4.9], [3, 4.9]])
})

test('the plants are laid again only when one of them changed', () => {
  const data = (year = 3) => ({ today: '2026-01-01', origin: '2024-01-01', plants: [{ id: 1, height: year }], patches: [] }) as never
  assert.ok(sameGrowing(data(), data()))
  assert.ok(!sameGrowing(data(), data(4)))
  assert.ok(!sameGrowing(null, data()))
})
