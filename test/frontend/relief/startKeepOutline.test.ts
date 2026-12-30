import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Polygon } from 'geojson'
import { UndoHistory, type LandOutline } from '../../../app/frontend/map/editor/history.ts'
import { OutlineKeeper, Refused, type Kept, type Road } from '../../../app/frontend/relief/start/keepOutline.ts'

type M = { boundary: LandOutline['boundary']; parcels: LandOutline['parcels'] }
const square = (x: number): Polygon => ({ type: 'Polygon', coordinates: [[[x, 50], [x + 0.001, 50], [x + 0.001, 50.001], [x, 50.001], [x, 50]]] })
const none: LandOutline = { boundary: null, parcels: [] }
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

/** A server that keeps one outline, whose seal is a number. */
class Server implements Road<M> {
  now: M = { boundary: null, parcels: [] }
  seal = 0
  sent: Array<{ was: string; boundary: unknown }> = []
  down = false
  hold: Promise<void> | null = null

  state = (): Kept<M> => ({ map: this.now, seal: String(this.seal) })
  async draw(outline: LandOutline, was: string) {
    await this.hold
    if (this.down) throw new Error('down')
    this.sent.push({ was, boundary: outline.boundary })
    if (was !== String(this.seal)) throw new Refused('someone else', this.state())
    this.now = { boundary: outline.boundary, parcels: outline.parcels }
    this.seal++
    return this.state()
  }
  async touch(lngLat: [number, number], was: string) {
    if (lngLat[0] === 0) throw new Refused<M>('no parcel here')
    if (was !== String(this.seal)) throw new Refused('someone else', this.state())
    this.now = { boundary: square(lngLat[0]), parcels: ['A'] }
    this.seal++
    return { ...this.state(), parcel: { capakey: 'A' }, added: true }
  }
}

function setUp(outline = none, box?: { store: Storage; key: string }) {
  const server = new Server()
  const history = new UndoHistory()
  const given: M[] = []
  const keeper = new OutlineKeeper<M>({ outline, seal: '0', road: server, history, outlineOf: ({ boundary, parcels }) => ({ boundary, parcels }), given: (map) => given.push(map), box, retryMs: 5 })
  return { server, history, given, keeper }
}

test('what the hand draws shows at once, then is on the map, and « Annuler » takes it back', async () => {
  const { server, history, given, keeper } = setUp()
  keeper.draw(square(1), 'the outline')
  assert.deepEqual(keeper.get().shown.boundary, square(1))
  assert.ok(keeper.areaM2 > 7000)
  assert.equal(await keeper.settled(), true)
  assert.deepEqual([server.now.boundary, given.length, keeper.get().saving], [square(1), 1, false])
  keeper.draw(square(2), 'a corner')
  await keeper.settled()
  assert.equal((await history.undo())?.label, 'a corner')
  assert.deepEqual(keeper.get().shown.boundary, square(1))
  await keeper.settled()
  assert.deepEqual(server.now.boundary, square(1))
  await history.undo()
  await keeper.settled()
  assert.equal(server.now.boundary, null)
  await history.redo()
  await keeper.settled()
  assert.deepEqual(server.now.boundary, square(1))
})

test('gestures faster than the network travel once, the last one counts', async () => {
  const { server, keeper } = setUp()
  let go = () => {}
  server.hold = new Promise((resolve) => { go = resolve })
  for (const x of [1, 2, 3, 4]) { keeper.draw(square(x), `n° ${x}`); await tick() }
  assert.deepEqual(keeper.get().shown.boundary, square(4))
  go()
  await keeper.settled()
  assert.deepEqual(server.sent.map(({ boundary }) => boundary), [square(1), square(4)])
  assert.deepEqual(keeper.get().shown.boundary, square(4))
})

test('someone else drew another outline: theirs stands, and one\'s own gesture is no step', async () => {
  const { server, history, keeper } = setUp()
  server.now = { boundary: square(9), parcels: [] }
  server.seal = 7
  keeper.draw(square(1), 'mine')
  await keeper.settled()
  assert.deepEqual(keeper.get().shown.boundary, square(9))
  assert.equal(keeper.get().refused, 'someone else')
  assert.equal(history.canUndo, false)
  keeper.draw(square(2), 'mine again')
  await keeper.settled()
  assert.deepEqual(server.now.boundary, square(2))
  assert.equal(keeper.get().refused, null)
})

test('a parcel touched is a step; where there is none, it says so and nothing moves', async () => {
  const { history, keeper } = setUp()
  assert.equal(await keeper.touch([0, 0], () => 'nothing'), null)
  assert.equal(keeper.get().refused, 'no parcel here')
  assert.deepEqual(await keeper.touch([3, 50], (parcel) => `parcel ${parcel.capakey}`), { parcel: { capakey: 'A' }, added: true })
  assert.deepEqual([keeper.get().shown.boundary, keeper.get().refused], [square(3), null])
  assert.equal(history.list.done.at(-1)?.label, 'parcel A')
  await history.undo()
  assert.equal(keeper.get().shown.boundary, null)
})

test('without network the outline waits here, even through a reload, and leaves when it can', async () => {
  const kept = new Map<string, string>()
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value) }, removeItem: (key: string) => { kept.delete(key) } } as Storage
  const first = setUp(none, { store, key: 'k' })
  first.server.down = true
  first.keeper.draw(square(1), 'far from any antenna')
  assert.equal(await first.keeper.settled(), false)
  assert.deepEqual([first.keeper.get().waiting, first.keeper.get().shown.boundary], [true, square(1)])
  first.keeper.dispose()

  const later = setUp(none, { store, key: 'k' })
  assert.deepEqual(later.keeper.get().shown.boundary, square(1))
  await later.keeper.settled()
  assert.deepEqual(later.server.now.boundary, square(1))
  assert.equal(kept.size, 0)

  later.server.down = true
  later.keeper.draw(square(2), 'again')
  await later.keeper.settled()
  later.server.down = false
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(later.server.now.boundary, square(2))
  assert.equal(later.keeper.get().waiting, false)
  // Someone drew another one meanwhile: what waited here is out of date.
  store.setItem('k', JSON.stringify({ was: 'other', outline: { boundary: square(5), parcels: [] } }))
  assert.equal(setUp(none, { store, key: 'k' }).keeper.get().shown.boundary, null)
  assert.equal(kept.size, 0)
})
