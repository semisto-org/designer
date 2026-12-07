import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PARTS_ABOVE, partsEndpoint, versionPartsEndpoint } from '../../../app/frontend/documents/parts.ts'

test('a heavy document for a map library goes in parts (Cloudflare refuses requests over 100 MB)', () => {
  assert.equal(partsEndpoint('/maps/3/documents', 154_118_429), '/maps/3/document_uploads')
  assert.equal(partsEndpoint('/maps/3/documents', PARTS_ABOVE + 1), '/maps/3/document_uploads')
})

test('a light document, or one sent through another endpoint, goes in one request', () => {
  assert.equal(partsEndpoint('/maps/3/documents', PARTS_ABOVE), null)
  assert.equal(partsEndpoint('/p/abc123/documents', 154_118_429), null)
})

test('a heavy new version of a library document goes in parts too', () => {
  assert.deepEqual(versionPartsEndpoint('/maps/3/documents/545/versions', 154_118_429), { base: '/maps/3/document_uploads', documentId: 545 })
  assert.equal(versionPartsEndpoint('/maps/3/documents/545/versions', PARTS_ABOVE), null)
})
