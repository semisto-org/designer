import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Point } from 'geojson'
import { UndoHistory } from '../../../app/frontend/map/editor/history.ts'
import { edited, featureOf, folded, laid, renamed, same, stateOf, undone, type Change, type ElementState } from '../../../app/frontend/map/editor/steps.ts'
import { Keeper } from '../../../app/frontend/relief/keep/keeper.ts'
import type { Answer, Op } from '../../../app/frontend/relief/keep/outbox.ts'
import { Shelf, type Box } from '../../../app/frontend/relief/keep/shelf.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

const state = (x: number, own: Partial<ElementState> = {}): ElementState => ({
  geometry: { type: 'Point', coordinates: [x, 50] }, layer: 'structures', kind: 'bench', name: null, notes: null, status: 'active', variant_id: null, style: {}, tags: [], properties: { material: 'wood' }, ...own,
})

// ---- What a step changed ------------------------------------------------------------

test('a step says only what it changed, and goes back without touching the rest', () => {
  const before = state(1)
  const after = state(2, { properties: { material: 'wood', rotation_deg: 90 } })
  const change = edited(7, before, after)!
  assert.deepEqual(Object.keys(change.to).sort(), ['geometry', 'properties.rotation_deg'])
  assert.deepEqual(change.from['properties.rotation_deg'], [])
  // Meanwhile someone named it: the name stays.
  const back = laid({ ...after, name: 'Le banc du noyer' }, undone(change) as Extract<Change, { is: 'edited' }>)
  assert.deepEqual(back, { state: { ...before, name: 'Le banc du noyer' }, clashes: [], moved: true })
  assert.equal(edited(7, before, { ...before, properties: { material: 'wood' } }), null)
})

test('two changes of the same value clash, and the person may put theirs over it', () => {
  const change = edited(7, state(1), state(2))!
  assert.deepEqual(laid(state(3), change).clashes, ['geometry'])
  assert.deepEqual((laid(state(3), change, true).state.geometry as Point).coordinates, [2, 50])
})

test('one element touched twice in a gesture is one change', () => {
  const a = edited(7, state(1), state(2))!
  const b = edited(7, state(2), state(3, { name: 'Banc' }))!
  const [one, ...rest] = folded([a, b])
  assert.equal(rest.length, 0)
  assert.deepEqual(one, edited(7, state(1), state(3, { name: 'Banc' })))
})

test('a pipe follows the number its tank is given', () => {
  const pipe: Change = { is: 'made', id: -2, state: state(1, { properties: { from_id: -1, to_id: 12 } }) }
  const named = renamed(pipe, new Map([[-1, 40], [-2, 41]]))
  assert.deepEqual([named.id, named.is === 'made' && named.state.properties], [41, { from_id: 40, to_id: 12 }])
})

// ---- A server, a network, a browser --------------------------------------------------

class Server {
  rows = new Map<number, { state: ElementState; lock: number; binned: boolean; by: string }>()
  private answers = new Map<string, Answer>()
  private next = 100
  online = true
  /** Answers lost on their way back: done, but the page never knows. */
  dropAnswers = 0
  requests = 0
  /** Told of each save before its answer, as the live channel of the map does. */
  echo: ((features: MapFeature[]) => void) | null = null
  /** What the server works out by itself, as a water line finds where it leaves from. */
  derive: ((state: ElementState) => void) | null = null

  put(state: ElementState): number { this.rows.set(++this.next, { state, lock: 0, binned: false, by: 'Ana' }); return this.next }
  feature(id: number): MapFeature {
    const { state: own, lock } = this.rows.get(id)!
    return featureOf(own, id, { properties: { lockVersion: lock } } as MapFeature)
  }
  get list(): MapFeature[] { return [...this.rows].filter(([, row]) => !row.binned).map(([id]) => this.feature(id)) }
  change(id: number, own: Partial<ElementState>) { const row = this.rows.get(id)!; row.state = { ...row.state, ...own }; row.lock++; row.by = 'Ana' }
  /** What the database holds, apart from the lock numbers. */
  get content() { return JSON.stringify([...this.rows].filter(([, row]) => !row.binned).map(([id, row]) => [id, row.state]).sort((a, b) => Number(a[0]) - Number(b[0]))) }

