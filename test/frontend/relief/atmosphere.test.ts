import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hazeRange, lightQuality, QUALITY, skyLight } from '../../../app/frontend/relief/atmosphere.ts'

const RAD = Math.PI / 180
const warmth = ([r, , b]: [number, number, number]) => r - b

test('without a sun, the usual bright day with no glow', () => {
  const light = skyLight(null)
  assert.equal(light.glow, 0)
  assert.ok(light.sunIntensity > light.skyIntensity)
})

test('a low sun is warmer, weaker and glows more than a high one', () => {
  const low = skyLight(6 * RAD)
  const high = skyLight(60 * RAD)
  assert.ok(warmth(low.sun) > warmth(high.sun))
  assert.ok(warmth(low.horizon) > warmth(high.horizon))
  assert.ok(low.sunIntensity < high.sunIntensity)
  assert.ok(low.glow > high.glow)
})

test('the light never turns black before the sun has set', () => {
  for (const degrees of [0.5, 2, 5, 10]) assert.ok(skyLight(degrees * RAD).sunIntensity > 1)
})

test('colours stay within 0 and 1', () => {
  for (const degrees of [-3, 0, 3, 12, 30, 65]) {
    const light = skyLight(degrees * RAD)
    for (const rgb of [light.zenith, light.horizon, light.sun, light.sky, light.ground]) {
      for (const v of rgb) assert.ok(v >= 0 && v <= 1, `${degrees}°: ${rgb}`)
    }
  }
})

test('a phone draws no projected shadow, a computer draws everything', () => {
  assert.equal(lightQuality({ phone: true, modest: false }), 'low')
  assert.equal(QUALITY.low.shadows, false)
  assert.equal(lightQuality({ phone: false, modest: true }), 'medium')
  assert.deepEqual([QUALITY.medium.shadows, QUALITY.medium.contactShade], [true, false])
  assert.equal(lightQuality({ phone: false, modest: false }), 'high')
  assert.deepEqual([QUALITY.high.shadows, QUALITY.high.contactShade], [true, true])
})

test('the haze never veils the terrain seen from above', () => {
  const span = 300
  const { near, far } = hazeRange(span)
  // The overview camera stands about 1.25 spans away (scene.ts topView).
  assert.ok(near > span * 1.1)
  assert.ok(far > near * 3)
})
