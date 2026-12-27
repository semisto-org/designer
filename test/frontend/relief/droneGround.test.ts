import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stillServes } from '../../../app/frontend/relief/droneGround.ts'

const here = { x: 100, y: 100, span: 60 }

test('the detail read stays while one looks about the same place', () => {
  assert.ok(stillServes(here, { x: 106, y: 95, span: 66 }))
})

test('it is read again once one moves away, comes closer or steps back', () => {
  assert.ok(!stillServes(here, { x: 120, y: 100, span: 60 }))
  assert.ok(!stillServes(here, { x: 100, y: 100, span: 30 }))
  assert.ok(!stillServes(here, { x: 100, y: 100, span: 120 }))
})