  async send(token: string, ops: Op[]): Promise<Answer> {
    await Promise.resolve()
    if (!this.online) return { is: 'lost' }
    this.requests++
    const known = this.answers.get(token)
    if (known) return known
    const conflicts: Extract<Answer, { is: 'conflict' }>['conflicts'] = []
    const back = new Set(ops.flatMap((op) => (op.op === 'restore' ? [op.id] : [])))
    for (const op of ops) {
      if (op.op !== 'save' && op.op !== 'trash') continue
      const row = this.rows.get(op.id)
      if (!row || (row.binned && !back.has(op.id))) conflicts.push({ id: op.id, reason: 'gone', feature: null, by: row?.by ?? null, own: false })
      else if (!back.has(op.id) && op.lock_version !== row.lock) conflicts.push({ id: op.id, reason: 'changed', feature: this.feature(op.id), by: row.by, own: false })
    }
    if (conflicts.length) return { is: 'conflict', conflicts }
    const [touched, removed, keys]: [number[], number[], Record<string, number>] = [[], [], {}]
    for (const op of ops) {
      if (op.op === 'create') {
        const id = keys[op.key] = this.put(structuredClone(op.feature))
        this.rows.get(id)!.state.properties = Object.fromEntries(Object.entries(op.feature.properties).map(([key, value]) => [key, keys[String(value)] ?? value]))
        touched.push(id)
      } else {
        const row = this.rows.get(op.id)!
        row.by = 'Moi'
        if (op.op === 'trash') { row.binned = true; row.lock++; removed.push(op.id); continue }
        if (op.op === 'restore') { row.binned = false; row.lock++ }
        if (op.op === 'save') { row.state = { ...row.state, ...structuredClone(op.feature) }; if (!op.keep_links) this.derive?.(row.state); row.lock++ }
        touched.push(op.id)
      }
    }
    const answer: Answer = { is: 'done', features: [...new Set(touched)].map((id) => this.feature(id)), removed, keys }
    this.answers.set(token, answer)
    this.echo?.(answer.is === 'done' ? answer.features : [])
    if (this.dropAnswers > 0) { this.dropAnswers--; return { is: 'lost' } }
    return answer
  }
}

function browser(room = Infinity): Box {
  const kept = new Map<string, string>()
  return {
    get length() { return kept.size }, key: (i) => [...kept.keys()][i] ?? null,
    getItem: (key) => kept.get(key) ?? null, removeItem: (key) => { kept.delete(key) },
    setItem: (key, text) => {
      if ([...kept].reduce((sum, [k, v]) => sum + (k === key ? 0 : v.length), text.length) > room) throw new Error('full')
      kept.set(key, text)
    },
  }
}

const noWindow = { addEventListener() {}, removeEventListener() {} }
Object.assign(globalThis, { window: noWindow, requestAnimationFrame: (run: () => void) => setTimeout(run, 0), cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id) })

/** A page open on the land: its list, its history, what waits. */
class Page {
  known: MapFeature[]
  readonly history = new UndoHistory({ limit: Infinity })
  readonly keeper: Keeper
  constructor(server: Server, box: Box) {
    this.known = server.list
    this.keeper = new Keeper({
      known: (id) => this.known.find((f) => f.properties.id === id),
      learnt: (features, removed) => {
        const byId = new Map(this.known.map((f) => [f.properties.id, f]))
        features.forEach((f) => byId.set(f.properties.id, f))
        removed.forEach((id) => byId.delete(id))
        this.known = [...byId.values()]
      },
      show: () => {}, send: (token, ops) => server.send(token, ops),
    }, this.history, new Shelf(box, 1, 1))
  }
  get shown() { return this.keeper.outbox.overlay(this.known) }
  state(id: number) { return stateOf(this.shown.find((f) => f.properties.id === id)!) }
  edit(id: number, own: Partial<ElementState>, label = 'geste') { const was = this.state(id); this.keeper.do(label, [edited(id, was, { ...was, ...own })!]) }
  async quiet() { this.keeper.outbox.again(); for (let i = 0; i < 5; i++) { await this.keeper.outbox.settled(); await new Promise((resolve) => setTimeout(resolve, 0)) } }
}

