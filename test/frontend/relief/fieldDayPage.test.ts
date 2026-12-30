import assert from 'node:assert/strict'
import { test } from 'node:test'
import { partAsked, stakesAsked } from '../../../app/frontend/relief/fieldDay/asked.ts'
import { spread } from '../../../app/frontend/relief/fieldDay/crowd.ts'
import { backPages, clipped, frontPage, SHEET, wrap, type Measure, type Op, type PageInput } from '../../../app/frontend/relief/fieldDay/page.ts'
import { idsText, runsOf } from '../../../app/frontend/relief/fieldDay/runs.ts'
import type { FieldWork } from '../../../app/frontend/relief/fieldDay/types.ts'
import { aboutOf, byLayer, gathered, stakings } from '../../../app/frontend/relief/fieldDay/works.ts'

// About as wide as Inter.
const measure: Measure = (text, _font, size) => text.length * size * 0.52

const words: PageInput['words'] = {
  title: 'Piqueter la baissière basse', when: 'Samedi 2 janvier 2027 · Le jardin', count: '36,55 m à plat', part: null, alert: null,
  fixed: { none: 'Aucun point fixe.', between: 'De A à B : 50,95 m.', measured: 'Mesuré :', hook: (point) => (point.trunk ? 'à l’écorce' : null) },
  head: { n: 'Piquet', a: 'Depuis A', b: 'Depuis B', level: 'Niveau', along: 'Au sol', plant: 'Plante', measured: 'Mesuré', seen: 'Ce que je vois' },
  unit: { a: 'm à plat (tendu)', b: 'm à plat (tendu)', along: 'm' }, sight: ([a, b]) => `vise ${a} et ${b}`,
  metres: (m) => m.toFixed(2).replace('.', ','), level: (m) => `${Math.round(m * 100)} cm`, foot: ['Rubans tenus à plat.', 'Niveaux sûrs à 10 cm près.'], downhill: 'descend de 4 %', contours: 'une courbe tous les 25 cm', north: 'N',
  order: { title: "Dans l'ordre", steps: Array.from({ length: 7 }, (_, i) => `Étape ${i + 1} : ${'marche le long de la ligne et regarde '.repeat(3)}`) },
  doubts: { title: 'Ce que la carte ne sait pas' }, notes: { title: 'Ce que je vois', back: 'De retour, scanne ce carré.' }, brand: 'Semisto Terranova',
}
function input(count: number, extra: Partial<PageInput['staking']> = {}): PageInput {
  const spots = Array.from({ length: count }, (_, i): [number, number] => [i * 4, Math.sin(i / 3) * 5])
  return {
    words,
    staking: {
      features: [{ id: 7, kind: 'swale', layer: 'water', planned: true, lockVersion: 0 }], label: 'Baissière basse', shape: 'line', spacing: 5, spacings: [2, 3, 5, 10], rounded: false,
      stakes: spots.map((_, i) => ({ n: i + 1, lng: 0, lat: 0, along: i * 4, ground: i * 4, level: 0.01 * i, a: { m: 20 + i }, b: { m: 30 - i / 2 } })),
      fixed: { a: { key: '1', featureId: 1, kind: 'building', label: 'coin sud-est de « La maison »', lng: 0, lat: 0 }, b: { key: '2', featureId: 2, kind: 'existing_tree', label: 'Vieux noyer', lng: 0, lat: 0 }, between: 50.95 },
      candidates: [], levelLine: true, kept: false, changed: false, ...extra,
    },
    sketch: {
      box: [-20, -25, count * 4 + 5, 30], line: spots, closed: false, stakes: spots, a: [-10, 20], b: [30, 25],
      things: [{ id: 1, kind: 'building', layer: 'existing', name: 'La maison', shape: 'area', points: [[-14, 20], [-10, 20], [-10, 26], [-14, 26]] }, { id: 9, kind: 'path', layer: 'access', shape: 'line', points: [[-90, 0], [200, 3]] }],
      contours: [{ z: 201, points: [[-100, 0], [0, 4], [150, 8]] }], contourStep: 0.25, downhill: { bearing: 190, pct: 4 },
    },
    doubts: ['fixed', 'level', 'soil', 'water_path', 'cables'].map((key) => ({ key, title: `Doute ${key}`, body: 'Une phrase assez longue pour tenir sur deux lignes au moins, avec ce qu’il faut aller voir et comment on le mesure sans outil.', moment: 'Un jour sans vent.' })),
    code: Array.from({ length: 29 }, (_, r) => Array.from({ length: 29 }, (_, c) => (r + c) % 2 === 0)),
  }
}
const onSheet = (ops: Op[]) => {
  for (const op of ops) {
    const spots: Array<[number, number]> = op.op === 'line' ? op.points : [[op.x, op.y]]
    for (const [x, y] of spots) assert.ok(x >= 0 && x <= SHEET.width && y >= 0 && y <= SHEET.height, `${JSON.stringify(op).slice(0, 120)}`)
  }
}

