import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Point } from 'geojson'
import { StepRefused, UndoHistory } from '../../../app/frontend/map/editor/history.ts'
import type { IdeaAct } from '../../../app/frontend/map/editor/ideaSteps.ts'
import { edited, featureOf, folded, laid, renamed, same, stateOf, undone, type Change, type ElementState } from '../../../app/frontend/map/editor/steps.ts'
import { Keeper, NotReached, type IdeaAnswer, type KeeperPage } from '../../../app/frontend/relief/keep/keeper.ts'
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
  /** Its answers wait for this. */
  held: Promise<void> = Promise.resolve()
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
  remove(id: number) { const row = this.rows.get(id)!; row.binned = true; row.lock++; row.by = 'Ana' }
  change(id: number, own: Partial<ElementState>) { const row = this.rows.get(id)!; row.state = { ...row.state, ...own }; row.lock++; row.by = 'Ana' }
  /** What the database holds, apart from the lock numbers. */
  get content() { return JSON.stringify([...this.rows].filter(([, row]) => !row.binned).map(([id, row]) => [id, row.state]).sort((a, b) => Number(a[0]) - Number(b[0]))) }

  async send(token: string, ops: Op[]): Promise<Answer> {
    await this.held
    if (!this.online) return { is: 'lost' }
    this.requests++
    const known = this.answers.get(token)
    if (known) return known
    const conflicts: Extract<Answer, { is: 'conflict' }>['conflicts'] = []
    const back = new Set(ops.flatMap((op) => (op.op === 'restore' ? [op.id] : [])))
    for (const op of ops) {
      if (op.op !== 'save' && op.op !== 'trash') continue
      const row = this.rows.get(op.id)
      if (!row || (row.binned && !back.has(op.id))) conflicts.push({ id: op.id, reason: 'gone', feature: null, was: row ? this.feature(op.id) : null, by: row?.by ?? null, own: false })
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
  /** What became of the last step, once the page shows it. */
  async outcome() {
    const came = await this.keeper.outcome()
    await new Promise((resolve) => setTimeout(resolve, 1))
    return came
  }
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

test('what the land says by itself is no step: « Rétablir » stays, and every step goes both ways over it', async () => {
  const server = new Server()
  const box = browser()
  let page = new Page(server, box)
  const tree = (own: Record<string, unknown>) => state(4, { kind: 'existing_tree', properties: own })
  const [house, oak] = [page.keeper.fresh(), page.keeper.fresh()]
  page.keeper.do('maison', [{ is: 'made', id: house, state: state(1) }])
  page.keeper.do('arbre', [{ is: 'made', id: oak, state: tree({ height_awaited: true }) }])
  await page.quiet()
  const id = page.keeper.idOf(oak)
  page.edit(id, { geometry: { type: 'Point', coordinates: [4.5, 50] } }, 'déplacement')
  page.edit(id, { properties: { height_awaited: true, height_m: 8 } }, 'hauteur')
  page.keeper.do('haie', [{ is: 'made', id: page.keeper.fresh(), state: state(6, { kind: 'existing_hedge' }) }])
  await page.quiet()
  await page.keeper.go(-2)
  await page.quiet()

  // The finer relief comes, on a page loaded again: 13 m.
  page.keeper.dispose()
  page = new Page(server, box)
  const [was, steps] = [page.state(id), page.history.list.done.length]
  page.keeper.remark('les hauteurs mesurées', [edited(id, was, { ...was, properties: { height_m: 13 } })!])
  await page.quiet()
  assert.deepEqual(page.state(id).properties, { height_m: 13 })
  assert.deepEqual([page.history.list.done.length, page.history.list.undone.length], [steps, 2], 'nobody did anything: what can be done again still can')
  const measured = server.content

  // Loaded again, all the way back, then forward: nobody is asked anything.
  page.keeper.dispose()
  page = new Page(server, box)
  assert.equal(await page.keeper.go(-10), 3)
  await page.quiet()
  assert.deepEqual([page.shown, page.keeper.get().asked], [[], []])
  await page.keeper.go(3)
  await page.quiet()
  assert.equal(server.content, measured)
  await page.keeper.go(1)
  await page.quiet()
  assert.equal(page.state(id).properties.height_m, 8, 'the height someone wrote is written again over the measured one')
  await page.keeper.go(-1)
  await page.quiet()
  assert.equal(server.content, measured)
  assert.deepEqual(page.keeper.get().asked, [])
})

test('what the server made by itself is a step like any other: taken back, brought back, the same number', async () => {
  const server = new Server()
  const page = new Page(server, browser())
  const id = server.put(state(4, { name: 'Le creux' }))
  page.keeper.made('l’ajout de « Le creux »', server.feature(id))
  assert.deepEqual([page.state(id).name, page.keeper.get().waiting, page.history.list.done.length], ['Le creux', 0, 1])
  const before = server.content
  await page.keeper.step('undo')
  await page.quiet()
  assert.deepEqual([server.list.length, page.shown.length], [0, 0])
  await page.keeper.step('redo')
  await page.quiet()
  assert.equal(server.content, before)
  page.keeper.dispose()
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

// ---- What is said of a gesture, and what is left of it ------------------------------------

const at = (x: number): Partial<ElementState> => ({ geometry: { type: 'Point', coordinates: [x, 50] } })
const steps = (page: Page) => page.history.list.done.map((entry) => entry.label)

test('taken away by someone else, then undone and done again: the person is asked, and nothing is said done', async () => {
  const server = new Server()
  const id = server.put(state(1, { name: 'Le banc' }))
  const page = new Page(server, browser())
  page.edit(id, at(2), 'le déplacement')
  await page.quiet()
  server.remove(id)
  // The live channel of the map told this page: it no longer knows the bench.
  page.known = server.list
  await page.keeper.step('undo')
  assert.equal(await page.outcome(), 'asked')
  const [asked] = page.keeper.get().asked
  assert.deepEqual([asked.clash.reason, asked.clash.by, asked.parcel.done], ['gone', 'Ana', 'undo'])
  // What the person would bring back can be shown: where it stood before the move.
  assert.deepEqual([(asked.parcel.whole[id].geometry as Point).coordinates[0], asked.parcel.whole[id].name], [1, 'Le banc'])
  // « Rétablir » only calls the question off: nothing changed, one gesture is not two.
  await page.keeper.step('redo')
  assert.equal(await page.outcome(), 'dropped')
  assert.deepEqual([page.keeper.get().waiting, page.keeper.get().asked.length, steps(page)], [0, 0, ['le déplacement']])

  await page.keeper.step('undo')
  assert.equal(await page.outcome(), 'asked')
  page.keeper.settle(page.keeper.get().asked[0].parcel.token, id, 'mine')
  await page.quiet()
  assert.deepEqual([places(server), server.rows.get(id)!.state.name], [[1], 'Le banc'])
  await page.keeper.step('redo')
  assert.equal(await page.outcome(), 'done')
  assert.deepEqual(places(server), [2])
  page.keeper.dispose()
})

test('taken away and left so: the step that moved it goes from the list, either way', async () => {
  const server = new Server()
  const id = server.put(state(1))
  const page = new Page(server, browser())
  page.edit(id, at(2))
  await page.quiet()
  server.remove(id)
  page.known = server.list
  await page.keeper.step('undo')
  await page.quiet()
  page.keeper.settle(page.keeper.get().asked[0].parcel.token, id, 'theirs')
  await page.quiet()
  assert.deepEqual([page.keeper.get().waiting, page.keeper.get().done.length, page.keeper.get().undone.length, places(server)], [0, 0, 0, []])
  page.keeper.dispose()
})

test('a step is done, waits for the network, or asks: the page can say which', async () => {
  const server = new Server()
  const id = server.put(state(1))
  const page = new Page(server, browser())
  page.edit(id, at(2))
  await page.quiet()
  await page.keeper.step('undo')
  assert.equal(await page.outcome(), 'done')
  server.online = false
  await page.keeper.step('redo')
  assert.equal(await page.outcome(), 'waits')
  server.online = true
  await page.quiet()
  server.change(id, at(5))
  await page.keeper.step('undo')
  assert.equal(await page.outcome(), 'asked')
  assert.deepEqual(places(server), [5])
  page.keeper.dispose()
})

/** A pond carried with the bench that stands in it; then someone moves the pond, and the person undoes. */
async function followed(choice: 'mine' | 'theirs' | 'both') {
  const server = new Server()
  const [pond, bench] = [server.put(state(1, { kind: 'pond', name: 'La mare' })), server.put(state(2))]
  const page = new Page(server, browser())
  const [was, sat] = [page.state(pond), page.state(bench)]
  page.keeper.do('le déplacement de la mare', [edited(pond, was, { ...was, ...at(11) })!, { ...edited(bench, sat, { ...sat, ...at(12) })!, with: pond }])
  await page.quiet()
  server.change(pond, at(30))
  await page.keeper.step('undo')
  await page.quiet()
  assert.deepEqual(page.keeper.get().asked.map(({ clash }) => clash.id), [pond])
  // Until the answer, neither shows as undone.
  assert.deepEqual([pond, bench].map((id) => (page.state(id).geometry as Point).coordinates[0]), [30, 12])
  const words = { except: (label: string) => `${label}, sauf`, copy: { name: 'La mare (version de Camille)', label: 'la copie' } }
  page.keeper.settle(page.keeper.get().asked[0].parcel.token, pond, choice, words)
  await page.quiet()
  return { server, page, pond, bench }
}

test('keeping theirs leaves the whole gesture as it was: what followed the pond stays with it, and no step promises more', async () => {
  const { server, page } = await followed('theirs')
  assert.deepEqual(places(server), [30, 12])
  assert.deepEqual([page.keeper.get().done.length, page.keeper.get().undone.length], [0, 0])
  page.keeper.dispose()
})

test('undoing it all the same takes back what followed too', async () => {
  const { server, page } = await followed('mine')
  assert.deepEqual(places(server), [1, 2])
  assert.equal(page.keeper.get().undone.length, 1)
  page.keeper.dispose()
})

test('keeping both: the copy has a name and a step of its own', async () => {
  const { server, page, pond } = await followed('both')
  assert.deepEqual(places(server), [30, 12, 1])
  assert.deepEqual(server.list.map((f) => f.properties.name), ['La mare', null, 'La mare (version de Camille)'])
  assert.deepEqual([steps(page), page.keeper.get().undone.length], [['la copie'], 0])
  assert.equal(page.keeper.originOf(server.list[2].properties.id), pond)
  await page.keeper.step('undo')
  await page.quiet()
  assert.deepEqual(places(server), [30, 12])
  page.keeper.dispose()
})

test('one of several is left alone: the step says so, and does the others', async () => {
  const server = new Server()
  const ids = [server.put(state(1)), server.put(state(2)), server.put(state(3))]
  const page = new Page(server, browser())
  page.keeper.do('le déplacement de 3 éléments', ids.map((id, i) => { const was = page.state(id); return edited(id, was, { ...was, ...at(11 + i) })! }))
  await page.quiet()
  server.change(ids[1], at(40))
  await page.keeper.step('undo')
  await page.quiet()
  page.keeper.settle(page.keeper.get().asked[0].parcel.token, ids[1], 'theirs', { except: (label) => `${label}, sauf « Banc »` })
  await page.quiet()
  assert.deepEqual(places(server), [1, 40, 3])
  assert.deepEqual(page.keeper.get().undone.map((entry) => entry.label), ['le déplacement de 3 éléments, sauf « Banc »'])
  await page.keeper.step('redo')
  assert.equal(await page.outcome(), 'done')
  assert.deepEqual(places(server), [11, 40, 13])
  page.keeper.dispose()
})

test('a gesture given up leaves the ones made after it standing on what there is', async () => {
  const server = new Server()
  const id = server.put(state(1, { name: 'Banc' }))
  const page = new Page(server, browser())
  server.online = false
  page.edit(id, { ...at(2), name: 'Le mien' })
  await page.quiet()
  page.edit(id, { notes: 'à repeindre', name: 'Le bleu' })
  server.change(id, at(9))
  server.online = true
  await page.quiet()
  page.keeper.settle(page.keeper.get().asked[0].parcel.token, id, 'theirs')
  await page.quiet()
  // The name was never « Le mien » on the map: that is no reason to ask again.
  assert.equal(page.keeper.get().asked.length, 0)
  assert.deepEqual([server.rows.get(id)!.state.name, server.rows.get(id)!.state.notes, places(server)], ['Le bleu', 'à repeindre', [9]])
  await page.keeper.go(-1)
  await page.quiet()
  assert.deepEqual([server.rows.get(id)!.state.name, server.rows.get(id)!.state.notes], ['Banc', null])
  page.keeper.dispose()
})

// ---- A long way through the history ----------------------------------------------------

/** Thirteen mixed gestures, the bin and the copies included. */
async function thirteen(page: Page, server: Server) {
  const [a, b, c] = server.list.map((f) => f.properties.id)
  page.edit(a, at(10), 'un')
  page.edit(b, { properties: { depth_m: 1.4 } }, 'deux')
  const copy = page.keeper.fresh()
  page.keeper.do('trois', [{ is: 'made', id: copy, state: page.state(a), making: { copyOf: a } }])
  page.edit(copy, at(14), 'quatre')
  await page.quiet()
  const own = page.keeper.idOf(copy)
  page.edit(own, { name: 'Le deuxième' }, 'cinq')
  page.keeper.do('six', [{ is: 'taken', id: c, state: page.state(c) }])
  page.edit(a, at(11), 'sept')
  page.edit(a, { name: 'Banc' }, 'huit')
  page.keeper.do('neuf', [{ is: 'taken', id: own, state: page.state(own) }])
  page.edit(b, at(22), 'dix')
  const twin = page.keeper.fresh()
  page.keeper.do('onze', [{ is: 'made', id: twin, state: state(33) }, edited(b, page.state(b), { ...page.state(b), notes: 'profonde' })!])
  page.edit(twin, at(34), 'douze')
  page.edit(a, { style: { color: 'plum' } }, 'treize')
  await page.quiet()
}

test('thirteen steps back at once are one request, and one forward; the land is the same to the letter', async () => {
  const server = new Server()
  const box = browser()
  for (const own of [state(1), state(2, { kind: 'pond' }), state(3)]) server.put(own)
  const start = server.content
  let page = new Page(server, box)
  await thirteen(page, server)
  const end = server.content
  let sent = server.requests
  let answer = () => {}
  server.held = new Promise((resolve) => { answer = resolve })
  assert.equal(await page.keeper.go(-13), 13)
  // On its way: the list waits.
  assert.equal(page.keeper.get().going, 13)
  answer()
  assert.equal(await page.outcome(), 'done')
  assert.deepEqual([server.requests - sent, server.content === start, page.keeper.get().undone.length], [1, true, 13])
  await page.quiet()
  assert.equal(page.keeper.get().going, 0)
  sent = server.requests
  await page.keeper.go(13)
  await page.quiet()
  assert.deepEqual([server.requests - sent, server.content === end], [1, true])

  // One by one after a jump, and across a reload: each moment is the one it was.
  await page.keeper.go(-6)
  await page.quiet()
  const middle = server.content
  page.keeper.dispose()
  page = new Page(server, box)
  await page.keeper.go(-7)
  await page.quiet()
  assert.equal(server.content, start)
  for (let i = 0; i < 7; i++) { await page.keeper.step('redo'); await page.quiet() }
  assert.equal(server.content, middle)
  await page.keeper.go(6)
  await page.quiet()
  assert.equal(server.content, end)
  page.keeper.dispose()
})

test('a jump taken back before it left is never sent, and one made without network goes as one', async () => {
  const server = new Server()
  for (const own of [state(1), state(2, { kind: 'pond' }), state(3)]) server.put(own)
  const start = server.content
  const page = new Page(server, browser())
  await thirteen(page, server)
  const end = server.content
  server.online = false
  page.edit(server.list[0].properties.id, { notes: 'sans réseau' })
  await page.quiet()
  await page.keeper.go(-10)
  assert.equal(await page.outcome(), 'waits')
  // The gesture made without network was tried once: it goes first, then all the way back at once.
  assert.equal(page.keeper.get().waiting, 2)
  await page.keeper.go(10)
  assert.equal(page.keeper.get().waiting, 1)
  await page.keeper.go(-14)
  assert.equal(page.keeper.get().waiting, 2)
  const sent = server.requests
  server.online = true
  await page.quiet()
  assert.deepEqual([server.requests - sent, server.content === start], [2, true])
  await page.keeper.go(13)
  await page.quiet()
  assert.equal(server.content, end)
  page.keeper.dispose()
})

test('someone changed something on the way: a jump asks once, then does the rest', async () => {
  const server = new Server()
  for (const own of [state(1), state(2, { kind: 'pond' }), state(3)]) server.put(own)
  const [a, b] = server.list.map((f) => f.properties.id)
  const page = new Page(server, browser())
  await thirteen(page, server)
  server.change(a, at(50))
  await page.keeper.go(-13)
  assert.equal(await page.outcome(), 'asked')
  assert.equal((server.rows.get(b)!.state.geometry as Point).coordinates[0], 22)
  const { asked } = page.keeper.get()
  assert.deepEqual([asked.length, asked[0].clash.id, asked[0].parcel.through?.length], [1, a, 13])
  page.keeper.settle(asked[0].parcel.token, a, 'theirs')
  await page.quiet()
  assert.deepEqual([places(server).sort(), server.rows.get(a)!.state.name], [[2, 3, 50], 'Banc'])
  // « un », « sept », « huit » and « treize » only spoke of it: they no longer promise anything.
  assert.deepEqual(page.keeper.get().undone.map((entry) => entry.label), ['deux', 'trois', 'quatre', 'cinq', 'six', 'neuf', 'dix', 'onze', 'douze'])
  await page.keeper.go(9)
  await page.quiet()
  assert.deepEqual([page.keeper.get().asked.length, page.keeper.get().done.length], [0, 9])
  assert.deepEqual(places(server).sort(), [22, 34, 50])
  page.keeper.dispose()
})

test('a jump over more than the server takes at once goes in several, each whole', async () => {
  const server = new Server()
  const ids = Array.from({ length: 300 }, (_, i) => server.put(state(i)))
  const start = server.content
  const page = new Page(server, browser())
  for (let k = 0; k < 6; k++) {
    page.keeper.do(`lot ${k}`, ids.slice(k * 50, k * 50 + 50).map((id) => { const was = page.state(id); return edited(id, was, { ...was, name: `lot ${k}` })! }))
  }
  await page.quiet()
  const sent = server.requests
  await page.keeper.go(-6)
  assert.equal(await page.outcome(), 'done')
  assert.deepEqual([server.requests - sent, server.content === start], [2, true])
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

// ---- What is done to an idea itself (relief/ideas) -----------------------------------

/** A map with its ideas: Ideas::Step, as far as the page can tell. */
class IdeasServer extends Server {
  ideas = new Map<number, { name: string; kept: boolean; thrown: Set<number> | null }>([[1, { name: 'Mon plan', kept: true, thrown: null }]])
  private steps = new Map<string, IdeaAnswer>()
  lostSteps = 0
  acts: IdeaAct[] = []

  get whole() { return JSON.stringify([this.content, [...this.ideas].filter(([, idea]) => !idea.thrown).map(([id, { name, kept }]) => [id, name, kept])]) }

  async step(token: string, act: IdeaAct): Promise<IdeaAnswer> {
    if (!this.online) throw new NotReached()
    const known = this.steps.get(token)
    if (known) return known
    this.acts.push(act)
    const there = (id: number) => { const idea = this.ideas.get(id); if (!idea || idea.thrown) throw new StepRefused('partie'); return idea }
    const own = (id: number) => [...this.rows].filter(([, row]) => !row.binned && row.state.variant_id === id).map(([key]) => key)
    let [features, removed, origins, id]: [number[], number[], Record<string, number>, number] = [[], [], {}, 'id' in act ? act.id : 0]
    if (act.do === 'begin') {
      id = Math.max(...this.ideas.keys()) + 1
      this.ideas.set(id, { name: `Idée ${id}`, kept: false, thrown: null })
      for (const from of act.from == null ? [] : own(act.from)) {
        const copy = this.put({ ...structuredClone(this.rows.get(from)!.state), variant_id: id })
        features.push(copy)
        origins[copy] = from
      }
    } else if (act.do === 'throw') {
      there(id).thrown = new Set(removed = own(id))
      removed.forEach((key) => this.remove(key))
    } else if (act.do === 'back') {
      const idea = this.ideas.get(id)!
      features = [...idea.thrown ?? []]
      features.forEach((key) => { const row = this.rows.get(key)!; row.binned = false; row.lock++ })
      idea.thrown = null
    } else if (act.do === 'keep') {
      if (act.was && !this.ideas.get(act.was)!.kept) throw new StepRefused('une autre est gardée')
      this.ideas.forEach((idea, key) => { idea.kept = key === id })
    } else there(id).name = act.name
    const answer = { features: features.map((key) => this.feature(key)), removed, origins, idea: { id, plan: null, retained: false }, variants: [] }
    this.steps.set(token, answer)
    if (this.lostSteps > 0) { this.lostSteps--; throw new NotReached() }
    return answer
  }
}

class IdeasPage extends Page {
  constructor(server: IdeasServer, box: Box) {
    super(server, box)
    const page = (this.keeper as unknown as { page: KeeperPage }).page
    Object.assign(page, {
      idea: (token: string, act: IdeaAct) => server.step(token, act), called: (step: { is: string }) => step.is,
      acted: (_done: unknown, { features, removed }: IdeaAnswer) => page.learnt(features, removed),
    } satisfies Partial<KeeperPage>)
  }
}

test('strokes and ideas are one history: ten steps back and forward leave the same land and the same ideas, through a reload', async () => {
  const server = new IdeasServer()
  const box = browser()
  const pond = server.put(state(1, { kind: 'pond', variant_id: 1 }))
  let page = new IdeasPage(server, box)
  const start = server.whole
  page.edit(pond, { notes: 'à curer' })
  await page.keeper.begin(1)
  const copy = server.list.find((one) => one.properties.variant_id === 2)!.properties.id
  assert.equal(page.keeper.twinOf(copy), pond, 'the copy knows what it was made from')
  assert.equal((page.state(copy).notes), 'à curer', 'what was on its way went first')
  page.edit(copy, { geometry: { type: 'Point', coordinates: [5, 50] } })
  const [bench, across] = [page.keeper.fresh(), page.keeper.fresh()]
  page.keeper.do('banc', [{ is: 'made', id: bench, state: state(6, { variant_id: 2 }) }])
  page.keeper.do('le calque', [{ is: 'made', id: across, state: state(6, { variant_id: 1 }), making: { copyOf: bench, twin: true } }])
  await page.quiet()
  assert.equal(page.keeper.twinOf(page.keeper.idOf(across)), page.keeper.idOf(bench))
  await page.keeper.act({ is: 'kept', id: 2, was: 1 })
  await page.keeper.act({ is: 'named', id: 2, name: 'En haut', was: 'Idée 2' })
  page.edit(copy, { name: 'La mare haute' })
  await page.keeper.act({ is: 'kept', id: 1, was: 2 })
  await page.keeper.act({ is: 'thrown', id: 2 })
  await page.quiet()
  const end = server.whole
  assert.equal(page.history.list.done.length, 10)

  assert.equal(await page.keeper.go(-10), 10)
  await page.quiet()
  assert.equal(server.whole, start)
  // Loaded again: the steps to come are still there.
  page.keeper.dispose()
  page = new IdeasPage(server, box)
  assert.equal(await page.keeper.go(10), 10)
  await page.quiet()
  assert.equal(server.whole, end)
  assert.equal(server.acts.filter((act) => act.do === 'begin').length, 1, 'the same idea came back: never another copy')
  page.keeper.dispose()
})

test('« Annuler » on what was said of an idea takes it back, alone, whatever was done since', async () => {
  const server = new IdeasServer()
  const page = new IdeasPage(server, browser())
  const token = await page.keeper.begin(1)
  await page.keeper.takeBack(token)
  assert.deepEqual([server.ideas.get(2)!.thrown != null, page.history.list.done.length, page.history.list.undone.length], [true, 0, 1])

  await page.keeper.step('redo')
  const thrown = await page.keeper.act({ is: 'thrown', id: 2 })
  const bench = page.keeper.fresh()
  page.keeper.do('banc', [{ is: 'made', id: bench, state: state(6, { variant_id: 1 }) }])
  await page.quiet()
  await page.keeper.takeBack(thrown)
  assert.equal(server.ideas.get(2)!.thrown, null)
  assert.equal(server.list.length, 1, 'the bench drawn since stays')
  assert.deepEqual(page.history.list.done.map(({ label }) => label), ['begun', 'thrown', 'banc', 'back'])
  page.keeper.dispose()
})

test('without network nothing is half done, and an answer that was lost is asked again as the same step', async () => {
  const server = new IdeasServer()
  const page = new IdeasPage(server, browser())
  server.online = false
  await assert.rejects(page.keeper.begin(1), NotReached)
  assert.deepEqual([server.ideas.size, page.history.list.done.length], [1, 0])
  server.online = true
  server.lostSteps = 1
  await assert.rejects(page.keeper.begin(1), NotReached)
  await page.keeper.begin(1)
  assert.deepEqual([server.ideas.size, page.history.list.done.length], [2, 1], 'one idea, not two')
  server.online = false
  await assert.rejects(page.keeper.step('undo'), NotReached)
  assert.deepEqual([page.history.canUndo, page.history.canRedo], [true, false], 'the step waits where it is')
  page.keeper.dispose()
})

test('someone kept another idea since: theirs stays, and the step that cannot be undone leaves the list', async () => {
  const server = new IdeasServer()
  const page = new IdeasPage(server, browser())
  await page.keeper.begin(1)
  await page.keeper.act({ is: 'kept', id: 2, was: 1 })
  server.ideas.forEach((idea, id) => { idea.kept = id === 1 })
  await assert.rejects(page.keeper.step('undo'), /une autre est gardée/)
  assert.deepEqual(page.history.list.done.map(({ label }) => label), ['begun'])
  page.keeper.dispose()
})

test('while something of this page is on its way, the live channel has nothing new to say', async () => {
  const server = new IdeasServer()
  const page = new IdeasPage(server, browser())
  assert.equal(page.keeper.busy, false)
  let answer = () => {}
  server.held = new Promise((resolve) => { answer = resolve })
  page.keeper.do('banc', [{ is: 'made', id: page.keeper.fresh(), state: state(6) }])
  assert.equal(page.keeper.busy, true)
  answer()
  await page.quiet()
  assert.equal(page.keeper.busy, false)
  const begun = page.keeper.begin(1)
  assert.equal(page.keeper.busy, true)
  await begun
  await page.quiet()
  assert.equal(page.keeper.busy, false)
  page.keeper.dispose()
})

test('« Annuler » pressed again while an idea is on its way waits for it: no press is lost', async () => {
  const server = new IdeasServer()
  const pond = server.put(state(1, { kind: 'pond', variant_id: 1 }))
  const page = new IdeasPage(server, browser())
  const start = server.whole
  page.edit(pond, { notes: 'à curer' })
  await page.keeper.begin(1)
  await page.keeper.act({ is: 'kept', id: 2, was: 1 })
  const end = server.whole
  await Promise.all([1, 2, 3].map(() => page.keeper.step('undo')))
  await page.quiet()
  assert.equal(server.whole, start)
  await Promise.all([1, 2, 3].map(() => page.keeper.step('redo')))
  await page.quiet()
  assert.equal(server.whole, end)
})
