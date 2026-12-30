import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Told } from '../../../app/frontend/relief/told.ts'

const f = (id: number, lockVersion = 0) => ({ properties: { id, lockVersion } })
type F = ReturnType<typeof f>
const ids = (list: readonly F[]) => list.map((one) => `${one.properties.id}.${one.properties.lockVersion}`)

/** A page that hears and takes lists, as the 3D view does. */
function page(first: F[]) {
  const told = new Told<F>()
  let known = first
  return {
    told,
    get known() { return ids(known) },
    hear(now: F[]) { const said = told.heard(known, now); known = now; return said },
    take(list: F[]) { known = told.over(list, known) },
  }
}

test('an element brought back after the list was read stays on the land', () => {
  const land = page([f(1), f(2)])
  const came = land.told.ask()
  // « Rétablir » is answered while the list is on its way.
  land.hear([f(1), f(2), f(3, 2)])
  const list = [f(1), f(2)]
  came(list)
  land.take(list)
  assert.deepEqual(land.known, ['1.0', '2.0', '3.2'])
})

test('an element taken away after the list was read does not come back', () => {
  const land = page([f(1), f(2, 3)])
  const came = land.told.ask()
  land.hear([f(1)])
  const list = [f(1), f(2, 3)]
  came(list)
  land.take(list)
  assert.deepEqual(land.known, ['1.0'])
})

test('brought back by someone since, it comes with the list: it is a version further', () => {
  const land = page([f(1), f(2, 3)])
  land.hear([f(1)])
  const came = land.told.ask()
  const list = [f(1), f(2, 5)]
  came(list)
  land.take(list)
  assert.deepEqual(land.known, ['1.0', '2.5'])
})

test('a list asked for after the last save is right about what is no longer there', () => {
  const land = page([f(1)])
  land.hear([f(1), f(2)])
  const came = land.told.ask()
  // Someone took it away meanwhile, and their news did not come.
  const list = [f(1)]
  came(list)
  land.take(list)
  assert.deepEqual(land.known, ['1.0'])
})

test('an element saved since keeps its version, the others follow the list', () => {
  const land = page([f(1, 1), f(2, 1)])
  const came = land.told.ask()
  land.hear([f(1, 2), f(2, 1)])
  const list = [f(1, 1), f(2, 4), f(3)]
  came(list)
  land.take(list)
  assert.deepEqual(land.known, ['1.2', '2.4', '3.0'])
})

test('two lists that cross: the one asked for first says nothing new', () => {
  const land = page([f(1)])
  const early = land.told.ask()
  land.hear([f(1), f(2)])
  const late = land.told.ask()
  const [second, first] = [[f(1), f(2), f(3)], [f(1)]]
  late(second)
  land.take(second)
  early(first)
  land.take(first)
  assert.deepEqual(land.known, ['1.0', '2.0', '3.0'])
})

test('a list nobody asked for here is taken as it is', () => {
  const land = page([f(1)])
  land.hear([f(1), f(2)])
  land.take([f(1)])
  assert.deepEqual(land.known, ['1.0'])
})

test('says what came and what went', () => {
  const land = page([f(1), f(2)])
  assert.deepEqual(land.hear([f(2, 1), f(3)]), { came: [3], gone: [1] })
  assert.deepEqual(land.hear([f(2, 2), f(3)]), { came: [], gone: [] })
})
