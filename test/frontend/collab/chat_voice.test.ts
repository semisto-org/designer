import assert from 'node:assert/strict'
import test from 'node:test'
import { clock, loudness } from '../../../app/frontend/collab/chat/voice.ts'

test('the clock counts minutes and seconds', () => {
  assert.equal(clock(0), '0:00')
  assert.equal(clock(12.9), '0:12')
  assert.equal(clock(65), '1:05')
  assert.equal(clock(300), '5:00')
})

test('loudness goes from silence to a loud voice', () => {
  assert.equal(loudness([128, 128]), 0)
  assert.equal(loudness([128, 140, 120]), 23)
  assert.equal(loudness([0, 255]), 100)
})
