import assert from 'node:assert/strict'
import test from 'node:test'
import { isNew, mainMessages, placeMessage, removeMessage, threadMessages, threadSummaries } from '../../../app/frontend/collab/chat/threads.ts'
import type { CommentData } from '../../../app/frontend/types/collab.ts'

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 10, minute)).toISOString()
const message = (id: number, more: Partial<CommentData> & { by?: number } = {}) =>
  ({ id, parentId: null, createdAt: at(id), author: { id: more.by ?? 1, name: `P${more.by ?? 1}`, avatarUrl: null }, ...more }) as unknown as CommentData
const ids = (comments: CommentData[]) => comments.map((comment) => comment.id)

const talk = [message(1), message(2, { by: 2 }), message(3, { parentId: 1, by: 2 }), message(4, { parentId: 1, by: 3 }), message(5, { parentId: 1, by: 2 })]

test('the discussion shows its messages, a thread its first message and its answers', () => {
  assert.deepEqual(ids(mainMessages(talk)), [1, 2])
  assert.deepEqual(ids(threadMessages(talk, 1)), [1, 3, 4, 5])
})

test('an answer whose first message is gone is not lost', () => {
  assert.deepEqual(ids(mainMessages(talk.slice(1))), [2, 3, 4, 5])
})

test('a thread says how many answered, who last, and what is new', () => {
  const thread = threadSummaries(talk, 3, () => at(3)).get(1)!
  assert.equal(thread.count, 3)
  assert.deepEqual(thread.people.map((person) => person.id), [2, 3])
  assert.equal(thread.unread, 1, 'my own answer is not new to me')
  assert.equal(thread.lastAt, at(5))
  assert.equal(threadSummaries(talk, 3, () => at(3)).has(2), false)
})

test('nothing is new to someone who never read', () => {
  assert.equal(isNew(talk[1], 1, null), false)
  assert.equal(isNew(talk[1], 1, at(1)), true)
})

test('a message lands where it belongs in time, or replaces its older version', () => {
  assert.deepEqual(ids(placeMessage([message(1), message(4)], message(3))), [1, 3, 4])
  assert.deepEqual(ids(placeMessage([message(1)], message(3))), [1, 3])
  const edited = placeMessage(talk, message(2, { body: 'Corrigé' }))
  assert.equal(edited.length, talk.length)
  assert.equal(edited[1].body, 'Corrigé')
})

test('the place of a deleted message goes with its last answer', () => {
  const left = [message(1, { deleted: true }), message(2), message(3, { parentId: 1 })]
  assert.deepEqual(ids(removeMessage(left, 2)), [1, 3])
  assert.deepEqual(ids(removeMessage(left, 3)), [2])
})
