// The verdict under the ghost: trees that stand there shade it in June, any
// year, whatever season the picture shows (relief/juneLight.ts). The first
// tests go through the 3D's own controller: they failed when the light of June
// was read on the leaves of the season on screen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ReliefController } from '../../../app/frontend/relief/controller.ts'
import { monthOfDay, plantForm, plantShade, SEASON_MONTH, type PlantStrata, type ScenePlant } from '../../../app/frontend/relief/growth.ts'
import { JuneLight } from '../../../app/frontend/relief/juneLight.ts'
import { shadowMask } from '../../../app/frontend/relief/sun.ts'

const [cols, rows, cell] = [60, 60, 1]
const [lat, lng] = [50.4, 4.8]
const flat = new Float32Array(cols * rows).fill(200)

const plant = (x: number, y: number, over: Partial<ScenePlant> & { strata?: PlantStrata } = {}): ScenePlant => {
  const strata = over.strata ?? 'canopy'
  return {
    x, y, form: plantForm(strata, null), strata, heightM: 18, spreadM: 12, maturityYears: 25, training: 'free', start: 0, plant: 0, patch: null, seed: 1,
    foliage: 'deciduous', flowering: [], fruiting: [], ...over,
  }
}
/** Planted long ago: grown at year 0 already. */
const walnut = plant(30, 30, { start: -40 })
const SUN = { exposures: ['sun'], soilMoisture: ['moist'] }

/** The 3D without its picture: the relief, the plants and the station it reads. */
function view(plants: ScenePlant[]) {
  Object.assign(globalThis, { window: { matchMedia: () => ({ matches: false }) } })
  const deaf: object = new Proxy({}, { get: (_, key) => (key === 'loop' ? deaf : () => {}) })
  const controller = new ReliefController({ terrain: { west: 4.8, north: 50.4, step: 1e-5, cols, rows, cellSizeM: cell, files: { texture: 'x' } }, location: [lng, lat], features: [], container: null, growingPlants: { plants: plants.map((_, i) => ({ id: i + 1, name: ['Noyer commun', 'Pommier'][i] })), patches: [] } } as never)
  Object.assign(controller, {
    scene: deaf, full: { heights: flat, cols, rows }, plants: plants.map((one, i) => ({ ...one, plant: i })), plantAltitudes: new Float32Array(plants.length).fill(200),
    station: { wetness: new Float32Array(cols * rows).fill(9), frost: new Float32Array(cols * rows) },
  })
  return controller
}
const lightOf = (controller: ReliefController, p: { x: number; y: number }) => controller.strokeLand!.fit(p, SUN)!.notes.find(({ key }) => key === 'sun' || key === 'shade_for_sun')?.key

test('under the walnut it is shade at every year, winter and summer, in whatever order they are shown', () => {
  const controller = view([walnut])
  const [under, away] = [{ x: 30, y: 27 }, { x: 5, y: 50 }]
  for (const [year, season] of [[15, 'summer'], [15, 'winter'], [0, 'winter'], [30, 'winter'], [30, 'summer'], [0, 'summer'], [15, 'autumn'], [14, 'autumn'], [14, 'spring']] as const) {
    controller.setPlantMonth(SEASON_MONTH[season])
    controller.setPlantYear(year)
    assert.equal(lightOf(controller, under), 'shade_for_sun', `year ${year}, ${season}`)
    assert.equal(lightOf(controller, away), 'sun', `year ${year}, ${season}, in the open`)
  }
})

test('plants put out of the picture go on shading', () => {
  const controller = view([walnut])
  controller.setPlantsOn(false)
  assert.equal(lightOf(controller, { x: 30, y: 27 }), 'shade_for_sun')
})

test('a tree planted today takes the light of its neighbour later: which one, and from when', () => {
  const controller = view([plant(30, 30, { heightM: 14, spreadM: 10, maturityYears: 20 })])
  const land = controller.strokeLand!
  const spot = { x: 30, y: 25.4 }
  controller.setPlantYear(0)
  assert.equal(lightOf(controller, spot), 'sun')
  const later = land.shaded(spot, SUN)!
  assert.equal(later.name, 'Noyer commun')
  assert.ok(later.from! > 4 && later.from! < 18, `${later.from}`)
  controller.setPlantYear(later.from! - 1)
  assert.equal(lightOf(controller, spot), 'sun')
  controller.setPlantYear(later.from!)
  assert.equal(lightOf(controller, spot), 'shade_for_sun')
  assert.deepEqual(land.shaded(spot, SUN), { name: 'Noyer commun', from: null })
  // What is at ease in half shade has nothing to be warned of.
  assert.equal(land.shaded(spot, { exposures: ['sun', 'partial-shade'], soilMoisture: [] }), null)
})

