import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alreadyGone } from '../../../app/frontend/drone/removal.ts'

test('a view the server no longer knows was already removed elsewhere', () => {
  assert.equal(alreadyGone(Object.assign(new Error('HTTP 404'), { status: 404 })), true)
})

test('any other refusal or a cut connection is a real failure', () => {
  assert.equal(alreadyGone(Object.assign(new Error('busy'), { status: 409 })), false)
  assert.equal(alreadyGone(Object.assign(new Error('read only'), { status: 403 })), false)
  assert.equal(alreadyGone(new TypeError('Failed to fetch')), false)
  assert.equal(alreadyGone(null), false)
})
