import { test } from 'node:test'
import assert from 'node:assert/strict'
import { UndoHistory } from '../../../app/frontend/map/editor/history.ts'
import { edited, featureOf, laid, stateOf, undone, type Change, type ElementState, type PatchPlant } from '../../../app/frontend/map/editor/steps.ts'
import type { GrowingPlantsData, GrowthInputs } from '../../../app/frontend/relief/growth.ts'
import { added, lineOf, without } from '../../../app/frontend/relief/guild/compose.ts'
import { grownAs, type Kin } from '../../../app/frontend/relief/keep/grown.ts'
import { Keeper } from '../../../app/frontend/relief/keep/keeper.ts'
import type { Answer, Op } from '../../../app/frontend/relief/keep/outbox.ts'
import { Shelf, type Box } from '../../../app/frontend/relief/keep/shelf.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

const RING = [[4.96, 50.31], [4.9601, 50.31], [4.9601, 50.3101], [4.96, 50.31]]
const patch = (own: Partial<ElementState> = {}): ElementState => ({
  geometry: { type: 'Polygon', coordinates: [RING] }, layer: 'plants', kind: 'patch', name: null, notes: null, status: 'active', variant_id: null, style: {}, tags: [], properties: {}, ...own,
})
const ground = () => 'ground_cover' as const
const GARLIC = [lineOf(31, null, 6)]
const TWO = added(GARLIC, { species_id: 25, variety_id: null }, ground)

// ---- One step of the history -----------------------------------------------------------

test('what grows in a patch goes back exactly, and the rest of the patch stays as someone left it since', () => {
  const change = edited(7, patch({ items: GARLIC }), patch({ items: TWO }))!
  assert.deepEqual([Object.keys(change.to), change.from.items], [['items'], [GARLIC]])
  const back = laid(patch({ items: TWO, name: 'Sous le pommier' }), undone(change) as Extract<Change, { is: 'edited' }>)
  assert.deepEqual([back.state, back.clashes], [patch({ items: GARLIC, name: 'Sous le pommier' }), []])
  assert.deepEqual(laid(patch({ items: [lineOf(30, null, 6)] }), change).clashes, ['items'], 'composed otherwise on its sheet: asked')
})

test('a composition the page does not know yet is neither a change nor a clash', () => {
  assert.equal(edited(7, patch(), patch({ items: GARLIC })), null)
  const change = edited(7, patch({ items: GARLIC }), patch({ items: TWO }))!
  assert.deepEqual(laid(patch(), change).clashes, [], 'the server compares it')
})

// ---- Its road to the server --------------------------------------------------------------

const noWindow = { addEventListener() {}, removeEventListener() {} }
Object.assign(globalThis, { window: noWindow, requestAnimationFrame: (run: () => void) => setTimeout(run, 0), cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id) })
const nowhere: Box = { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} }

/** The map: elements on one side, what grows in them on the other, as Rails keeps them. */
function land() {
  const rows = new Map<number, { state: ElementState; lock: number }>()
  const grows = new Map<number, PatchPlant[]>()
  const sent: Op[][] = []
  let [known, last]: [MapFeature[], number] = [[], 40]
  const told = (id: number) => { const { state, lock } = rows.get(id)!; return featureOf({ ...state, items: grows.get(id) }, id, { properties: { lockVersion: lock } } as MapFeature) }
  const keeper = new Keeper({
    known: (id) => known.find((one) => one.properties.id === id),
    learnt: (features, removed) => { known = [...known.filter(({ properties: { id } }) => !removed.includes(id) && !features.some((one) => one.properties.id === id)), ...features] },
    show() {},
    send: (_, ops): Promise<Answer> => {
      sent.push(structuredClone(ops))
      const keys: Record<string, number> = {}
      const touched = ops.flatMap((op) => {
        if (op.op === 'create') {
          rows.set(keys[op.key] = ++last, { state: op.feature, lock: 0 })
          grows.set(last, op.items ?? [])
          return [last]
        }
        if (op.op !== 'save') return []
        const row = rows.get(op.id)!
        Object.assign(row, { state: { ...row.state, ...op.feature }, lock: row.lock + 1 })
        if (op.items) { assert.deepEqual(op.items_were, grows.get(op.id)); grows.set(op.id, op.items) }
        return [op.id]
      })
      return Promise.resolve({ is: 'done', features: touched.map(told), removed: [], keys })
    },
  }, new UndoHistory({ limit: Infinity }), new Shelf(nowhere, 1, 1))
  const quiet = async () => { for (let i = 0; i < 6; i++) { await keeper.outbox.settled(); await new Promise((resolve) => setTimeout(resolve, 1)) } }
  const shown = (id: number) => stateOf(keeper.outbox.overlay(known).find((one) => one.properties.id === id)!)
  return { keeper, grows, sent, quiet, shown }
}

