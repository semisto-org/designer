import assert from 'node:assert/strict'
import test from 'node:test'
import { frameOf, hoursKey, lines, noonShadow, openingMoment, pathOf, scaleBar, sorted, spreadMarks, wayTo, type LngLat, type Remark } from '../../../app/frontend/diagnosis/model.ts'

const M = 1 / 111_320
const remark = (key: string, now: boolean, seen = false): Remark => ({
  key, theme: 'sun', now, severity: now ? 'high' : 'watch', featureIds: [], point: null, title: key, why: '', todo: null, source: '', go: '', action: null,
  seen: seen ? { at: '2027-01-02', by: null } : null,
})
const square = (size: number) => ({ type: 'Polygon', coordinates: [[[0, 0], [size * M, 0], [size * M, size * M], [0, size * M], [0, 0]]] })

test('remarks are numbered from what to correct to what to watch, the seen ones last', () => {
  const { now, later, seen } = sorted([remark('a', false), remark('b', true, true), remark('c', true)])
  assert.deepEqual([now.map((r) => [r.key, r.number]), later.map((r) => [r.key, r.number]), seen.map((r) => [r.key, r.number])], [[['c', 1]], [['a', 2]], [['b', 3]]])
})

test('the plan keeps north up and metres in proportion', () => {
  const frame = frameOf({ boundary: square(100), shapes: [], plants: [] })!
  const [x0, y0] = frame.place([0, 0])
  const [x1, y1] = frame.place([100 * M, 100 * M])
  assert.ok(x1 > x0 && y1 < y0)
  assert.ok(Math.abs((x1 - x0) / frame.metre - 100) < 0.5)
  assert.ok(Math.abs((y0 - y1) / frame.metre - 100) < 0.5)
  assert.equal(scaleBar(frame), 10)
  assert.ok(pathOf(square(100), frame).endsWith('Z'))
  assert.equal(frameOf({ boundary: null, shapes: [], plants: [] }), null)
})

test('lines of points, lines and surfaces', () => {
  assert.deepEqual(lines({ type: 'Point', coordinates: [4, 50] }), [[[4, 50]]])
  assert.equal(lines({ type: 'MultiPolygon', coordinates: [square(1).coordinates, square(2).coordinates] }).length, 2)
  assert.deepEqual(lines(null), [])
})

test('marks on the same spot step aside and stay on the sheet', () => {
  const marks = spreadMarks([[5, 5], [5, 5], [5, 5]], 40, { width: 400, height: 300 })
  marks.forEach((a, i) => marks.slice(i + 1).forEach((b: LngLat) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) >= 40)))
  marks.forEach(([x, y]) => assert.ok(x >= 20 && y >= 20 && x <= 380 && y <= 280))
})

test('the way to a remark, its noon shadow and the moment shown first', () => {
  assert.deepEqual(wayTo([0, 0], [30 * M, 30 * M]), { distance: 42, direction: 'NE' })
  assert.deepEqual(wayTo([0, 0], [0, -12 * M]), { distance: 12, direction: 'S' })
  assert.ok(Math.abs(noonShadow(10, 45) - 10) < 0.01)
  assert.equal(openingMoment(['today', 5, 15, 30]), 15)
  assert.equal(openingMoment(['today', 30]), 30)
  assert.equal(hoursKey(15), 'year_15')
})