test('a plant that stands there does not shade itself', () => {
  const controller = view([walnut])
  const spot = { x: walnut.x, y: walnut.y }
  assert.equal(controller.strokeLand!.fit(spot, SUN)!.level, 'poor')
  assert.ok(!controller.strokeLand!.fit(spot, SUN, true)!.notes.some(({ key }) => key === 'shade_for_sun'))
})

test('one spot reads as the sweep of the whole grid does', () => {
  const plants = [
    walnut, plant(14, 40, { strata: 'sub_canopy', heightM: 6, spreadM: 5, start: -20 }), plant(44, 20, { strata: 'shrub', heightM: 2, spreadM: 2.4, start: -10 }),
    plant(20, 14, { strata: 'herbaceous', heightM: 1, spreadM: 1.6, start: -10 }), plant(46, 46, { crownForm: 'conical', foliage: 'evergreen', start: -40 }), plant(10, 10, { draft: true, start: -40 }),
    plant(50, 32, { training: 'espalier', bearing: 90, strata: 'sub_canopy', heightM: 3, spreadM: 5, start: -20 }),
  ]
  // A slope, and a house of 5 m.
  const base = Float32Array.from({ length: cols * rows }, (_, i) => 200 + Math.floor(i / cols) * 0.12 + (i % cols >= 50 && i % cols < 56 && Math.floor(i / cols) >= 6 && Math.floor(i / cols) < 12 ? 5 : 0))
  const altitudes = Float32Array.from(plants, (p) => base[Math.round(p.y) * cols + Math.round(p.x)])
  const light = new JuneLight({ base, cols, rows, cell, lat, lng, plants, altitudes })
  for (const year of [0, 15]) {
    const kept = plants.filter((p) => !p.draft)
    const { heights, cover } = plantShade(base, cols, rows, cell, kept, altitudes.filter((_, i) => !plants[i].draft), year, monthOfDay(6, 21))
    const mask = shadowMask(heights, cols, rows, cell, light.sun, undefined, undefined, cover)
    let [shade, apart] = [0, 0]
    for (let i = 0; i < mask.length; i++) {
      const [x, y] = [i % cols, Math.floor(i / cols)]
      // The sweep reads a height field: it shades all that lies under a crown, where the low sun comes in from the south.
      if (kept.some((p) => Math.hypot(p.x - x, p.y - y) <= p.spreadM / 2 + 1)) continue
      const here = light.at({ x, y }, year)!
      if (!mask[i]) shade++
      if (here.sun !== (mask[i] === 1)) apart++
    }
    assert.ok(shade > 60, `${shade}`)
    // The edge of a shadow falls a cell further one way or the other.
    assert.ok(apart < shade * 0.2, `year ${year}: ${apart} cells apart for ${shade} in the shade`)
  }
  assert.equal(light.at({ x: -3, y: 4 }, 0), null)
})

test('a verdict at three years takes far less than an image, among two thousand plants', () => {
  const plants = Array.from({ length: 2000 }, (_, i) => plant((i * 7) % 60, (i * 13) % 60, { strata: i % 3 ? 'shrub' : 'herbaceous', heightM: 1.5, spreadM: 1.5 }))
  const light = new JuneLight({ base: flat, cols, rows, cell, lat, lng, plants, altitudes: new Float32Array(2000).fill(200) })
  for (const year of [0, 15, 30]) light.at({ x: 1, y: 1 }, year)
  const from = performance.now()
  for (let k = 0; k < 20; k++) for (const year of [0, 15, 30]) light.at({ x: k * 2.5, y: 30 }, year)
  assert.ok((performance.now() - from) / 20 < 8)
})

test('the sun of a June noon comes in under the south side of a crown', () => {
  // A walnut 13 m high, 12 m across: sun at 63°, leaves from 2.5 m up.
  const tree = plant(30, 30, { heightM: 13, start: -60 })
  const light = new JuneLight({ base: flat, cols, rows, cell, lat, lng, plants: [tree], altitudes: new Float32Array([200]) })
  const sunny = (x: number, y: number) => light.at({ x, y }, 0)!.sun
  const first = (at: (d: number) => [number, number], sun: boolean) => { for (let d = 0; d < 20; d += 0.1) if (sunny(...at(d)) === sun) return d; return Infinity }
  assert.equal(sunny(30, 30), false, 'at the trunk')
  const south = first((d) => [30, 30 + d], true)
  assert.ok(south > 1.5 && south < 3, `sun from ${south} m south`)
  const north = first((d) => [30, 30 - d], true)
  assert.ok(north > 9.5 && north < 11.2, `sun from ${north} m north`)
  const east = first((d) => [30 + d, 27], true)
  assert.ok(east > 5.2 && east < 6.5, `sun from ${east} m east`)
})