test('ten steps back then forward leave exactly the same data, through a reload and without network', async () => {
  const server = new Server()
  const box = browser()
  const ids = [server.put(state(1)), server.put(state(2, { kind: 'pond', properties: { depth_m: 1 } })), server.put(state(3))]
  const start = server.content
  let page = new Page(server, box)
  const born = page.keeper.fresh()
  page.edit(ids[0], { geometry: { type: 'Point', coordinates: [1.5, 50] } })
  page.keeper.do('copie', [{ is: 'made', id: born, state: state(9, { properties: { from_id: ids[1] } }) }])
  page.edit(born, { name: 'Le deuxième' })
  await page.quiet()
  page.edit(ids[1], { properties: { depth_m: 1.4, bottom: 'clay' } })
  // The network goes; the last answer before that never came back.
  server.dropAnswers = 1
  page.keeper.do('suppression', [{ is: 'taken', id: ids[2], state: page.state(ids[2]) }])
  await page.quiet()
  server.online = false
  page.edit(page.keeper.idOf(born), { geometry: { type: 'Point', coordinates: [9.5, 50] } })
  page.edit(ids[0], { name: 'Banc' })
  await page.quiet()
  assert.equal(page.keeper.get().offline, true)
  // The page is loaded again, still without network: all is there.
  const before = JSON.stringify(page.shown.map((f) => [f.properties.id, stateOf(f)]).sort())
  page.keeper.dispose()
  page = new Page(server, box)
  await page.quiet()
  assert.equal(JSON.stringify(page.shown.map((f) => [f.properties.id, stateOf(f)]).sort()), before)
  assert.equal(page.history.list.done.length, 7)
  const twin = page.keeper.fresh()
  page.keeper.do('groupe', [
    { is: 'made', id: twin, state: state(20) },
    edited(ids[0], page.state(ids[0]), { ...page.state(ids[0]), geometry: { type: 'Point', coordinates: [4, 50] } })!,
  ])
  page.edit(twin, { notes: 'à l’ombre' })
  page.keeper.do('retrait', [{ is: 'taken', id: twin, state: page.state(twin) }])
  server.online = true
  await page.quiet()
  assert.equal(page.keeper.get().waiting, 0)
  const end = server.content

  assert.equal(await page.keeper.go(-10), 10)
  await page.quiet()
  assert.equal(server.content, start)
  assert.equal(await page.keeper.go(10), 10)
  await page.quiet()
  assert.equal(server.content, end)
  // And again from a page loaded in between, half without network.
  page.keeper.dispose()
  page = new Page(server, box)
  await page.keeper.go(-4)
  server.online = false
  await page.keeper.go(-6)
  await page.quiet()
  page.keeper.dispose()
  server.online = true
  page = new Page(server, box)
  await page.quiet()
  assert.equal(server.content, start)
  await page.keeper.go(10)
  await page.quiet()
  assert.equal(server.content, end)
  assert.equal(page.history.list.undone.length, 0)
  page.keeper.dispose()
})

test('what the server adds by itself goes back too, even when its echo comes before its answer, or alone', async () => {
  for (const lost of [0, 1]) {
    const server = new Server()
    const id = server.put(state(1, { kind: 'swale' }))
    const start = server.content
    const page = new Page(server, browser())
    server.derive = (own) => { own.properties = { ...own.properties, from_id: 33 } }
    server.echo = (features) => { page.known = page.known.map((f) => features.find((g) => g.properties.id === f.properties.id) ?? f) }
    server.dropAnswers = lost
    const was = page.state(id)
    page.keeper.do('déplacement', [edited(id, was, { ...was, geometry: { type: 'Point', coordinates: [2, 50] } })!], { readsEnds: true })
    await page.quiet()
    await page.quiet()
    assert.equal(page.state(id).properties.from_id, 33)
    await page.keeper.go(-1)
    await page.quiet()
    assert.equal(server.content, start)
    page.keeper.dispose()
  }
})

test('a step taken back before it left is never sent', async () => {
  const server = new Server()
  const id = server.put(state(1))
  const page = new Page(server, browser())
  server.online = false
  page.edit(id, { name: 'a' })
  await page.quiet()
  page.edit(id, { name: 'b' })
  await page.keeper.step('undo')
  assert.equal(page.state(id).name, 'a')
  assert.equal(page.keeper.get().waiting, 1)
  page.keeper.dispose()
})

// ---- Someone else on the same land -------------------------------------------------

