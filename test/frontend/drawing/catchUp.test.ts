import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catchUp } from '../../../app/frontend/map/drawing/catchUp.ts'

const f = (id: number, lockVersion = 0) => ({ properties: { id, lockVersion } })

test('a zone drawn during the cut is added', () => {
  const { upserts, removals } = catchUp([f(1)], [f(1), f(2)], new Set([1]))
  assert.deepEqual(upserts.map((x) => x.properties.id), [2])
  assert.deepEqual(removals, [])
})

test('a newer version from the server replaces ours, an equal one is left alone', () => {
  const { upserts } = catchUp([f(1, 2), f(2, 1)], [f(1, 3), f(2, 1)], new Set([1, 2]))
  assert.deepEqual(upserts.map((x) => x.properties.id), [1])
})

test('our own save on its way (newer than the server) is kept', () => {
  const { upserts } = catchUp([f(1, 4)], [f(1, 3)], new Set([1]))
  assert.deepEqual(upserts, [])
})

test('what was deleted meanwhile is removed', () => {
  const { removals } = catchUp([f(1), f(2)], [f(1)], new Set([1, 2]))
  assert.deepEqual(removals, [2])
})

test('what this tab drew while the list was on its way stays', () => {
  const { removals } = catchUp([f(1), f(3)], [f(1)], new Set([1]))
  assert.deepEqual(removals, [])
})
