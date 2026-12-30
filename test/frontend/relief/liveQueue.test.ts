import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LiveQueue } from '../../../app/frontend/relief/liveQueue.ts'

const f = (id: number, lockVersion = 0) => ({ properties: { id, lockVersion } })

test('what teammates change waits, then comes all at once, the last word of each', () => {
  const queue = new LiveQueue<ReturnType<typeof f>>()
  queue.changed([f(1, 1), f(2, 0)])
  queue.changed([f(1, 2)])
  queue.gone([3, 4])
  assert.equal(queue.size, 4)
  assert.deepEqual(queue.take([f(1), f(3)]), { changed: [f(1, 2), f(2, 0)], gone: [3] })
  assert.equal(queue.size, 0)
})

test('an element saved here meanwhile is not taken back', () => {
  const queue = new LiveQueue<ReturnType<typeof f>>()
  queue.changed([f(1, 2)])
  assert.deepEqual(queue.take([f(1, 3)]), { changed: [], gone: [] })
})

test('an element brought back since does not leave again on old news', () => {
  const queue = new LiveQueue<ReturnType<typeof f>>()
  queue.gone([1, 2])
  queue.changed([f(3, 1)])
  queue.back([1, 3])
  assert.deepEqual(queue.take([f(1, 2), f(2), f(3)]), { changed: [f(3, 1)], gone: [2] })
})
