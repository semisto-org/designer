import assert from 'node:assert/strict'
import { test } from 'node:test'
import { StartSession } from '../../../app/frontend/relief/start/session.ts'

function box(kept: Record<string, string> = {}) {
  return { kept, getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => { kept[key] = value }, removeItem: (key: string) => { delete kept[key] } }
}
const session = (given: Partial<ConstructorParameters<typeof StartSession>[0]> = {}) => new StartSession({ mapId: 7, box: box(), begins: true, tool: 'parcels', ...given })

test('a land without its relief begins with its outline, the parcels in hand where there is a cadastre', () => {
  const { mode, page, tool } = session().get()
  assert.deepEqual([mode, page, tool], ['start', 'outline', 'parcels'])
  assert.equal(session({ tool: 'around' }).get().tool, 'around')
})

test('a land that has its relief since long opens without the notebook, unless one left in the middle of it', () => {
  assert.equal(session({ begins: false }).get().mode, null)
  const left = session({ begins: false, box: box({ 'relief.start.7': 'storm' }) }).get()
  assert.deepEqual([left.mode, left.page, left.tool], ['start', 'storm', null])
  // Something else in the box is no page.
  assert.equal(session({ begins: false, box: box({ 'relief.start.7': 'soup' }) }).get().mode, null)
})

test('each page puts its tool in the hand, and a reload finds the page again', () => {
  const kept = box()
  const one = session({ box: kept })
  one.take('around')
  one.open('marks')
  assert.equal(one.get().tool, 'house')
  assert.equal(one.outlining, false)
  assert.equal(session({ box: kept }).get().page, 'marks')
  // Back to the outline, with the tool one had chosen for it.
  one.open('outline')
  assert.equal(one.get().tool, 'around')
  assert.equal(one.outlining, true)
})

test('closed, the notebook does not come back, and the outline can still be corrected', () => {
  const kept = box()
  const one = session({ box: kept })
  one.open('visit')
  one.close()
  assert.equal(one.get().mode, null)
  assert.equal(one.outlining, false)
  assert.deepEqual(kept.kept, {})
  one.correct()
  assert.deepEqual([one.get().mode, one.get().tool, one.outlining], ['correct', 'parcels', true])
  // Correcting begins no first hour.
  assert.equal(session({ box: kept, begins: false }).get().mode, null)
})

test('it tells who listens when something changed, and only then', () => {
  const one = session()
  let told = 0
  const quiet = one.subscribe(() => { told++ })
  one.set({ answer: 'Le relief ne voit pas d’arbre ici.' })
  one.set({ answer: 'Le relief ne voit pas d’arbre ici.' })
  one.doing(one.get().doing)
  assert.equal(told, 1)
  one.take('tree')
  assert.equal(one.get().answer, null)
  quiet()
  one.take('hedge')
  assert.equal(told, 2)
})

test('a browser that keeps nothing starts all the same', () => {
  const shut = { getItem() { throw new Error('private') }, setItem() { throw new Error('private') }, removeItem() { throw new Error('private') } }
  const one = session({ box: shut })
  one.open('december')
  one.close()
  assert.equal(one.get().mode, null)
})
