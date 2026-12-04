import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FIGURE_SIZES, figureKind, figureSpots } from '../../../app/frontend/relief/figures.ts'
import { toLngLat, toMercator, type GridMeta } from '../../../app/frontend/relief/grid.ts'

function metaAround(lng: number, lat: number, cols: number, rows: number, cell = 1): GridMeta {
  const [x, y] = toMercator(lng, lat)
  const step = cell / Math.cos((lat * Math.PI) / 180)
  return { west: x, north: y, step, cols, rows, cellSizeM: cell }
}

const meta = metaAround(4.9, 50.34, 100, 100)
const at = (x: number, y: number) => ({ type: 'Point' as const, coordinates: toLngLat(meta, { x, y }) })

test('a silhouette stands at its point, as the card names it, an adult by default', () => {
  const spots = figureSpots(meta, [
    { geometry: at(20, 30), properties: { id: 1, kind: 'scale_figure', figure: 'donkey' } },
    { geometry: at(40, 30), properties: { id: 2, kind: 'scale_figure', figure: 'giraffe' } },
    { geometry: at(60, 30), properties: { id: 3, kind: 'note_point' } },
  ])
  assert.deepEqual(spots.map((s) => [s.featureId, s.shape]), [[1, 'donkey'], [2, 'adult']])
  assert.ok(Math.abs(spots[0].x - 20) < 0.01 && Math.abs(spots[0].y - 30) < 0.01)
  assert.equal(figureKind(undefined), 'adult')
})

test('a group is twenty people, a few children among them, standing loosely around its point, the same way each time', () => {
  const feature = { geometry: at(50, 50), properties: { id: 7, kind: 'scale_figure', figure: 'group' } }
  const spots = figureSpots(meta, [feature])
  assert.equal(spots.length, 20)
  assert.ok(spots.every((s) => s.featureId === 7 && Math.hypot(s.x - 50, s.y - 50) < 4.5))
  assert.ok(spots.some((s) => s.shape === 'child'))
  assert.deepEqual(figureSpots(meta, [feature]), spots)
})

test('a silhouette rejected, still a draft or taken away stands no more; sizes are real', () => {
  const spots = figureSpots(meta, [
    { geometry: at(20, 30), properties: { id: 1, kind: 'scale_figure', status: 'draft' } },
    { geometry: at(20, 30), properties: { id: 2, kind: 'scale_figure', removed_on: '2026-01-01' } },
  ])
  assert.equal(spots.length, 0)
  assert.equal(FIGURE_SIZES.adult.height, 1.75)
  assert.ok(FIGURE_SIZES.chicken.height < FIGURE_SIZES.sheep.height)
})
