import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canopyShare, crownOverWater, distanceTicks, emptyStretch, groundDrop, groundHeight, labelRows, lineParam, midSentence,
  keyLines, noonShadow, noonSunInSection, parseLineParam, personSpot, plantShape, plantTag, sectionLayout, tallestAt, winterShadow, type SectionData, type SectionPlant,
} from '../../../app/frontend/map/section/section.ts'

const tree = (id: number, d: number, sizes: Partial<Record<'today' | 'year5' | 'year15' | 'year30', { h: number; s: number }>>): SectionPlant => ({
  id, name: `Arbre ${id}`, strata: 'canopy', d, offset: 0, z: 100,
  adult: { h: 20, s: 10 },
  sizes: { today: null, year5: null, year15: null, year30: null, ...sizes },
})

const data = (over: Partial<SectionData> = {}): SectionData => ({
  line: [[4.9, 50.3], [4.9, 50.301]],
  lengthM: 100, corridorM: 6, origin: '2026-01-01',
  moments: [{ key: 'today', year: null, calendarYear: 2026 }],
  relief: 'terrain',
  ground: [{ d: 0, z: 104 }, { d: 50, z: 102 }, { d: 100, z: 100 }],
  plants: [], crossings: [], bearing: 0,
  ...over,
})

test('the ground between samples is read on the straight line joining them; null without relief', () => {
  assert.equal(groundHeight(data(), 25), 103)
  assert.equal(groundHeight(data(), 75), 101)
  assert.equal(groundHeight(data({ ground: [{ d: 0, z: null }, { d: 100, z: null }] }), 40), null)
})

test('true scale by default: taller, then narrower and centred, never stretched', () => {
  const short = sectionLayout(data({ lengthM: 40, plants: [tree(1, 10, { year30: { h: 12, s: 8 } })] }), 640, 300)
  assert.ok(Math.abs(short.exaggeration - 1) < 1e-9)
  const long = sectionLayout(data({ lengthM: 500, plants: [tree(1, 10, { year30: { h: 12, s: 8 } })] }), 640, 300)
  assert.ok(Math.abs(long.exaggeration - 1) < 1e-9)
  // A short line with a tall tree: the sheet grows, then narrows around the middle.
  const tall = sectionLayout(data({ lengthM: 20, plants: [tree(1, 10, { year30: { h: 25, s: 8 } })] }), 640, 300)
  assert.ok(Math.abs(tall.exaggeration - 1) < 1e-9)
  assert.equal(tall.height, 300 * 1.6)
  assert.ok(Math.abs(tall.x(0) - (640 - tall.x(20))) < 1, 'centred')
})

test('the names under the ground make room in the soil', () => {
  const bare = sectionLayout(data(), 640, 300)
  const named = sectionLayout(data(), 640, 300, { labelRows: 2 })
  assert.ok(named.base < bare.base)
})

test('the key of the numbers wraps, three lines at most', () => {
  const entries: [string, string][] = Array.from({ length: 30 }, (_, i) => [String(100 + i), 'pommier'])
  const lines = keyLines(entries, 60)
  assert.equal(lines.length, 3)
  assert.ok(lines[2].endsWith('…'))
  assert.deepEqual(keyLines([['1', 'tilleul'], ['2', 'noisetier']], 60), ['1 tilleul · 2 noisetier'])
  assert.equal(plantTag({ number: 120, code: 'TilCor' }), '120')
  assert.equal(plantTag({ code: 'TilCor' }), 'TilCor')
})

test('stretched on request: a long section still shows its trees (and says so)', () => {
  const long = sectionLayout(data({ lengthM: 500, plants: [tree(1, 10, { year30: { h: 12, s: 8 } })] }), 640, 300, { stretch: true })
  assert.ok(long.exaggeration > 2)
  // The lowest ground sits on the base line, higher ground above it.
  assert.ok(long.y(104) < long.y(100))
})

test('a tree stands on its trunk under an ellipse of crown; a shrub is a dome on the ground', () => {
  const layout = sectionLayout(data(), 640, 300)
  const t = plantShape({ strata: 'canopy', d: 50, z: 102 }, { h: 15, s: 10 }, layout)
  assert.equal(t.kind, 'tree')
  assert.ok(t.trunk > 0)
  assert.ok(Math.abs(t.cy + t.ry - (t.foot - t.trunk)) < 1e-6)
  assert.ok(Math.abs(t.top - (t.foot - 15 * layout.sy)) < 1e-6)
  const s = plantShape({ strata: 'shrub', d: 50, z: 102 }, { h: 2, s: 2 }, layout)
  assert.equal(s.kind, 'dome')
  assert.equal(s.cy, s.foot)
})

