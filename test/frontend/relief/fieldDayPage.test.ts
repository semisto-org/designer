import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stakesAsked } from '../../../app/frontend/relief/fieldDay/asked.ts'
import { backPages, clipped, frontPage, SHEET, wrap, type Measure, type Op, type PageInput } from '../../../app/frontend/relief/fieldDay/page.ts'
import type { FieldWork } from '../../../app/frontend/relief/fieldDay/types.ts'
import { byLayer, gathered } from '../../../app/frontend/relief/fieldDay/works.ts'

// About as wide as Inter.
const measure: Measure = (text, _font, size) => text.length * size * 0.52

const words: PageInput['words'] = {
  title: 'Piqueter la baissière basse', when: 'Samedi 2 janvier 2027 · Le jardin', count: '', fixed: { none: 'Aucun point fixe.', between: 'De A à B : 50,95 m.', measured: 'Mesuré :' },
  head: { stake: 'Piquet', a: 'Depuis A', b: 'Depuis B', level: 'Niveau', along: 'Le long', plant: 'Plante', measured: 'Mesuré', seen: 'Ce que je vois' },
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

test('the address on the page opens the notebook on its stakes', () => {
  assert.deepEqual(stakesAsked('?hand=stroke&stakes=1327'), [1327])
  assert.deepEqual(stakesAsked('?stakes=4,5,6'), [4, 5, 6])
  assert.equal(stakesAsked('?stakes=abc,-2'), null)
  assert.equal(stakesAsked(''), null)
})
