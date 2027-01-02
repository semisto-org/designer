import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KnownIdeas } from '../../../app/frontend/relief/ideas/known.ts'
import type { MapVariant } from '../../../app/frontend/map/variants/variants.ts'

const idea = (id: number, name = `Idée ${id}`): MapVariant => ({ id, name, notes: null, position: id, retained: id === 1 })

function place(...first: MapVariant[]) {
  const host = {
    ideas: first, busy_: false, answers: [] as Array<(ideas: MapVariant[]) => void>,
    get: () => host.ideas, set: (ideas: MapVariant[]) => { host.ideas = ideas }, busy: () => host.busy_,
    ask: () => new Promise<MapVariant[]>((resolve) => host.answers.push(resolve)),
  }
  const gone: string[] = []
  const known = new KnownIdeas(host)
  known.gone = (ideas) => gone.push(...ideas.map(({ name }) => name))
  return { host, known, gone }
}
const beat = () => new Promise((resolve) => setTimeout(resolve, 0))

test('what someone else does to an idea is known here, and one thrown away is told', async () => {
  const { host, known, gone } = place(idea(1), idea(2, 'Les clairières'))
  void known.refresh()
  host.answers[0]([idea(1), idea(3, 'À Ana')])
  await beat()
  assert.deepEqual([host.ideas.map(({ id }) => id), gone], [[1, 3], ['Les clairières']])
  assert.equal(known.nameOf(2), 'Les clairières', 'its name is still known, for the steps that speak of it')
})

test('an answer asked before one’s own step never covers it, and what one threw away oneself is not told', async () => {
  const { host, known, gone } = place(idea(1), idea(2))
  void known.refresh()
  known.learnt([idea(1)])
  host.answers[0]([idea(1), idea(2)])
  await beat()
  assert.deepEqual([host.ideas.map(({ id }) => id), gone], [[1], []])
})

test('while the hand is at work, the news waits', async () => {
  const { host, known } = place(idea(1))
  host.busy_ = true
  void known.refresh()
  host.answers[0]([idea(1), idea(2)])
  await beat()
  assert.equal(host.ideas.length, 1)
  host.busy_ = false
  await new Promise((resolve) => setTimeout(resolve, 350))
  assert.equal(host.ideas.length, 2)
})

test('without network, what one knows stays', async () => {
  const { host, known } = place(idea(1), idea(2))
  host.ask = () => Promise.reject(new TypeError('Failed to fetch'))
  await known.refresh()
  assert.equal(host.ideas.length, 2)
})
