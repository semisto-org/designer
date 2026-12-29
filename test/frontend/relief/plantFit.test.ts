import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crownShadow, noonSun, plantFit } from '../../../app/frontend/relief/plantFit.ts'
import { toLngLat, type GridMeta } from '../../../app/frontend/relief/grid.ts'
import { sunPosition } from '../../../app/frontend/relief/sun.ts'
import { underfoot } from '../../../app/frontend/relief/underfoot.ts'

const apple = { exposures: ['sun'], soilMoisture: ['moist'], flowering: [4, 5] }

test('a sunny, fresh spot without frost suits an apple tree', () => {
  const fit = plantFit(apple, { sunJune: true, wetness: 'fresh', frost: 'low' })
  assert.equal(fit.level, 'good')
  assert.deepEqual(fit.notes.map((n) => n.key), ['sun', 'soil_match'])
  assert.deepEqual(fit.checks, [])
})

test('a sun lover in the June shade is a poor spot, to check at noon in June', () => {
  const fit = plantFit(apple, { sunJune: false, wetness: 'fresh', frost: 'low' })
  assert.equal(fit.level, 'poor')
  assert.ok(fit.checks.includes('june_noon'))
})

test('a plant that takes half shade is fine in the shade', () => {
  const hazel = { exposures: ['sun', 'partial-shade'], soilMoisture: ['moist'] }
  assert.equal(plantFit(hazel, { sunJune: false, wetness: 'fresh', frost: null }).level, 'good')
})

test('wetness one class away warns, two classes away is poor, and says which way', () => {
  const near = plantFit(apple, { sunJune: true, wetness: 'moist', frost: 'low' })
  assert.equal(near.level, 'fair')
  assert.equal(near.notes[1].key, 'soil_wetter')
  assert.ok(near.checks.includes('after_rain'))
  const far = plantFit({ ...apple, soilMoisture: ['dry'] }, { sunJune: true, wetness: 'moist', frost: 'low' })
  assert.equal(far.level, 'poor')
  const willow = plantFit({ exposures: ['sun'], soilMoisture: ['wet', 'waterlogged'] }, { sunJune: true, wetness: 'dry', frost: null })
  assert.equal(willow.notes[1].key, 'soil_drier')
})

test('a frost pocket warns, about the flowers when they open early', () => {
  const fit = plantFit(apple, { sunJune: true, wetness: 'fresh', frost: 'high' })
  assert.equal(fit.level, 'fair')
  assert.equal(fit.notes.at(-1)!.key, 'frost_flowers')
  assert.ok(fit.checks.includes('spring_frost'))
  const late = plantFit({ ...apple, flowering: [7] }, { sunJune: true, wetness: 'fresh', frost: 'high' })
  assert.equal(late.notes.at(-1)!.key, 'frost_pocket')
})

test('nothing known says unknown', () => {
  assert.equal(plantFit({ exposures: [], soilMoisture: [] }, { sunJune: null, wetness: null, frost: null }).level, 'unknown')
})

test('a crown shadow falls away from the sun, longer when the sun is low', () => {
  // Sun due south (azimuth π), y grows southward: the shadow lies north (y < 0).
  const summer = crownShadow(0, 0, 2, 1, 6, { azimuth: Math.PI, altitude: 1.0 })
  const winter = crownShadow(0, 0, 2, 1, 6, { azimuth: Math.PI, altitude: 0.28 })
  const minY = (ring: Array<{ y: number }>) => Math.min(...ring.map((p) => p.y))
  assert.ok(minY(summer) < 0 && minY(winter) < minY(summer))
  assert.ok(Math.abs(minY(winter)) > 18, `winter shadow ${minY(winter)}`)
  assert.deepEqual(crownShadow(0, 0, 2, 1, 6, { azimuth: Math.PI, altitude: -0.1 }), [])
})