test('everything lies on the sheet, from four stakes to twenty-four', () => {
  for (const count of [4, 9, 13, 18, 24]) {
    const page = input(count)
    const [front, behind] = [frontPage(page, measure), backPages(page, measure)]
    for (const side of [front, ...behind]) onSheet(side)
    const texts = front.flatMap((op) => (op.op === 'text' ? [op] : []))
    // Every stake has its line, with both tapes.
    for (let n = 1; n <= count; n++) assert.ok(texts.some((op) => op.text === String(n)), `stake ${n}`)
    assert.equal(texts.filter((op) => /^2\d,00$/.test(op.text) && op.bold).length > 0, true)
    // The last line of the foot is above the edge of the paper, and nothing of the table is under it.
    assert.ok(Math.max(...texts.map((op) => op.y)) <= SHEET.height - SHEET.margin + 4)
    // Room is always left to write, on a sheet more when the words take it all.
    assert.ok(behind.length <= 2)
    assert.ok(behind.at(-1)!.filter((op) => op.op === 'line' && op.points.length === 2 && op.ink === 'rule').length >= 4)
  }
})

test('no fixed point: the page says it, and has no column of tapes', () => {
  const texts = frontPage(input(6, { fixed: {} }), measure).flatMap((op) => (op.op === 'text' ? [op.text] : []))
  assert.ok(texts.includes('Aucun point fixe.'))
  assert.ok(!texts.includes('Depuis A'))
})

const textsOf = (ops: Op[]) => ops.flatMap((op) => (op.op === 'text' ? [op] : []))

test('a tape says what it reads held level and pulled tight, and the stake it starts from when that is not A or B', () => {
  const page = input(4)
  page.staking.stakes[0].a = { m: 83.24, taut: 84.02 }
  page.staking.stakes[2] = { ...page.staking.stakes[2], a: { m: 9.1, from: 2 }, b: { m: 12.4, taut: 12.6, from: 1 } }
  page.staking.stakes[3] = { ...page.staking.stakes[3], a: { m: 4, from: 3 }, b: undefined, sight: [2, 3], ground: 12.75 }
  const ops = frontPage(page, measure)
  onSheet(ops)
  const texts = textsOf(ops)
  const taut = texts.find((op) => op.text === '(84,02)')!
  const flat = texts.find((op) => op.text === '83,24' && op.y === taut.y)!
  assert.ok(flat.size > taut.size && flat.bold)
  // In its own column, clear of the figure held level.
  assert.ok(taut.x - measure(taut.text, 'sans', taut.size, false) > flat.x)
  assert.ok(texts.some((op) => op.text === 'vise 2 et 3'))
  assert.ok(texts.some((op) => op.text === '12,75'), 'the ground, not the flat distance along the line')
  const row = texts.find((op) => op.text === '9,10')!.y
  assert.ok(texts.some((op) => op.text === '2' && op.y === row && op.font === 'hand'))
})

test('a page of a long line keeps the numbers of its stakes, and says which page it is', () => {
  const page = input(6)
  page.staking.stakes.forEach((stake, i) => { stake.n = 22 + i })
  page.words = { ...words, part: 'page 2 sur 4', alert: 'Attention : une conduite est tout près.' }
  const texts = textsOf(frontPage(page, measure)).map((op) => op.text.replaceAll('\u00a0', ' '))
  for (const text of ['22', '27', 'page 2 sur 4', 'Attention : une conduite est tout près.']) assert.ok(texts.includes(text), text)
  assert.ok(!texts.includes('1'))
})

