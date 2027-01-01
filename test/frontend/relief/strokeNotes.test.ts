import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plantFit } from '../../../app/frontend/relief/plantFit.ts'
import { toLngLat, type GridMeta } from '../../../app/frontend/relief/grid.ts'
import { beside, framed, hides } from '../../../app/frontend/relief/guild/clear.ts'
import type { Close } from '../../../app/frontend/relief/stroke/near.ts'
import { aboutOf, alsoOf, among, type Note } from '../../../app/frontend/relief/stroke/notes.ts'
import { groundArea } from '../../../app/frontend/relief/stroke/planting.ts'
import { trulySuits } from '../../../app/frontend/relief/stroke/suits.ts'

test('every reason is said, the worst first: a wet soil does not hide the frost', () => {
  const kiwi = { exposures: ['sun'], soilMoisture: ['moist'], flowering: [5, 6], hardinessZone: 7, strata: 'vine' }
  const fit = plantFit(kiwi, { sunJune: true, wetness: 'moist', frost: 'moderate', support: false, zone: 8 })
  assert.deepEqual([aboutOf(fit), ...alsoOf(fit)], ['soil_wetter', 'no_support', 'frost_tender'])
  assert.deepEqual([aboutOf(null), alsoOf(null)], [null, []])
})

test('a spot is no better than what stands around it', () => {
  const note: Note = { kind: 'plant', level: 'good', about: null }
  const close = (tone: Close['tone']) => ({ tone })
  const level = (...tones: Close['tone'][]) => (among(note, tones.map(close)) as { level: string }).level
  assert.deepEqual([level(), level('far'), level('warn'), level('far', 'bad')], ['good', 'good', 'fair', 'poor'])
  assert.equal((among({ ...note, level: 'poor' }, [close('warn')]) as { level: string }).level, 'poor')
})

test('a willow at home in a ditch is a good spot, not an unknown one', () => {
  const willow = { exposures: ['sun'], soilMoisture: ['wet'] }
  assert.equal(trulySuits(willow, plantFit(willow, { sunJune: true, wetness: 'dry', frost: 'low', underfoot: 'ditch' })).level, 'good')
})

test('a carpet is measured as PostGIS does: one count on its tag and in the palette', () => {
  // ST_Area(geometry::geography) of this square: 100.263 m².
  const meta: GridMeta = { cols: 100, rows: 100, cellSizeM: 1, west: 547_000, north: 6_503_000, step: 1.5677 }
  const ring = [[0, 0], [10, 0], [10, 10], [0, 10]].map(([x, y]) => toLngLat(meta, { x, y }))
  assert.equal(groundArea(ring), 100.3)
})

test('the ring and its wall come beside the card, not under it', () => {
  const room = { left: 80, top: 12, right: 1340, bottom: 760 }
  const card = { left: 86, top: 420, right: 406, bottom: 760 }
  const free = beside(room, card)
  assert.deepEqual(free, { ...room, left: 406 })
  const metreAt = (zoom: number) => 2 ** (zoom - 16)
  const spots = [{ x: 10, y: 10 }, { x: 30, y: 12 }]
  const picture = { width: 1440, height: 900 }
  const view = framed(spots, free, picture, { zoom: 18, bearing: 30, pitch: 0 }, metreAt, 21)
  const turn = (30 * Math.PI) / 180
  const seen = spots.map(({ x, y }) => {
    const [dx, dy, m] = [x - view.x, y - view.y, metreAt(view.zoom)]
    return { x: 720 + (dx * Math.cos(turn) + dy * Math.sin(turn)) * m, y: 450 + (-dx * Math.sin(turn) + dy * Math.cos(turn)) * m }
  })
  for (const { x, y } of seen) assert.ok(x > free.left + 40 && x < free.right - 40 && y > free.top + 40 && y < free.bottom - 40, `${x} ${y}`)
  assert.equal(hides(card, seen, 20), false)
  assert.equal(hides(card, [{ x: 200, y: 600 }], 0), true)
  // A phone: the card takes the width, what is above it is free.
  assert.deepEqual(beside({ left: 0, top: 0, right: 390, bottom: 700 }, { left: 10, top: 400, right: 330, bottom: 700 }), { left: 0, top: 0, right: 390, bottom: 400 })
})
