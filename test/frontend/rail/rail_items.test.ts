import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseExpanded, phoneBarItems, railItems } from '../../../app/frontend/map/editor/railItems.ts'

const items = [
  { id: 'layers', essential: true },
  { id: 'relief', essential: true },
  { id: 'climate' },
  { id: 'soil' },
]
const ids = (list: { id: string }[]) => list.map((i) => i.id)

test('a step shows its essential tools and counts the others', () => {
  const result = railItems(items, { expanded: false, pinned: [] })
  assert.deepEqual(ids(result.shown), ['layers', 'relief'])
  assert.equal(result.hidden, 2)
})

test('a step the person unfolded shows everything', () => {
  assert.equal(railItems(items, { expanded: true, pinned: [] }).hidden, 0)
})

test('the open panel and the one to do now never hide, in their order', () => {
  const result = railItems(items, { expanded: false, pinned: ['soil', null] })
  assert.deepEqual(ids(result.shown), ['layers', 'relief', 'soil'])
  assert.equal(result.hidden, 1)
})

test('a step without essential tools is never empty', () => {
  const result = railItems([{ id: 'a' }, { id: 'b' }], { expanded: false, pinned: [] })
  assert.equal(result.shown.length, 2)
  assert.equal(result.hidden, 0)
})

test('the unfolded steps survive a broken or foreign value', () => {
  assert.deepEqual(parseExpanded('["observe","plant"]'), ['observe', 'plant'])
  assert.deepEqual(parseExpanded('{"a":1}'), [])
  assert.deepEqual(parseExpanded('not json'), [])
  assert.deepEqual(parseExpanded(null), [])
})

const GROUPS = ['observe', 'map', 'design', 'plant', 'share']
const tools = [
  { id: 'project', group: 'observe', essential: true },
  { id: 'layers', group: 'observe', essential: true },
  { id: 'relief', group: 'observe', essential: true },
  { id: 'sun', group: 'observe', essential: true },
  { id: 'photos', group: 'observe', essential: true },
  { id: 'soil', group: 'observe' },
  { id: 'terrain', group: 'map', essential: true },
  { id: 'palette', group: 'design', essential: true },
  { id: 'zones', group: 'design', essential: true },
  { id: 'sectors', group: 'design' },
  { id: 'discussions', group: 'share', essential: true },
]

test('phone bar: five tools, those of the step in focus first', () => {
  assert.deepEqual(ids(phoneBarItems(tools, { groups: GROUPS, focus: 'observe', pinned: [] })), ['project', 'layers', 'relief', 'sun', 'photos'])
  assert.deepEqual(ids(phoneBarItems(tools, { groups: GROUPS, focus: 'design', pinned: [] })), ['palette', 'zones', 'project', 'layers', 'relief'])
})

test('phone bar: the open panel and the one to do now always take a place', () => {
  const bar = ids(phoneBarItems(tools, { groups: GROUPS, focus: 'observe', pinned: ['soil', null, 'discussions'] }))
  assert.equal(bar.length, 5)
  assert.ok(bar.includes('soil') && bar.includes('discussions'))
  assert.deepEqual(bar, ['project', 'layers', 'relief', 'soil', 'discussions'])
})

test('phone bar: a pinned tool that is not on the map is ignored', () => {
  assert.equal(phoneBarItems(tools, { groups: GROUPS, focus: 'observe', pinned: ['gone'] }).length, 5)
})

test('phoneBarItems: a smaller bar keeps the first tools of the step in focus', () => {
  assert.deepEqual(ids(phoneBarItems(tools, { groups: GROUPS, focus: 'design', pinned: [], size: 4 })), ['palette', 'zones', 'project', 'layers'])
})
