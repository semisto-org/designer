import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withoutSecretLinks } from '../../../app/frontend/lib/secretLinks.ts'

const TOKEN = 'Ab3'.padEnd(40, 'x')

test('an error report leaves without the address that opens a client\'s page', () => {
  const event = { request: { url: `https://terranova.test/balade/${TOKEN}?lang=nl` }, breadcrumbs: [{ category: 'fetch', data: { url: `/balade/${TOKEN}/terrain/grid`, status_code: 500 } }, { message: `"/conversation/${TOKEN}"` }] }
  const sent = withoutSecretLinks(event)
  assert.equal(JSON.stringify(sent).includes(TOKEN), false)
  assert.equal(sent.request.url, 'https://terranova.test/balade/…?lang=nl')
  assert.equal(sent.breadcrumbs[0].data?.url, '/balade/…/terrain/grid')
})

test('any other report is untouched', () => {
  const event = { request: { url: 'https://terranova.test/maps/12/relief' } }
  assert.equal(withoutSecretLinks(event), event)
})