test('the canopy closes as crowns grow: overlapping crowns are counted once', () => {
  const d = data({
    plants: [
      tree(1, 20, { year5: { h: 5, s: 4 }, year30: { h: 20, s: 30 } }),
      tree(2, 40, { year5: { h: 5, s: 4 }, year30: { h: 20, s: 30 } }),
    ],
  })
  assert.ok(Math.abs(canopyShare(d, 'year5') - 0.08) < 1e-9)
  // [5, 35] and [25, 55] → 50 m of 100.
  assert.ok(Math.abs(canopyShare(d, 'year30') - 0.5) < 1e-9)
  assert.equal(canopyShare(d, 'today'), 0)
  assert.equal(tallestAt(d, 'year30')?.plant.id, 1)
})

test('a crown reaching over the swale is told; the ground drop and the noon sun follow the line', () => {
  const d = data({
    plants: [tree(1, 20, { year15: { h: 14, s: 12 } })],
    crossings: [{ id: 9, layer: 'water', kind: 'swale', name: 'Baissière', from: 24, to: 24 }],
  })
  assert.equal(crownOverWater(d, 'year15')?.crossing.id, 9)
  assert.equal(crownOverWater(d, 'year5'), null)
  assert.equal(groundDrop(d), 4)
  // Drawn south to north: the noon sun comes from the start, higher in June than in December.
  const sun = noonSunInSection(0, 50.3)
  assert.equal(sun?.from, 'start')
  assert.ok(sun!.june > sun!.december)
  assert.ok(Math.abs(sun!.june - (90 - (50.3 - 23.44))) < 1e-6)
  assert.equal(noonSunInSection(90, 50.3), null)
  assert.equal(noonSunInSection(180, 50.3)?.from, 'end')
})

test('axis ticks are round; labels move to another row rather than overlap', () => {
  assert.deepEqual(distanceTicks(100), [0, 20, 40, 60, 80, 100])
  assert.deepEqual(distanceTicks(37).slice(0, 3), [0, 10, 20])
  assert.deepEqual(labelRows([{ x: 10, width: 40 }, { x: 30, width: 40 }, { x: 100, width: 40 }]), [0, 1, 0])
})

test('the line travels in an editor link and comes back', () => {
  const line: [number, number][] = [[4.9415, 50.3064], [4.9421, 50.3069]]
  assert.deepEqual(parseLineParam(lineParam(line)), line)
  assert.equal(parseLineParam('4.9,50.3'), null)
  assert.equal(parseLineParam('a,b;c,d'), null)
})

test('the December noon shadow reaches far to the north, and names what it falls on', () => {
  const sun = noonSunInSection(0, 50.3)!
  const shadow = noonShadow({ d: 20 }, 10, sun, 'december')
  assert.ok(shadow.to > shadow.from, 'drawn south to north: the shadow goes towards the end')
  assert.ok(Math.abs(shadow.reach - 10 / Math.tan((sun.december * Math.PI) / 180)) < 1e-9)
  assert.ok(shadow.reach > noonShadow({ d: 20 }, 10, sun, 'june').reach * 4)
  const d = data({
    plants: [tree(1, 20, { year30: { h: 10, s: 8 } })],
    crossings: [{ id: 3, layer: 'structures', kind: 'bed', name: 'Potager', from: 40, to: 48 }],
  })
  const winter = winterShadow(d, 'year30', 50.3)
  assert.equal(winter?.reaches?.name, 'Potager')
  assert.equal(winterShadow(d, 'today', 50.3), null)
})

test('a long stretch with no crown is told; a common name is written in lower case mid-sentence', () => {
  assert.deepEqual(emptyStretch(data({ plants: [tree(1, 10, {})] })), { from: 15, to: 100 })
  assert.equal(emptyStretch(data({ plants: [tree(1, 30, {}), tree(2, 60, {}), tree(3, 90, {})] })), null)
  assert.equal(midSentence({ name: 'Châtaignier' }), 'châtaignier')
  assert.equal(midSentence({ name: 'Castanea sativa', latinName: 'Castanea sativa' }), 'Castanea sativa')
})

test('someone stands for scale in the first half of the line, clear of the trees and out of the water', () => {
  assert.equal(personSpot(data()), 4)
  const crowded = data({
    plants: [tree(1, 4, {}), tree(2, 10, {})],
    crossings: [{ id: 9, layer: 'water', kind: 'pond', name: 'Mare', from: 15, to: 22 }],
  })
  const d = personSpot(crowded)
  assert.ok(Math.abs(d - 4) > 5 && Math.abs(d - 10) > 5, 'clear of the crowns')
  assert.ok(d < 14 || d > 23, 'out of the pond')
  assert.ok(d <= 50)
})
