import assert from 'node:assert/strict'
import { test } from 'node:test'
import { facing, poseFor, shows } from '../../../app/frontend/relief/fieldDay/flight.ts'

const room = { width: 1376, height: 1032, left: 430, right: 112, top: 60, bottom: 60 }

test('every spot shows in the room the notebook leaves free, from any side', () => {
  const spots = [{ x: 40, y: 50 }, { x: 76, y: 58 }, { x: 60, y: 90 }, { x: 95, y: 30 }]
  for (const bearing of [0, 40, 135, 260]) {
    for (const pitch of [20, 45, 55]) {
      const pose = poseFor(spots, room, { bearing, pitch })
      for (const spot of spots) {
        const px = shows(pose, spot, room)
        assert.ok(px.x > room.left && px.x < room.width - room.right, `x ${px.x} at ${bearing}°, ${pitch}°`)
        assert.ok(px.y > room.top && px.y < room.height - room.bottom, `y ${px.y} at ${bearing}°, ${pitch}°`)
      }
    }
  }
})

test('a spot looked at is in the middle of the screen, and what is east of it to the right when one looks north', () => {
  const pose = { x: 30, y: 40, distance: 50, bearing: 0, pitch: 45 }
  const middle = shows(pose, { x: 30, y: 40 }, room)
  assert.ok(Math.hypot(middle.x - 688, middle.y - 516) < 1e-6)
  assert.ok(shows(pose, { x: 35, y: 40 }, room).x > 688)
  assert.ok(shows(pose, { x: 30, y: 30 }, room).y < 516)
})

test('one spot alone is not looked at with one\'s nose on it', () => {
  const pose = poseFor([{ x: 10, y: 10 }], room, { bearing: 0, pitch: 50 })
  assert.ok(pose.distance > 15 && pose.distance < 80, String(pose.distance))
})

test('a line is looked at from its side, the one nearer to the present view', () => {
  const eastward = [{ x: 0, y: 0 }, { x: 40, y: 0 }]
  assert.ok(Math.abs(facing(eastward, 10)) < 25)
  assert.ok(Math.abs(((facing(eastward, 170) + 360) % 360) - 180) < 25)
  assert.equal(facing([{ x: 3, y: 3 }], 12), 12)
})
