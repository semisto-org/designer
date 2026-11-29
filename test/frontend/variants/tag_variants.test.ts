import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nameKey, tagChoices } from '../../../app/frontend/map/variants/tagVariants.ts'

test('a tag named like a variant stays listed, with that variant', () => {
  const choices = tagChoices(
    [{ tag: 'jardin-forêt', count: 175 }, { tag: 'Nord', count: 3 }],
    [{ id: 7, name: ' Jardin-forêt ' }],
  )
  assert.deepEqual(choices.map((c) => [c.tag, c.count, c.variant?.id ?? null]), [['jardin-forêt', 175, 7], ['Nord', 3, null]])
})

test('accents stay significant, case and edge spaces do not', () => {
  assert.equal(nameKey('  JARDIN-FORÊT '), nameKey('jardin-forêt'))
  assert.notEqual(nameKey('Jardin-foret'), nameKey('Jardin-forêt'))
})