test('a patch drawn, composed, moved and undone: beside its columns, with what it was changed from', async () => {
  const { keeper, grows, sent, quiet, shown } = land()
  const born = keeper.fresh()
  keeper.do('le tapis', [{ is: 'made', id: born, state: patch({ items: GARLIC }) }])
  // Before any answer: the first one is not asked again as if someone else had composed it.
  keeper.do('une espèce de plus', [edited(born, shown(born), { ...shown(born), items: TWO })!])
  await quiet()
  const id = keeper.idOf(born)
  assert.deepEqual([keeper.get().asked, grows.get(id)], [[], TWO])
  assert.ok(sent.flat().every((op) => !('feature' in op) || !('items' in op.feature)), 'never among the columns')

  keeper.do('le nom', [edited(id, shown(id), { ...shown(id), name: 'Sous le pommier' })!])
  await quiet()
  assert.ok(!('items' in sent.at(-1)![0]), 'a name leaves what grows there alone')
  assert.equal(await keeper.go(-2), 2)
  await quiet()
  assert.deepEqual([grows.get(id), shown(id).name], [GARLIC, null])
  assert.equal(await keeper.go(2), 2)
  await quiet()
  assert.deepEqual([grows.get(id), shown(id).name], [TWO, 'Sous le pommier'])
  assert.deepEqual(without(TWO, '25:', ground), GARLIC)
})

// ---- What the 3D stands --------------------------------------------------------------------

const input = (speciesId: number): GrowthInputs => ({ speciesId, varietyId: null, name: `n${speciesId}`, strata: 'ground_cover' }) as unknown as GrowthInputs
const line = (speciesId: number, quantity: number) => ({ ...input(speciesId), quantity, shown: quantity })
const kin = (own: Partial<Kin>): Kin => ({ of: () => undefined, inputs: () => null, lines: () => null, looks: () => [], composed: () => false, drawnAs: () => undefined, ...own })
const stands = (own: Record<string, unknown>) => ({ plants: [], patches: [], hedges: [], ...own }) as unknown as GrowingPlantsData

test('a patch composed here stands so at once; the figures of the server stay once it says the same', () => {
  const data = stands({ patches: [{ id: 7, name: null, ring: RING, lines: [line(31, 71)] }] })
  const composed = kin({ composed: () => true, lines: () => [line(31, 36), line(25, 36)] })
  assert.deepEqual(grownAs(data, [featureOf(patch(), 7)], composed).patches[0].lines.map(({ speciesId, quantity }) => [speciesId, quantity]), [[31, 36], [25, 36]])
  const near = kin({ composed: () => true, lines: () => [line(31, 70)] })
  assert.equal(grownAs(data, [featureOf(patch(), 7)], near).patches[0], data.patches[0], 'nothing to stand again')
})

test('a hedge takes its rows, its spacing and its species at once', () => {
  const HEDGE = [[4.96, 50.31], [4.961, 50.31]]
  const hedge = (properties: Record<string, unknown>) => featureOf(patch({ layer: 'structures', kind: 'hedge', geometry: { type: 'LineString', coordinates: HEDGE }, properties }), 9)
  const growth = { kind: 'hedge', strata: 'shrub', heightM: 3, widthM: 1.8, maturityYears: 6, rows: 2, spacingM: 1, rowGapM: 0.6 }
  const data = stands({ hedges: [{ id: 9, kind: 'hedge', name: null, line: HEDGE, growth, looks: [input(7)], plantedOn: null, planned: true }] })
  assert.equal(grownAs(data, [hedge({ rows: 2, spacing_m: 1 })], kin({})).hedges![0], data.hedges![0])
  const [one] = grownAs(data, [hedge({ rows: 3, spacing_m: 0.5 })], kin({ composed: () => true, looks: () => [input(8), input(12)] })).hedges!
  assert.deepEqual([one.growth.rows, one.growth.spacingM, one.looks.map(({ speciesId }) => speciesId)], [3, 0.5, [8, 12]])
})