test('the line on paper passes through its stakes, corners included', () => {
  for (const shape of ['line', 'corners'] as const) {
    const ink = frontPage(input(6, { shape }), measure).find((op) => op.op === 'line' && op.ink === 'ink' && op.width === 0.7)
    assert.ok(ink && ink.op === 'line' && !ink.soft)
  }
})

test('a mark that would hide a stake steps aside', () => {
  const page = input(9)
  page.sketch.b = page.sketch.stakes[8]
  const texts = textsOf(frontPage(page, measure))
  const last = texts.find((op) => op.text === '9' && op.halo)!
  const mark = texts.find((op) => op.text === 'B' && op.ink === 'paper' && op.y < last.y + 40 && op.y > last.y - 40)!
  assert.ok(Math.hypot(mark.x - last.x, mark.y - last.y) > 4)
})

test('a trunk says where to hold the tape; a long name is written smaller, not cut', () => {
  const page = input(4)
  page.staking.fixed.b = { ...page.staking.fixed.b!, trunk: true, label: 'Vieux pommier en espalier, côté ouest' }
  const texts = textsOf(frontPage(page, measure)).map((op) => op.text)
  assert.ok(texts.includes('à l’écorce'))
  assert.ok(texts.includes('Vieux pommier en espalier, côté ouest'))
})

test('a line of the sketch stops at its frame', () => {
  const box = { x0: 0, y0: 0, x1: 10, y1: 10 }
  assert.deepEqual(clipped([[-5, 5], [15, 5]], box), [[[0, 5], [10, 5]]])
  assert.deepEqual(clipped([[20, 20], [30, 30]], box), [])
  assert.equal(clipped([[5, 5], [5, 20], [8, 20], [8, 5]], box).length, 2)
})

test('a sign never starts a line alone', () => {
  const lines = wrap('Mesure de A : 12 m « ici » maintenant !', 12, (text) => text.length)
  for (const line of lines) assert.ok(!/^[:!»]/.test(line) && !/«$/.test(line), JSON.stringify(lines))
})

const work = (key: string, layer: string, kind: string, extra: Partial<FieldWork> = {}): FieldWork => ({ key, layer, kind, label: key, count: 2, done: 0, featureIds: [1], todoIds: [1], stakeIds: [1], state: 'now', ...extra })

test('the works are read in the order one makes a garden', () => {
  const list = [work('a', 'plants', 'plant'), work('b', 'structures', 'bench'), work('c', 'water', 'pond'), work('d', 'animals', 'coop')]
  assert.deepEqual(byLayer(list).map(({ step, works }) => [step, works.map((w) => w.key)]), [['water', ['c']], ['structures', ['b', 'd']], ['plants', ['a']]])
})

test('many kinds of plants make one line for what they wait for, few stay one by one', () => {
  const dormant = (n: number) => Array.from({ length: n }, (_, i) => work(`p${i}`, 'plants', 'plant', i % 2 ? { state: 'wait', waits: { reason: 'digging', work: 'La mare', count: 1 } } : {}))
  assert.equal(gathered(dormant(3), String).length, 3)
  const lines = gathered([work('w', 'water', 'swale'), ...dormant(8)], (count, species) => `${count} · ${species}`)
  assert.deepEqual(lines.map((l) => l.label), ['w', '8 · 4', '8 · 4'])
  assert.equal(lines[2].waits?.count, 4)
})

test('a line of the list says how many of each, and stands where its first plant stood', () => {
  const plant = (key: string, ids: number[], extra: object = {}) => ({ key, phaseId: null, kind: 'plant', layer: 'plants', label: `${key} × ${ids.length}`, species: key, count: ids.length, done: 0, featureIds: ids, todoIds: ids, stakeIds: ids, state: 'now', ...extra }) as FieldWork
  const swale = { key: 'swale', phaseId: null, kind: 'swale', layer: 'water', label: 'Baissière', count: 1, done: 0, featureIds: [99], todoIds: [99], stakeIds: [99], state: 'wait' } as FieldWork
  const later = plant('Consoude', [20], { state: 'wait', waits: { reason: 'season', month: 'mars' } })
  const lines = gathered([plant('Pommier', [1]), plant('Aulne', [2, 3, 4]), plant('Cassis', [5]), plant('Sureau', [6, 7], { todoIds: [7] }), swale, later], (count, species) => `${count} · ${species}`)
  assert.deepEqual(lines.map((l) => l.label), ['7 · 4', 'Baissière', 'Consoude × 1'])
  assert.deepEqual(lines[0].each, [{ name: 'Aulne', count: 3 }, { name: 'Cassis', count: 1 }, { name: 'Pommier', count: 1 }, { name: 'Sureau', count: 1 }])
})

