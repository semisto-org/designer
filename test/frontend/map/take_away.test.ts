import { test } from 'node:test'
import assert from 'node:assert/strict'
import { takeAway } from '../../../app/frontend/map/layers/takeAway.ts'

// A map stand-in whose calls fail, as MapLibre's do, once `style` is gone.
function fakeMap() {
  const have = new Set(['layer', 'source', 'image'])
  const style = () => { if (!map.style) throw new TypeError("Cannot read properties of undefined (reading 'getImage')") }
  const map = {
    style: {} as object | undefined,
    have,
    getLayer: (id: string) => { style(); return have.has(id) },
    getSource: (id: string) => { style(); return have.has(id) },
    hasImage: (id: string) => { style(); return have.has(id) },
    removeLayer: (id: string) => have.delete(id),
    removeSource: (id: string) => have.delete(id),
    removeImage: (id: string) => have.delete(id),
  }
  return map
}

test('takes the layers, sources and images away', () => {
  const map = fakeMap()
  takeAway(map as never, { layers: ['layer'], sources: ['source'], images: ['image', 'missing'] })
  assert.equal(map.have.size, 0)
})

test('does nothing once the map has lost its style', () => {
  const map = fakeMap()
  map.style = undefined
  assert.doesNotThrow(() => takeAway(map as never, { layers: ['layer'], sources: ['source'], images: ['image'] }))
})
