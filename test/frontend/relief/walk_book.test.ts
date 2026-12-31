import assert from 'node:assert/strict'
import { test } from 'node:test'
import { UndoHistory } from '../../../app/frontend/map/editor/history.ts'
import { editOf, walkActOf, walked, type WalkStep } from '../../../app/frontend/map/editor/walkSteps.ts'
import { WalkBook, requestOf, type Asked } from '../../../app/frontend/relief/walk/book.ts'
import { boxOf, farFrom, liftsOf, lookedAt } from '../../../app/frontend/relief/walk/near.ts'
import type { WalkDesk, WalkStop } from '../../../app/frontend/relief/walk/types.ts'

const stop = (id: string, over: Partial<WalkStop> = {}): WalkStop => ({
  id, name: id, sentence: '', view: { center: [4.96, 50.31], zoom: 18, bearing: 10, pitch: 50 },
  year: 5, season: 'summer', today: false, compare: false, sun: null, picture: null, ...over,
})
const desk = (stops: WalkStop[]): WalkDesk => ({ stops, max: 12, open: true, shared: null, links: [], guests: [], suggestions: [], answers: [], idea: null })
const names = (stops: readonly WalkStop[]) => stops.map(({ id }) => id).join('')
const [a, b, c] = [stop('a'), stop('b'), stop('c')]

// ---- A step of the walk, either way

test('every step of the walk is undone and done again to the letter', () => {
  const steps: WalkStep[] = [
    { is: 'kept', stop: stop('d'), at: 1 },
    { is: 'removed', stop: b, at: 1 },
    { is: 'moved', id: 'a', from: 0, to: 2 },
    { is: 'moved', id: 'c', from: 2, to: 0 },
    { is: 'edited', id: 'b', from: { name: 'b', compare: false }, to: { name: 'La mare', compare: true } },
  ]
  for (const step of steps) {
    const before = [a, b, c]
    const done = walked(before, walkActOf(step, 'redo'))
    assert.notDeepEqual(done, before, step.is)
    assert.deepEqual(walked(done, walkActOf(step, 'undo')), before, step.is)
  }
  assert.equal(names(walked([a, b, c], { do: 'move', id: 'a', at: 2 })), 'bca')
})

test('an act on a stop that is not there any more changes nothing, and a stop is never kept twice', () => {
  assert.deepEqual(walked([a], { do: 'remove', id: 'z' }), [a])
  assert.deepEqual(walked([a], { do: 'edit', id: 'z', stop: { name: 'x' } }), [a])
  assert.deepEqual(walked([a, b], { do: 'keep', stop: a, at: 1 }), [a, b])
})

test('writing on a stop keeps only what changed, before and after', () => {
  assert.deepEqual(editOf(a, { name: 'La mare', sentence: '' }), { is: 'edited', id: 'a', from: { name: 'a' }, to: { name: 'La mare' } })
  assert.equal(editOf(a, { name: 'a', view: structuredClone(a.view) }), null)
})

// ---- « Annuler », with the land's own steps

test('a step of the walk is undone in its turn, kept in the browser, and stays when the network fails', async () => {
  const asked: string[] = []
  const history = new UndoHistory()
  let down = false
  history.rewalk = async (step, direction) => { if (down) throw new Error('offline'); asked.push(`${direction} ${step.is}`) }
  const none = async () => {}
  history.record({ label: 'la halte', walk: { is: 'kept', stop: a, at: 0 }, undo: none, redo: none })
  history.record({ label: 'l\'ordre', walk: { is: 'moved', id: 'a', from: 0, to: 1 }, undo: none, redo: none })
  assert.deepEqual(history.kept().done.map(({ walk }) => walk?.is), ['kept', 'moved'])
  await history.undo()
  down = true
  await assert.rejects(history.undo())
  down = false
  assert.equal((await history.undo())?.label, 'la halte')
  await history.redo()
  assert.deepEqual(asked, ['undo moved', 'undo kept', 'redo kept'])
})

// ---- What this page shows while the map answers

