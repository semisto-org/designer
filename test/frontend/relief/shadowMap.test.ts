import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { nearestTurning, shadowDepth, shadowTarget, shadowTexels } from '../../../app/frontend/relief/shadowMap.ts'

test('close to a tree the shadow map is the finest the machine affords', () => {
  assert.equal(shadowTexels(4096, 384, 0.001), 4096)
  assert.equal(shadowTexels(2048, 384, 0.001), 2048)
})

test('from afar it is lighter, its texels never much wider than a pixel', () => {
  for (const pixel of [0.02, 0.08, 0.16, 0.3, 1, 5]) {
    const size = shadowTexels(4096, 384, pixel)
    assert.ok(size === 4096 || 384 / size <= pixel * 1.25, `${size} for ${pixel} m`)
    assert.ok(size === 1024 || 384 / (size / 2) > pixel * 1.25, `${size} is finer than needed for ${pixel} m`)
  }
  assert.equal(shadowTexels(4096, 384, 100), 1024)
  assert.equal(shadowTexels(4096, 384, Infinity), 1024)
})

test('a hand that hesitates over a distance does not have it drawn again each time', () => {
  const edge = 384 / 2048 / 1.25
  // Going away: lighter only once well past the edge. Coming back: finer as soon as it is needed.
  assert.equal(shadowTexels(4096, 384, edge * 1.1, 4096), 4096)
  assert.equal(shadowTexels(4096, 384, edge * 1.1, 2048), 2048)
  assert.equal(shadowTexels(4096, 384, edge * 1.3, 4096), 2048)
  assert.equal(shadowTexels(4096, 384, edge * 0.99, 2048), 4096)
})

test('its depth is counted finely enough for the bias to hide its steps', () => {
  assert.equal(shadowDepth(600), THREE.UnsignedShortType)
  assert.equal(shadowDepth(4000), THREE.UnsignedIntType)
  const target = shadowTarget(1024, shadowDepth(600))
  assert.equal(target.depthTexture!.compareFunction, THREE.LessEqualCompare)
  assert.equal(target.depthTexture!.magFilter, THREE.LinearFilter)
  assert.equal(target.texture.format, THREE.RedFormat)
})

test('turning around the garden never asks for another shadow map', () => {
  const garden = new THREE.Box3(new THREE.Vector3(-90, 0, -60), new THREE.Vector3(90, 20, 60))
  const about = new THREE.Vector3(10, 5, -8)
  for (const reach of [40, 150, 400, 900]) {
    const near = nearestTurning(garden, about, reach)
    // As near as the eye comes on its way round, from any side and any height.
    let nearest = Infinity
    for (let a = 0; a < 360; a += 2) for (let b = -90; b <= 90; b += 2) {
      const [turn, rise] = [(a * Math.PI) / 180, (b * Math.PI) / 180]
      const eye = new THREE.Vector3(Math.cos(turn) * Math.cos(rise), Math.sin(rise), Math.sin(turn) * Math.cos(rise)).multiplyScalar(reach).add(about)
      nearest = Math.min(nearest, garden.distanceToPoint(eye))
    }
    assert.ok(near <= nearest + 1e-6 && near >= nearest - 2, `${reach}: ${near} / ${nearest}`)
  }
  assert.equal(nearestTurning(new THREE.Box3(), about, 50), 50)
})
