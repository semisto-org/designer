import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrived, distanceAt, eyeOffset, poseOf, shareFor, towards, zoomAt, type SharedPose } from '../../../app/frontend/relief/sharedView.ts'

const near = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`)
const pose = (over: Partial<SharedPose> = {}): SharedPose => ({ x: 0, y: 0, distance: 100, bearing: 0, pitch: 45, ...over })

test('a distance survives the trip through the zoom of the map', () => {
  for (const metres of [5, 80, 1200]) near(distanceAt(zoomAt(metres, 50.34), 50.34), metres)
  near(zoomAt(50, 50) - zoomAt(100, 50), 1)
})

test('the camera stands where its bearing and pitch say', () => {
  const south = eyeOffset({ distance: 100, bearing: 0, pitch: 45 })
  near(south.x, 0)
  assert.ok(south.z > 0 && south.y > 0, 'looking north, the eye is to the south and above')
  assert.ok(eyeOffset({ distance: 100, bearing: 90, pitch: 45 }).x < 0, 'looking east, the eye is to the west')
  for (const bearing of [-120, 0, 75]) {
    const back = poseOf(eyeOffset({ distance: 60, bearing, pitch: 30 }))
    near(back.distance, 60)
    near(back.bearing, bearing)
    near(back.pitch, 30)
  }
})

test('following turns by the shorter side and arrives', () => {
  near(towards(pose({ bearing: 170 }), pose({ bearing: -170 }), 0.5).bearing, 180)
  const to = pose({ x: 40, y: -10, distance: 30, bearing: -80, pitch: 60 })
  let at = pose({ bearing: 150 })
  assert.equal(arrived(at, to), false)
  for (let i = 0; i < 80; i++) at = towards(at, to, 0.15)
  assert.equal(arrived(at, to), true)
})

test('a slow computer arrives as soon as a fast one', () => {
  near(shareFor(1000 / 60, 0.12), 0.12)
  near(1 - shareFor(500, 0.12), (1 - 0.12) ** 30)
})
