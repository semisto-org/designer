import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodesApart } from '../../../app/frontend/relief/groundPicture.ts'

test('the photograph is decoded apart, except by a Safari that cannot turn it over', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'
  assert.equal(decodesApart(`${mac} Version/18.1 Safari/605.1.15`, true), true)
  assert.equal(decodesApart(`${mac} Version/16.6 Safari/605.1.15`, true), false)
  assert.equal(decodesApart('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36', true), true)
  assert.equal(decodesApart('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0', true), true)
  // An application's own window on an iPad gives no version: the file, as before.
  assert.equal(decodesApart('Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari/604.1', true), false)
  assert.equal(decodesApart('anything', false), false)
})