async function clash(choice: 'mine' | 'theirs' | 'both') {
  const server = new Server()
  const id = server.put(state(1))
  const page = new Page(server, browser())
  server.online = false
  page.edit(id, { geometry: { type: 'Point', coordinates: [2, 50] } }, 'le banc')
  server.change(id, { geometry: { type: 'Point', coordinates: [3, 50] }, name: 'À Ana' })
  server.online = true
  await page.quiet()
  const [asked] = page.keeper.get().asked
  assert.deepEqual([asked.clash.reason, asked.clash.keys, asked.clash.by], ['changed', ['geometry'], 'Ana'])
  // Theirs shows until the person chose, and nothing was written over it.
  assert.deepEqual((page.state(id).geometry as Point).coordinates, [3, 50])
  page.keeper.settle(asked.parcel.token, id, choice)
  await page.quiet()
  assert.equal(page.keeper.get().waiting, 0)
  return { server, id, page }
}
const places = (server: Server) => server.list.map((f) => (f.geometry as Point).coordinates[0])

test('« Remettre la mienne » puts the element back where I had it, and keeps their name', async () => {
  const { server, id, page } = await clash('mine')
  assert.deepEqual(places(server), [2])
  assert.equal(server.rows.get(id)!.state.name, 'À Ana')
  await page.keeper.step('undo')
  await page.quiet()
  // Taken back, theirs is there again: that is what stood before.
  assert.deepEqual(places(server), [3])
  page.keeper.dispose()
})

test('« Garder la sienne » leaves it alone, and the step goes from the history', async () => {
  const { server, page } = await clash('theirs')
  assert.deepEqual(places(server), [3])
  assert.equal(page.history.list.done.length, 0)
  page.keeper.dispose()
})

test('« Garder les deux » sets mine beside theirs', async () => {
  const { server, page } = await clash('both')
  assert.deepEqual(places(server), [3, 2])
  await page.keeper.step('undo')
  await page.quiet()
  assert.deepEqual(places(server), [3])
  page.keeper.dispose()
})

test('something else changed on the same element: both stay, nobody is asked', async () => {
  const server = new Server()
  const id = server.put(state(1))
  const page = new Page(server, browser())
  server.change(id, { name: 'Le banc du noyer' })
  page.edit(id, { geometry: { type: 'Point', coordinates: [2, 50] } })
  await page.quiet()
  assert.equal(page.keeper.get().asked.length, 0)
  assert.deepEqual([places(server), server.rows.get(id)!.state.name], [[2], 'Le banc du noyer'])
  await page.keeper.step('undo')
  await page.quiet()
  assert.deepEqual([places(server), server.rows.get(id)!.state.name], [[1], 'Le banc du noyer'])
  page.keeper.dispose()
})

test('an element someone took away meanwhile: « Le remettre » brings it back where I had put it', async () => {
  const server = new Server()
  const id = server.put(state(1))
  const page = new Page(server, browser())
  server.online = false
  page.edit(id, { geometry: { type: 'Point', coordinates: [2, 50] } })
  server.rows.get(id)!.binned = true
  server.online = true
  await page.quiet()
  const [asked] = page.keeper.get().asked
  assert.equal(asked.clash.reason, 'gone')
  page.keeper.settle(asked.parcel.token, id, 'mine')
  await page.quiet()
  assert.deepEqual(places(server), [2])
  page.keeper.dispose()
})

test('what has nothing to do with a clash goes on meanwhile', async () => {
  const server = new Server()
  const [a, b] = [server.put(state(1)), server.put(state(5))]
  const page = new Page(server, browser())
  server.online = false
  page.edit(a, { name: 'mien' })
  page.edit(b, { name: 'autre' })
  server.change(a, { name: 'sien' })
  server.online = true
  await page.quiet()
  assert.equal(page.keeper.get().asked.length, 1)
  assert.equal(server.rows.get(b)!.state.name, 'autre')
  page.keeper.dispose()
})

// ---- The browser's room ------------------------------------------------------------------

test('without room in the browser the history gives way first, and what waits is told to be fragile', async () => {
  const server = new Server()
  const id = server.put(state(1))
  const page = new Page(server, browser(2600))
  for (let i = 0; i < 20; i++) page.edit(id, { name: `nom ${i}` })
  await page.quiet()
  assert.equal(page.keeper.fragile, false)
  server.online = false
  for (let i = 0; i < 12; i++) page.edit(id, { notes: 'x'.repeat(400) + i })
  await page.quiet()
  assert.equal(page.keeper.fragile, true)
  assert.equal(page.history.list.done.length, 32)
  page.keeper.dispose()
})

test('the values are the same whatever the order of their keys', () => {
  assert.ok(same({ a: 1, b: [1, { c: 2, d: 3 }] }, { b: [1, { d: 3, c: 2 }], a: 1 }))
  assert.ok(!same({ a: 1 }, { a: 1, b: undefined }))
})
