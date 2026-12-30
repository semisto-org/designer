import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as model from '../../../app/frontend/components/plants/review/model.ts'
import type { Evidence, FieldSpecs, MergeTarget, ReviewSheet, SheetField } from '../../../app/frontend/components/plants/review/types.ts'

const spec: FieldSpecs = { exposures: { kind: 'many', main: true }, height_max_m: { kind: 'metres', main: true }, flowering_months: { kind: 'months', main: true }, strata: { kind: 'one', main: true } }
const says = (page: Evidence['page'], value: Evidence['value'], relation: Evidence['relation']): Evidence =>
  ({ page, source: page.split('_')[0], url: null, value, excerpt: null, citable: page !== 'pfaf', relation })
const field = (name: string, value: SheetField['value'], state: SheetField['state'], ...evidence: Evidence[]): SheetField => ({ field: name, value, state, evidence })
const sheet = (id: number, fields: SheetField[], extra: Partial<ReviewSheet> = {}) =>
  ({ id, latinName: `Plante ${id}`, outcome: null, naming: null, doubtfulName: false, fields, decisions: {}, ...extra }) as ReviewSheet

test('a line offers the sheet first, each other value once, and never what PFAF says', () => {
  const f = field('height_max_m', 1, 'decide', says('wikipedia_en', 0.6, 'differs'), says('wikipedia_fr', 0.6, 'differs'), says('pfaf', 0.9, 'differs'))
  const options = model.optionsOf(f, spec.height_max_m)
  assert.deepEqual(options.map((o) => o.value), [1, 0.6])
  assert.equal(options[1].by.length, 2)
  assert.deepEqual(model.compared(f).map((e) => e.value), [0.9])
})

test('a list can be joined with the one of the page, months in order', () => {
  const f = field('flowering_months', [7, 8], 'decide', says('wikipedia_en', [5, 6, 7], 'adds'))
  assert.deepEqual(model.optionsOf(f, spec.flowering_months).map((o) => o.value), [[7, 8], [5, 6, 7], [5, 6, 7, 8]])
  const empty = field('exposures', [], 'decide', says('wikipedia_en', ['sun'], 'adds'))
  assert.equal(model.optionsOf(empty, spec.exposures).length, 2)
})

test('the lines go from what is in question to what nobody says, and the next one goes round', () => {
  const s = sheet(1, [field('a', 1, 'open'), field('b', 1, 'decide'), field('c', 1, 'ok'), field('d', 1, 'decide')], { decisions: { fields: { b: { value: 1, how: 'keep' } } } })
  assert.deepEqual(model.linesOf(s, null), ['b', 'd', 'c', 'a'])
  assert.equal(model.leftOf(s), 1)
  const steps = model.linesOf(s, null).map((line) => ({ id: 1, line }))
  assert.deepEqual(model.nextToSettle(steps, [s], 1, 'c'), { id: 1, line: 'd' })
  assert.deepEqual(model.neighbourStep(steps, 1, 'b', -1), { id: 1, line: 'b' })
  assert.deepEqual(model.neighbourStep(steps, 1, null, 1), { id: 1, line: 'b' })
})

test('a doubtful name comes first, and offers the species the catalogue has', () => {
  const naming = { status: 'synonym' as const, suggestedName: 'Salvia nemorosa', family: null, key: 7, existing: null }
  const s = sheet(1, [field('a', 1, 'open')], { doubtfulName: true, naming })
  assert.deepEqual(model.linesOf(s, null), [model.NAME, 'a'])
  assert.equal(model.isSettled(s, model.NAME), false)
  assert.deepEqual(model.nameOptions(s).map((o) => o.act), ['rename', 'keep'])
  const twin = { ...s, naming: { ...naming, existing: { id: 9, latinName: 'Salvia nemorosa', commonName: null } } }
  assert.deepEqual(model.nameOptions(twin)[0].naming, { act: 'merge', target_id: 9 })
  assert.equal(model.isSettled({ ...s, decisions: { naming: { act: 'keep' } } }, model.NAME), true)
})

