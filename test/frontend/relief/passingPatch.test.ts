import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { patchesFor, patchOf, RIM } from '../../../app/frontend/relief/passingPatch.ts'

const [WIDTH, HEIGHT] = [3000, 2000]

function eye(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(40, WIDTH / HEIGHT, 1, 5000)
  camera.position.set(0, 200, 300)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  return camera
}
const car = (x: number, z: number, radius = 8) => new THREE.Sphere(new THREE.Vector3(x, 0, z), radius)

test('a patch holds the whole sphere, rim left out, wherever it stands', () => {
  const camera = eye()
  for (const [x, z] of [[0, 0], [90, -40], [-120, 60]]) {
    const sphere = car(x, z)
    const [patch] = patchesFor([sphere], camera, WIDTH, HEIGHT)!
    for (let i = 0; i < 200; i++) {
      const at = new THREE.Vector3().setFromSphericalCoords(sphere.radius, Math.acos(1 - (2 * i) / 199), i * 2.4).add(sphere.center).project(camera)
      const px = ((at.x + 1) / 2) * WIDTH
      const py = ((at.y + 1) / 2) * HEIGHT
      assert.ok(px >= patch.x + RIM && px <= patch.x + patch.width - RIM, `${px} in ${JSON.stringify(patch)}`)
      assert.ok(py >= patch.y + RIM && py <= patch.y + patch.height - RIM, `${py} in ${JSON.stringify(patch)}`)
    }
    assert.ok(patch.width * patch.height < (WIDTH * HEIGHT) / 20, 'a small part of the picture')
    // On the beat of the shade's noise.
    assert.equal(Math.abs(patch.x % 10) + Math.abs(patch.y % 10), 0)
  }
})

test('two cars get two patches of one size, and a car out of the picture none', () => {
  const patches = patchesFor([car(-100, 0), car(100, 40), car(5000, 0)], eye(), WIDTH, HEIGHT)!
  assert.equal(patches.length, 2)
  assert.equal(patches[0].width, patches[1].width)
  assert.equal(patches[0].height, patches[1].height)
  assert.deepEqual(patchesFor([car(5000, 0)], eye(), WIDTH, HEIGHT), [])
})

test('patches never shrink while cars pass, so that nothing is made anew', () => {
  const [patch] = patchesFor([car(0, 0)], eye(), WIDTH, HEIGHT, { width: 640, height: 480 })!
  assert.deepEqual([patch.width, patch.height], [640, 480])
})

test('a car at the eye, or that fills the picture, has it all drawn', () => {
  const camera = eye()
  const at = new THREE.Sphere(camera.position.clone(), 8)
  assert.equal(patchOf(at, camera, WIDTH, HEIGHT), null)
  assert.equal(patchesFor([at], camera, WIDTH, HEIGHT), null)
  assert.equal(patchesFor([car(0, 0, 120)], camera, WIDTH, HEIGHT), null)
})
