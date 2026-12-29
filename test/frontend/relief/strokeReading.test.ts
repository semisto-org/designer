import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readStroke, Stroke, turned, type Px } from '../../../app/frontend/relief/stroke/recognise.ts'
import { HandRules } from '../../../app/frontend/relief/stroke/handRules.ts'
import { strokeHandAsked } from '../../../app/frontend/relief/stroke/choice.ts'

const line = (from: Px, to: Px, n = 30): Px[] => Array.from({ length: n + 1 }, (_, i) => ({ x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }))
/** A hand going round: `turns` of a circle, with a little tremor. */
const round = (radius: number, turns: number, squash = 1, n = 60): Px[] => Array.from({ length: n + 1 }, (_, i) => {
  const a = (i / n) * turns * 2 * Math.PI
  return { x: 400 + Math.cos(a) * (radius + Math.sin(i * 2.7) * 1.5), y: 300 + Math.sin(a) * radius * squash + Math.cos(i * 1.9) }
})

test('a hand that hardly moves taps, a finger rolls more than a tip', () => {
  assert.equal(readStroke([{ x: 10, y: 10 }], 'mouse'), 'tap')
  assert.equal(readStroke(line({ x: 0, y: 0 }, { x: 6, y: 3 }), 'pen'), 'tap')
  assert.equal(readStroke(line({ x: 0, y: 0 }, { x: 10, y: 0 }), 'touch'), 'tap')
  assert.equal(readStroke(line({ x: 0, y: 0 }, { x: 10, y: 0 }), 'mouse'), 'line')
})

test('a stroke that comes back to its start is a loop, whatever its shape', () => {
  assert.equal(readStroke(round(60, 1), 'mouse'), 'loop')
  // Seen from a low view, a round pond is a flat ellipse on the screen.
  assert.equal(readStroke(round(80, 1, 0.3), 'mouse'), 'loop')
  // It stops a little short: the finger's reach is wider than the mouse's.
  assert.equal(readStroke(round(60, 0.93), 'touch'), 'loop')
  // Seen from afar, a small pond is a small ring.
  assert.equal(readStroke(round(13, 1, 0.8, 24), 'mouse'), 'loop')
  // It passed its start: still a loop.
  assert.equal(readStroke(round(60, 1.1), 'mouse'), 'loop')
})

test('three quarters of a circle, a hook or a line drawn back are lines', () => {
  assert.equal(readStroke(round(60, 0.6), 'mouse'), 'line')
  assert.equal(readStroke([...line({ x: 0, y: 0 }, { x: 200, y: 0 }), ...line({ x: 200, y: 4 }, { x: 5, y: 6 })], 'mouse'), 'line')
  assert.equal(readStroke(line({ x: 0, y: 0 }, { x: 300, y: 80 }), 'mouse'), 'line')
  // Too small to be meant.
  assert.equal(readStroke(round(9, 1, 1, 14), 'mouse'), 'line')
})

test('a full turn is counted, a straight line turns by nothing', () => {
  assert.ok(Math.abs(turned(round(80, 1)) - 2 * Math.PI) < 0.7)
  assert.ok(turned(line({ x: 0, y: 0 }, { x: 300, y: 0 })) < 0.01)
})

test('the tip that rests is timed, its tremor is not a move', () => {
  const stroke = new Stroke('pen', { x: 0, y: 0 }, 0)
  assert.equal(stroke.add({ x: 40, y: 0 }, 100), true)
  assert.equal(stroke.add({ x: 40.5, y: 0.5 }, 300), false)
  stroke.add({ x: 42, y: 1 }, 450)
  assert.equal(stroke.rested(520), 420)
  stroke.add({ x: 60, y: 1 }, 600)
  assert.equal(stroke.rested(620), 20)
})

const held = { holding: true, space: false }
const empty = { holding: false, space: false }

test('the mouse draws with an ink; Space, the right button and an empty hand move the land', () => {
  const rules = new HandRules()
  const mouse = (button: number) => ({ pointerType: 'mouse', button })
  assert.equal(rules.roleOf(mouse(0), 0, held), 'draw')
  assert.equal(rules.roleOf(mouse(2), 0, held), 'move')
  assert.equal(rules.roleOf(mouse(0), 0, { holding: true, space: true }), 'move')
  assert.equal(rules.roleOf(mouse(0), 0, empty), 'move')
})

test('the Pencil never turns the land, and once seen it is the only one to draw', () => {
  const rules = new HandRules()
  const finger = { pointerType: 'touch', button: 0, width: 20, height: 22 }
  assert.equal(rules.roleOf(finger, 0, held), 'draw')
  assert.equal(rules.roleOf(finger, 0, empty), 'move')
  rules.pen(1000, true)
  assert.equal(rules.roleOf({ pointerType: 'pen', button: 0 }, 1000, held), 'draw')
  assert.equal(rules.roleOf({ pointerType: 'pen', button: 0 }, 1000, empty), 'point')
  // The palm, while the Pencil writes and just after.
  assert.equal(rules.roleOf(finger, 1100, held), 'ignore')
  rules.pen(2000, false)
  assert.equal(rules.roleOf(finger, 2200, held), 'ignore')
  assert.equal(rules.roleOf(finger, 3000, held), 'move')
  assert.equal(rules.roleOf({ ...finger, width: 90 }, 3000, held), 'ignore')
})

test('a second finger that comes at once was a pinch, a later one is not', () => {
  assert.equal(HandRules.pinches({ ms: 90, px: 60 }), true)
  assert.equal(HandRules.pinches({ ms: 900, px: 10 }), true)
  assert.equal(HandRules.pinches({ ms: 900, px: 200 }), false)
})

test('the new hand is asked for by the address and remembered by the browser', () => {
  const kept = new Map<string, string>()
  const memory = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) }, removeItem: (k: string) => { kept.delete(k) } }
  assert.equal(strokeHandAsked('', memory), false)
  assert.equal(strokeHandAsked('?hand=stroke&year=4', memory), true)
  assert.equal(strokeHandAsked('', memory), true)
  assert.equal(strokeHandAsked('?hand=classic', memory), false)
  assert.equal(strokeHandAsked('', memory), false)
  // A browser that keeps nothing follows the address.
  assert.equal(strokeHandAsked('?hand=stroke', null), true)
  assert.equal(strokeHandAsked('', { ...memory, getItem: () => { throw new Error('refused') } }), false)
})