test('merging shows only what differs, and keeps the catalogue unless it is silent', () => {
  const s = sheet(1, [field('height_max_m', 1, 'open'), field('exposures', ['sun', 'shade'], 'open'), field('strata', 'shrub', 'decide'), field('flowering_months', [5], 'open')],
    { decisions: { naming: { act: 'merge', target_id: 9 } } })
  const target = { id: 9, latinName: 'X', commonName: null, slug: '9', values: { height_max_m: 1, exposures: ['sun'], strata: null, flowering_months: [5, 6] } } as MergeTarget
  assert.deepEqual(model.mergeFields(s, target), ['exposures', 'strata'])
  assert.deepEqual([model.mergePick(s, target, 'exposures'), model.mergePick(s, target, 'strata')], ['kept', 'this'])
  assert.deepEqual(model.mergeOptions(s, target, 'exposures').map((o) => o.pick), ['kept', 'this'])
  assert.equal(model.leftOf(s), 1 - 1, 'nothing blocks a merge')
})

test('« Par champ » leaves out what is done or merged', () => {
  const f = field('strata', 'shrub', 'decide')
  const sheets = [sheet(1, [f]), sheet(2, [f], { outcome: 'published' }), sheet(3, [f], { decisions: { naming: { act: 'merge', target_id: 1 } } }), sheet(4, [field('strata', 'shrub', 'ok')])]
  assert.deepEqual(model.sheetsToSettle(sheets, 'strata').map((s) => s.id), [1])
})

test('a passage is found again in its paragraph, even cut short', () => {
  const text = 'A perennial herb. It grows to 60 cm tall. Flowers in June.'
  const cut = model.pieces(text, [{ field: 'height_max_m', excerpt: 'It grows to 60 cm tall.' }, { field: 'spread_max_m', excerpt: 'It grows to…' }])
  assert.equal(cut.map((p) => p.text).join(''), text)
  assert.deepEqual(cut.map((p) => p.fields), [[], ['height_max_m', 'spread_max_m'], ['height_max_m'], []])
  assert.equal(model.pieces(text, []).length, 1)
})

test('sizes and numbers are read as people write them', () => {
  assert.equal(model.sizeIn('growing 30–60 cm tall'), 0.6)
  assert.equal(model.sizeIn('mesure 2,5 mètres'), 2.5)
  assert.equal(model.sizeIn('a tall herb'), null)
  assert.equal(model.readNumber('0,6', 'metres'), 0.6)
  assert.equal(model.readNumber('14', 'zone'), null)
  assert.equal(model.readNumber('4,5', 'rating'), null)
  assert.equal(model.readNumber('', 'years'), null)
})

test('what arrives while one reads never undoes what one did', () => {
  const mine = [
    model.normalized(sheet(1, [field('strata', 'shrub', 'open')], { reviewId: 11, decisions: { fields: { strata: { value: 'shrub', how: 'keep' } } } })),
    model.normalized(sheet(2, [], { reviewId: 12, outcome: 'published' })),
    model.normalized(sheet(3, [], { reviewId: 13, outcome: 'asking' })),
    model.normalized(sheet(4, [], { reviewId: 14 })),
  ]
  const incoming = [
    model.normalized(sheet(1, [field('strata', 'shrub', 'decide', says('wikipedia_en', 'herbaceous', 'differs'))], { reviewId: 11 })),
    model.normalized({ id: null, reviewId: 12, latinName: 'Plante 2', outcome: null } as unknown as ReviewSheet),
  ]
  const joined = model.mergeIncoming(mine, incoming)
  assert.deepEqual(joined.map((s) => [s.id, s.outcome]), [[1, null], [2, 'published'], [3, 'asking']], 'the sheet given back leaves')
  assert.equal(joined[0].fields[0].state, 'decide')
  assert.equal(joined[0].decisions.fields?.strata.how, 'keep')
  assert.equal(incoming[1].id, -12)
})