test('a change shows at once, the next waits its turn, and a refusal puts back what the map has', async () => {
  const asked: Asked[] = []
  const answers: Array<{ resolve: (desk: WalkDesk) => void; reject: (error: Error) => void }> = []
  const book = new WalkBook((one) => { asked.push(one); return new Promise((resolve, reject) => answers.push({ resolve, reject })) })
  book.learn(desk([a, b]))
  const kept = book.act({ do: 'keep', stop: c, at: 2 })
  const moved = book.act({ do: 'move', id: 'c', at: 0 })
  assert.equal(names(book.get()!.stops), 'cab', 'both show before any answer')
  await new Promise((r) => setTimeout(r))
  assert.equal(asked.length, 1, 'one request at a time')
  answers[0].resolve(desk([a, b, c]))
  await kept
  assert.equal(names(book.get()!.stops), 'cab')
  await new Promise((r) => setTimeout(r))
  answers[1].reject(new Error('refused'))
  await assert.rejects(moved)
  assert.equal(names(book.get()!.stops), 'abc')
})

test('each act asks for its own stop alone', () => {
  assert.deepEqual(requestOf({ do: 'keep', stop: a, at: 1 }), { method: 'POST', path: '/stops', body: { stop: a, at: 1 } })
  assert.deepEqual(requestOf({ do: 'edit', id: 'a', stop: { name: 'x' } }), { method: 'PATCH', path: '/stops/a', body: { stop: { name: 'x' } } })
  assert.deepEqual(requestOf({ do: 'move', id: 'a', at: 0 }), { method: 'PATCH', path: '/stops/a', body: { at: 0 } })
  assert.deepEqual(requestOf({ do: 'remove', id: 'a' }), { method: 'DELETE', path: '/stops/a' })
})

// ---- The name a stop gives itself

const metres = (x: number, y: number): [number, number] => [4.96 + x / (111_320 * Math.cos((50.31 * Math.PI) / 180)), 50.31 + y / 111_320]
const pond = { id: 1, layer: 'water', kind: 'pond', named: false, geometry: { type: 'Polygon' as const, coordinates: [[metres(-5, -5), metres(5, -5), metres(5, 5), metres(-5, 5), metres(-5, -5)]] } }

test('a stop takes the name of what stands in the middle of the view', () => {
  assert.equal(farFrom(pond.geometry, metres(0, 0)), 0)
  assert.ok(Math.abs(farFrom(pond.geometry, metres(9, 0)) - 4) < 0.05)
  const path = { id: 2, layer: 'access', kind: 'path', named: false, geometry: { type: 'LineString' as const, coordinates: [metres(-20, 6), metres(20, 6)] } }
  assert.equal(lookedAt([path, pond], metres(0, 6)), 1, 'the pond, not the path along it')
  assert.equal(lookedAt([pond], metres(40, 0)), null, 'nothing in particular')
  assert.equal(lookedAt([{ ...pond, layer: 'networks', kind: 'gas' }, { ...pond, layer: 'notes', kind: 'note' }], metres(0, 0)), null, 'never a pipe nor a note')
})

test('flags planted close to each other can each be read', () => {
  const flags = [{ id: 1, x: 100, y: 300, width: 200, height: 60 }, { id: 2, x: 120, y: 310, width: 200, height: 60 }, { id: 3, x: 140, y: 305, width: 200, height: 60 }, { id: 4, x: 600, y: 300, width: 200, height: 60 }]
  const lifts = liftsOf(flags)
  assert.equal(lifts.get(2), 0, 'the nearest keeps its place')
  assert.equal(lifts.get(4), 0, 'alone, it stays down')
  const spans = flags.slice(0, 3).map(({ id, y, height }) => [y - lifts.get(id)! - height, y - lifts.get(id)!])
  for (const [i, one] of spans.entries()) for (const other of spans.slice(i + 1)) assert.ok(one[1] <= other[0] || other[1] <= one[0], 'no two cover each other')
})

test('a pencil slip stands clear of what a client wrote there', () => {
  const flag = boxOf({ id: 9, x: 100, y: 300, width: 60, height: 50 }, 10)
  assert.deepEqual(flag, { left: 100, right: 160, top: 240, bottom: 290 })
  const slips = [{ id: 1, x: 90, y: 300, width: 44, height: 44 }, { id: 2, x: 400, y: 300, width: 44, height: 44 }]
  const lifts = liftsOf(slips, 140, [flag])
  assert.ok(300 - lifts.get(1)! <= flag.top, 'above the flag')
  assert.equal(lifts.get(2), 0, 'alone, it stays down')
})
