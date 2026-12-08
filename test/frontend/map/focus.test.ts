import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Geometry } from 'geojson'
import { FOCUS_FACTOR, isWrapped, withFocus, wrapFocusLayers } from '../../../app/frontend/map/focus/paint.ts'
import { canIsolate, idsInside } from '../../../app/frontend/map/focus/isolate.ts'

test('a plain opacity is multiplied by the focus factor, once', () => {
  assert.deepEqual(withFocus(0.4), ['*', 0.4, FOCUS_FACTOR])
  assert.deepEqual(withFocus(undefined), FOCUS_FACTOR)
  const once = withFocus(['case', ['get', 'x'], 1, 0.5])
  assert.ok(isWrapped(once))
  assert.equal(withFocus(once), once)
})

test('a zoom curve stays outermost: its outputs are multiplied one by one', () => {
  const curve = ['interpolate', ['linear'], ['zoom'], 14, 0.2, 18, ['get', 'o']]
  assert.deepEqual(withFocus(curve), ['interpolate', ['linear'], ['zoom'], 14, ['*', 0.2, FOCUS_FACTOR], 18, ['*', ['get', 'o'], FOCUS_FACTOR]])
  const step = ['step', ['zoom'], 0, 16, 1]
  assert.deepEqual(withFocus(step), ['step', ['zoom'], ['*', 0, FOCUS_FACTOR], 16, ['*', 1, FOCUS_FACTOR]])
  // A curve on something else than the zoom is an ordinary expression.
  const other = ['interpolate', ['linear'], ['get', 'h'], 0, 0.2, 10, 1]
  assert.deepEqual(withFocus(other), ['*', other, FOCUS_FACTOR])
  assert.equal(withFocus({ stops: [[14, 1]] }), null)
})

test('only the layers of the elements are wrapped, and only once', () => {
  const paint = new Map<string, unknown>([['drawing-fill|fill-opacity', 0.3]])
  const map = {
    getStyle: () => ({ layers: [
      { id: 'drawing-fill', type: 'fill', source: 'features' },
      { id: 'plant-crowns-line', type: 'line', source: 'plant-crowns' },
      { id: 'satellite', type: 'raster', source: 'orthophoto' },
      { id: 'since-visit-line', type: 'line', source: 'since-visit' },
    ] }),
    getPaintProperty: (layer: string, name: string) => paint.get(`${layer}|${name}`),
    setPaintProperty: (layer: string, name: string, value: unknown) => { paint.set(`${layer}|${name}`, value) },
  }
  assert.equal(wrapFocusLayers(map), 2)
  assert.deepEqual(paint.get('drawing-fill|fill-opacity'), ['*', 0.3, FOCUS_FACTOR])
  assert.deepEqual(paint.get('plant-crowns-line|line-opacity'), FOCUS_FACTOR)
  assert.equal(paint.has('since-visit-line|line-opacity'), false)
  assert.equal(wrapFocusLayers(map), 0)
})

const square = (x: number, y: number, half: number): Geometry => ({
  type: 'Polygon', coordinates: [[[x - half, y - half], [x + half, y - half], [x + half, y + half], [x - half, y + half], [x - half, y - half]]],
})
const el = (id: number, geometry: Geometry, layer = 'plants', kind = 'plant') => ({ geometry, properties: { id, layer, kind } })

test('isolating a bed keeps it, what stands in it and what crosses it', () => {
  const bed = el(1, square(4.88, 50.33, 0.0002), 'plants', 'patch')
  const features = [
    bed,
    el(2, { type: 'Point', coordinates: [4.88, 50.33] }),
    el(3, { type: 'Point', coordinates: [4.9, 50.33] }),
    el(4, { type: 'LineString', coordinates: [[4.879, 50.33], [4.881, 50.33]] }, 'water', 'drip_line'),
    el(5, square(4.88, 50.33, 0.00005), 'structures', 'raised_bed'),
    el(6, square(4.88, 50.33, 0.001), 'existing', 'meadow'),
  ]
  assert.deepEqual(idsInside(features, bed), [1, 2, 4, 5])
})

test('only a surface can be isolated, never the land as found', () => {
  assert.equal(canIsolate(el(1, square(0, 0, 1), 'plants', 'patch')), true)
  assert.equal(canIsolate(el(1, square(0, 0, 1), 'existing', 'meadow')), false)
  assert.equal(canIsolate(el(1, { type: 'Point', coordinates: [0, 0] })), false)
})