test('noon sun in Yvoir: about 63° high in June, 16° in December, due south', () => {
  const june = noonSun({ year: 2026, month: 6, day: 21 }, 50.33, 4.88, sunPosition)
  const december = noonSun({ year: 2026, month: 12, day: 21 }, 50.33, 4.88, sunPosition)
  assert.ok(Math.abs(june.altitude * 180 / Math.PI - 63.1) < 0.6)
  assert.ok(Math.abs(december.altitude * 180 / Math.PI - 16.2) < 0.6)
  assert.ok(Math.abs(december.azimuth - Math.PI) < 0.1)
})

// ---- What already stands there -----------------------------------------------------

test('in a pond, on a building or on a path the fit says what is there, and nothing of the soil', () => {
  const lovely = { sunJune: true, wetness: 'fresh', frost: 'low' } as const
  for (const [there, key] of [['pond', 'in_pond'], ['basin', 'in_basin'], ['building', 'on_building'], ['path', 'on_path']] as const) {
    const fit = plantFit(apple, { ...lovely, underfoot: there })
    assert.deepEqual([fit.level, fit.notes, fit.checks], ['poor', [{ key, tone: 'bad' }], []])
  }
  assert.equal(plantFit(apple, { ...lovely, underfoot: null }).level, 'good')
})

test('an aquatic plant is at home in a pond, not on a path', () => {
  const rice = { exposures: ['sun'], soilMoisture: ['waterlogged'], strata: 'aquatic' }
  const pond = plantFit(rice, { sunJune: true, wetness: 'dry', frost: 'low', underfoot: 'pond' })
  assert.deepEqual([pond.level, pond.notes.map((n) => n.key)], ['good', ['in_water', 'sun']])
  assert.equal(plantFit(rice, { sunJune: true, wetness: 'wet', frost: 'low', underfoot: 'path' }).notes[0].key, 'on_path')
})

test('the map says what stands on a spot', () => {
  const meta: GridMeta = { cols: 100, rows: 100, cellSizeM: 1, west: 547_000, north: 6_503_000, step: 1.5677 }
  const at = (...way: Array<[number, number]>) => way.map(([x, y]) => toLngLat(meta, { x, y }))
  const square = (x: number, y: number, side: number) => at([x, y], [x + side, y], [x + side, y + side], [x, y + side], [x, y])
  const drawn = (id: number, kind: string, geometry: object, more = {}) => ({ geometry, properties: { id, kind, status: 'active', ...more } }) as never
  const features = [
    drawn(1, 'pond', { type: 'Polygon', coordinates: [square(10, 10, 10)] }),
    drawn(2, 'pond', { type: 'Polygon', coordinates: [square(30, 10, 10)] }, { removed_on: '2026-05-01' }),
    drawn(3, 'wetland', { type: 'Polygon', coordinates: [square(50, 10, 10)] }),
    drawn(4, 'path', { type: 'LineString', coordinates: at([10, 50], [60, 50]) }, { width_m: 2 }),
    drawn(5, 'river', { type: 'LineString', coordinates: at([10, 70], [60, 70]) }),
  ]
  const buildings = [
    { id: 'osm-1', kind: 'house', rings: [square(70, 10, 20), square(76, 16, 6)] },
    { id: 'drawn-6', kind: 'greenhouse', rings: [square(70, 50, 10)] },
  ] as never
  const there = underfoot(meta, features, buildings)
  const read = (x: number, y: number) => there({ x, y })
  assert.equal(read(15, 15), 'pond')
  assert.equal(read(22, 15), null)
  // Gone since, or a ground one plants: nothing stands in the way.
  assert.deepEqual([read(35, 15), read(55, 15), read(30, 70)], [null, null, null])
  assert.deepEqual([read(30, 50.9), read(30, 51.2)], ['path', null])
  // A house, its courtyard, a greenhouse one plants in.
  assert.deepEqual([read(72, 12), read(79, 19), read(75, 55)], ['building', null, null])
})
