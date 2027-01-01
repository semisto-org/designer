import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bench, feature, Glass, lngLat, px, wait } from '../support/glass.ts'
import { plantFit, type PlantNeeds, type SpotReading } from '../../../app/frontend/relief/plantFit.ts'
import { trulySuits } from '../../../app/frontend/relief/stroke/suits.ts'

const suits = (needs: PlantNeeds, spot: Partial<SpotReading>) => trulySuits(needs, plantFit(needs, { sunJune: null, wetness: null, frost: null, ...spot }))
const ring = (x: number, y: number, half: number) => [[x - half, y - half], [x + half, y - half], [x + half, y + half], [x - half, y + half], [x - half, y - half]].map(([a, b]) => lngLat({ x: a, y: b }))
const pond = (x: number, half = 5) => feature(1, { type: 'Polygon', coordinates: [ring(x, 50, half)] }, 'pond', 'water')
const words = (glass: Glass) => glass.hand.get().warnings.map((one) => one.text).join(' ')
const press = (glass: Glass, key: string) => glass.hand.key(Object.assign(new Event('keydown'), { key, shiftKey: true }) as KeyboardEvent)

test('wild garlic in the sun of June is not at a good place, in the shade it is', () => {
  const garlic = { exposures: ['partial-shade', 'shade'], soilMoisture: ['moist'] }
  const sun = suits(garlic, { sunJune: true, wetness: 'fresh' })
  assert.equal(sun.level, 'fair')
  assert.ok(sun.notes.some(({ key }) => key === 'sun_for_shade'))
  assert.equal(suits(garlic, { sunJune: false, wetness: 'fresh' }).level, 'good')
  assert.equal(suits({ exposures: ['sun', 'partial-shade'], soilMoisture: ['moist'] }, { sunJune: true, wetness: 'fresh' }).level, 'good')
})

test('a good place is only said when its light and its soil are known', () => {
  const needs = { exposures: ['sun'], soilMoisture: ['moist'] }
  assert.equal(suits(needs, { wetness: 'fresh' }).level, 'unknown')
  assert.equal(suits(needs, { sunJune: true }).level, 'unknown')
  assert.equal(suits({ ...needs, exposures: [] }, { sunJune: true, wetness: 'fresh' }).level, 'unknown')
  // What is wrong is said, however little is known.
  assert.equal(suits(needs, { sunJune: false }).level, 'poor')
  assert.equal(suits({ ...needs, strata: 'aquatic' }, { sunJune: true, underfoot: 'pond' }).level, 'good')
})

test('a bench carried into the pond says so, and still says so once it stands there', () => {
  const glass = new Glass([pond(60), bench(2, { x: 50, y: 50 })])
  glass.hand.take([2])
  assert.equal(words(glass), '')
  glass.dispose()
  const there = new Glass([pond(60), bench(2, { x: 60, y: 50 })])
  there.hand.take([2])
  assert.match(words(there), /Posé dans l'eau\s: Banc 1/)
  there.dispose()
})

test('a pond that covers a bench says so, once it is set down too', () => {
  const glass = new Glass([pond(50), bench(2, { x: 50, y: 50 }), bench(3, { x: 80, y: 50 })])
  glass.hand.take([1])
  assert.match(words(glass), /L'eau recouvre Banc 2/)
  assert.doesNotMatch(words(glass), /Banc 3/)
  glass.dispose()
})

test('a group names the plant that suffers there', async () => {
  const lover = { exposures: ['sun'], soilMoisture: [] }
  const glass = new Glass([bench(2, { x: 40, y: 50 }), bench(3, { x: 60, y: 50 })], {
    standing: () => ({ plant: { x: 0, y: 0, start: 0, strata: 'shrub', form: 'bush' }, needs: lover }) as never,
    suits: () => (p, needs) => plantFit(needs, { sunJune: p.x < 50, wetness: null, frost: null }),
  })
  glass.hand.take([2, 3])
  assert.deepEqual(glass.hand.get().lines?.more, ["Banc 3 : à l'ombre à midi solaire en juin (vers 13\u00a0h\u00a040), alors qu'elle veut le soleil"])
  glass.dispose()
})

test('a patch says how many plants it counts', () => {
  const patch = feature(6, { type: 'Polygon', coordinates: [ring(50, 50, 3)] }, 'patch', 'plants')
  const glass = new Glass([patch], { planted: (id) => (id === 6 ? 72 : null) })
  glass.hand.take([6])
  assert.match(glass.hand.get().lines!.more[0], /72 plants sur 36/)
  glass.dispose()
})

test('the arrows show the note where the thing goes, not where the pointer was last', async () => {
  const glass = new Glass([bench(2, { x: 40, y: 50 })])
  const pen = { pointerType: 'pen' }
  glass.down(1, px(40, 50), pen); glass.up(1, px(40, 50), pen)
  glass.down(1, px(40, 50), pen); for (let k = 1; k <= 5; k++) glass.move(1, { x: px(40, 50).x + k * 40, y: 100 }, pen); glass.up(1, { x: 500, y: 100 }, pen)
  glass.hand.landed()
  press(glass, 'ArrowRight'); press(glass, 'ArrowRight')
  await wait(30)
  assert.ok(glass.hand.get().moving)
  assert.match(glass.hand.get().lines!.title, /2\sm/)
  const at = glass.hand.near(sightOf(glass))!
  assert.ok(Math.hypot(at.x - px(42, 50).x, at.y - px(42, 50).y) < 3, JSON.stringify(at))
  glass.dispose()
})
const sightOf = (glass: Glass) => (glass.hand as unknown as { host: { sight(): never } }).host.sight()