test('every line and every plant of the list can be staked, none is left out', () => {
  const work = (extra: object) => ({ key: 'x', phaseId: null, kind: 'swale', layer: 'water', label: 'Baissière × 2', count: 2, done: 0, featureIds: [], todoIds: [], stakeIds: [], state: 'now', ...extra }) as FieldWork
  assert.deepEqual(stakings(work({})), [])
  assert.deepEqual(stakings(work({ stakeIds: [4] })), [{ ids: [4] }])
  assert.deepEqual(stakings(work({ stakeIds: [4, 5], lines: [{ id: 4, label: 'La haute' }, { id: 5, label: 'La basse' }] })), [{ ids: [4], line: 'La haute' }, { ids: [5], line: 'La basse' }])
  const many = Array.from({ length: 500 }, (_, i) => i + 1)
  const goes = stakings(work({ kind: 'plant', layer: 'plants', stakeIds: many }))
  assert.deepEqual(goes.map(({ ids, rank }) => [ids.length, rank]), [[240, 'first'], [240, 'next'], [20, 'next']])
  assert.deepEqual(goes.flatMap(({ ids }) => ids), many)
  assert.deepEqual(stakings(work({ kind: 'plant', layer: 'plants', stakeIds: many.slice(0, 47), nowIds: [1, 2] })), [{ ids: [1, 2] }])
})

test('the address on the page opens the notebook on its stakes', () => {
  assert.deepEqual(stakesAsked('?hand=stroke&stakes=1327'), [1327])
  assert.deepEqual(stakesAsked('?stakes=4,5,6'), [4, 5, 6])
  assert.deepEqual(stakesAsked('?stakes=1201-1204,1230'), [1201, 1202, 1203, 1204, 1230])
  assert.equal(stakesAsked('?stakes=1-999999')!.length, 240)
  assert.equal(partAsked('?stakes=4&part=2'), 2)
  assert.equal(partAsked('?stakes=4&part=x'), null)
  assert.equal(stakesAsked('?stakes=abc,-2'), null)
  assert.equal(stakesAsked(''), null)
})

test('numbers one after the other are said by their ends, whichever way one walks', () => {
  assert.deepEqual(runsOf([9, 10, 11, 8, 7, 6, 3]), [[9, 10, 11], [8, 7, 6], [3]])
  const ids = [1201, 1202, 1203, 1230, 1228, 1227]
  assert.equal(idsText(ids), '1201-1203,1230,1228,1227')
  assert.deepEqual(stakesAsked(`?stakes=${idsText(ids)}`), ids)
})

test('the corners of one house step apart until a finger can choose one', () => {
  const spots = [{ x: 400, y: 300 }, { x: 408, y: 303 }, { x: 400, y: 300 }, { x: 420, y: 296 }, { x: 900, y: 80 }]
  spread(spots, 46)
  for (let i = 0; i < spots.length; i++) for (let k = i + 1; k < spots.length; k++) assert.ok(Math.hypot(spots[i].x - spots[k].x, spots[i].y - spots[k].y) >= 44, `${i} and ${k}`)
  assert.deepEqual(spots[4], { x: 900, y: 80 }, 'one alone stays on its spot')
})

test('a line of one\'s own is about no element, and the list still reads it', () => {
  assert.deepEqual(aboutOf({ features: [{ id: 4, kind: 'swale', label: 'Baissière' }] }), [4])
  assert.deepEqual(aboutOf({ features: [] }), [])
  assert.deepEqual(aboutOf({}), [], 'an older server leaves an empty list out')
})
