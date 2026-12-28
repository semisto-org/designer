import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { groundLight, hazeRange, lightQuality, QUALITY, shadowSquare, skyLight, SUN_MAX, sunShare } from '../../../app/frontend/relief/atmosphere.ts'
import { edgeOf } from '../../../app/frontend/relief/earthCut.ts'
import { SHADED_LIGHTS, SUN_LIGHT } from '../../../app/frontend/relief/shadedLights.ts'
import { toneCurveFits } from '../../../app/frontend/relief/toneCurve.ts'

const RAD = Math.PI / 180

test('open ground keeps the brightness of its photograph, whatever the hour', () => {
  for (const degrees of [-4, 1, 6, 13, 30, 62]) {
    const { sunIntensity, skyIntensity } = skyLight(degrees * RAD)
    const received = (sunIntensity * Math.sin(Math.max(0, degrees) * RAD) + skyIntensity) / Math.PI
    assert.ok(Math.abs(received - groundLight(degrees * RAD)) < 1e-9, `${degrees}°: ${received}`)
    assert.ok(received >= 0.5 && received <= 0.8, `${degrees}°: ${received}`)
  }
  // The winter solstice noon in Belgium (16°) is hardly darker than June's.
  assert.ok(groundLight(16 * RAD) > groundLight(62 * RAD) * 0.85)
})

test('a shadow stays readable: neither black nor lost', () => {
  for (const degrees of [10, 16, 30, 62]) {
    const { sunIntensity, skyIntensity } = skyLight(degrees * RAD)
    const kept = skyIntensity / (sunIntensity * Math.sin(degrees * RAD) + skyIntensity)
    assert.ok(kept > 0.3 && kept < 0.8, `${degrees}°: a shadow keeps ${kept}`)
  }
  assert.ok(sunShare(62 * RAD) > sunShare(12 * RAD))
})

test('a low sun is warm and never burns a wall white', () => {
  const low = skyLight(3 * RAD)
  const noon = skyLight(60 * RAD)
  assert.ok(low.sun[2] < noon.sun[2])
  assert.ok(low.glow > noon.glow)
  for (let degrees = 1; degrees < 90; degrees += 2) assert.ok(skyLight(degrees * RAD).sunIntensity <= SUN_MAX)
})

test('once set, the sun gives no light but the dusk stays', () => {
  const { sunIntensity, skyIntensity, glow } = skyLight(-2 * RAD)
  assert.equal(sunIntensity, 0)
  assert.equal(glow, 0)
  assert.ok(skyIntensity > 1)
})

test('a phone draws no projected shadow, a modest computer no contact shade', () => {
  assert.equal(lightQuality({ phone: true, modest: true }), 'low')
  assert.equal(lightQuality({ phone: false, modest: true }), 'medium')
  assert.equal(lightQuality({ phone: false, modest: false }), 'high')
  assert.equal(QUALITY.low.shadows, false)
  assert.equal(QUALITY.medium.contactShade, false)
})

test('the haze starts beyond the terrain', () => {
  const { near, far } = hazeRange(400)
  assert.ok(near > 400 && far > near)
})

test('the shadow map covers what casts, and stays still when it barely changes', () => {
  const box = { minX: -31, maxX: 44, minY: -12, maxY: 20 }
  const square = shadowSquare(box)
  assert.ok(square.x - square.half <= box.minX && square.x + square.half >= box.maxX)
  assert.ok(square.y - square.half <= box.minY && square.y + square.half >= box.maxY)
  assert.ok(square.half < 75, `${square.half}`)
  assert.deepEqual(shadowSquare({ ...box, minX: -31.4, maxX: 44.3 }), square)
})

test('the cut follows the whole edge of the terrain and closes', () => {
  assert.deepEqual(edgeOf(3, 3), [0, 1, 2, 5, 8, 7, 6, 3, 0])
})

test('three.js still has the two places the light is changed in', () => {
  assert.ok(THREE.ShaderChunk.lights_fragment_begin.includes(SUN_LIGHT))
  assert.ok(SHADED_LIGHTS.includes('directLight.color *= openToSun;'))
  assert.ok(toneCurveFits())
})
