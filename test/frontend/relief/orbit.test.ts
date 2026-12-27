import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CLEARANCE, CLOSEST, liftAbove, nearPlane, orbitDistance, targetAhead } from '../../../app/frontend/relief/orbit.ts'

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`)

test('the camera turns around the ground looked at, never closer than the closest view', () => {
  assert.equal(orbitDistance(37, 1000), 37)
  assert.equal(orbitDistance(0.3, 1000), CLOSEST)
  assert.equal(orbitDistance(5000, 1000), 1000)
})

test('moving the point turned around keeps the line of sight', () => {
  const next = targetAhead({ x: 0, y: 30, z: 40 }, { x: 0, y: 0, z: 0 }, 10)
  close(next.x, 0)
  close(next.y, 24)
  close(next.z, 32)
})

test('the near plane follows the distance, between the walk\'s and the overview\'s', () => {
  assert.equal(nearPlane(1000, 2), 2)
  assert.equal(nearPlane(50, 2), 0.5)
  assert.equal(nearPlane(2, 2), 0.1)
})

test('the camera rises out of the ground, and only then', () => {
  close(liftAbove(10, 12), 2 + CLEARANCE)
  assert.equal(liftAbove(20, 12), 0)
  assert.equal(liftAbove(-5, null), 0)
})
