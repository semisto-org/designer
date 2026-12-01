import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { bandHulls, hedgeGrowth, hedgePlantSpots, hedgePlantSpread, hedgeSizeAt, lineLength } from '../../../app/frontend/relief/hedges.ts'
import { scenePlants, type GrowingPlantsData } from '../../../app/frontend/relief/growth.ts'

test('matches the shared cases (the Ruby port HedgeGrowth reads the same)', () => {
  const { cases } = JSON.parse(readFileSync(new URL('../../fixtures/files/hedge_growth_cases.json', import.meta.url), 'utf8'))
  for (const c of cases) {
    const growth = hedgeGrowth(c.input.kind, c.input.properties)
    assert.deepEqual(growth, c.growth)
    for (const s of c.sizes) {
      const size = growth && hedgeSizeAt(growth, s.age)
      if (s.expected == null) assert.equal(size, null)
      else {
        assert.ok(Math.abs(size!.height - s.expected.height) < 1e-5)
        assert.ok(Math.abs(size!.width - s.expected.width) < 1e-5)
      }
    }
  }
})

test('a hedge grows like a shrub row, from young whips to the height it is kept at', () => {
  const g = hedgeGrowth('hedge', { height_m: 2.5 })!
  const heights = [0, 1, 3, 5, 15].map((age) => hedgeSizeAt(g, age)!.height)
  assert.deepEqual([...heights].sort((a, b) => a - b), heights)
  assert.equal(heights[0], 0.5)
  assert.ok(Math.abs(heights[4] - 2.5) < 0.01)
  // On a hedge bank, the noted height is the bank's: the plants keep a hedge's.
  assert.equal(hedgeGrowth('hedge_bank', { height_m: 0.6 })!.heightM, 3)
  assert.equal(hedgeGrowth('swale', {}), null)
})

test('plants stand along the line, on each row, staggered', () => {
  const line = [{ x: 0, y: 0 }, { x: 10, y: 0 }]
  const g = hedgeGrowth('hedge', {})!
  const spots = hedgePlantSpots(line, g)
  assert.equal(spots.length, 11 + 10)
  assert.deepEqual([...new Set(spots.map((s) => s.y))].sort(), [-0.3, 0.3])
  // A long line keeps to the limit, plants further apart.
  assert.ok(hedgePlantSpots([{ x: 0, y: 0 }, { x: 1000, y: 0 }], g, 100).length <= 102)
  assert.ok(hedgePlantSpread(g) >= g.spacingM)
  assert.equal(lineLength(line), 10)
})

test('the band covers the line and its shadow falls away from the sun', () => {
  const [band] = bandHulls([{ x: 0, y: 0 }, { x: 10, y: 0 }], 2)
  const ys = band.map((p) => p.y)
  assert.equal(Math.min(...ys), -1)
  assert.equal(Math.max(...ys), 1)
  const [shadow] = bandHulls([{ x: 0, y: 0 }, { x: 10, y: 0 }], 2, { dx: 0, dy: 1, from: 0, to: 5 })
  assert.equal(Math.max(...shadow.map((p) => p.y)), 6)
})

test('the 3D view grows the hedges with the other plants', () => {
  const meta = { west: 545_000, north: 6_510_000, step: 1.5, cols: 100, rows: 100, cellSizeM: 1 }
  const data: GrowingPlantsData = {
    today: '2026-12-01', origin: '2026-12-01', plants: [], patches: [],
    hedges: [{
      id: 7, kind: 'hedge', name: null, label: 'Haie', line: [[4.9, 50.34], [4.9001, 50.34]],
      growth: hedgeGrowth('hedge', {})!, plantedOn: null, planned: true, plantedLongAgo: false,
      looks: [{ speciesId: 1, varietyId: null, name: 'Aubépine', latinName: 'Crataegus monogyna', foliage: 'deciduous', plantType: 'shrub', flowering: [5], fruiting: [9], look: undefined, crownForm: null }],
    }],
  }
  const plants = scenePlants(meta, data)
  assert.ok(plants.length >= 14)
  assert.ok(plants.every((p) => p.hedge?.[0] === 0 && p.hedge?.[1] === 0 && p.start === 0 && p.heightM === 3))
})
