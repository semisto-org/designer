import { test } from 'node:test'
import assert from 'node:assert/strict'
import { panelToOpen, railPanels } from '../../../app/frontend/map/editor/designSteps.ts'
import { railItems } from '../../../app/frontend/map/editor/railItems.ts'

const panels = [
  { id: 'journey', hiddenFromRail: true },
  { id: 'palette', essential: true },
  { id: 'design-phases' },
  { id: 'variants' },
  { id: 'plant-list', essential: true },
  { id: 'actions', essential: true },
]
const ids = (list: { id: string }[]) => list.map((p) => p.id)

test('a free or Home map lists its panels as they are', () => {
  assert.deepEqual(railPanels(panels, false), panels)
  assert.deepEqual(railPanels(panels, undefined), panels)
})

test('a Pro or Team map lists no « Passer à l’action », and « Phases du projet » without unfolding', () => {
  const listed = railPanels(panels, true)
  assert.ok(!ids(listed).includes('actions'))
  assert.ok(ids(railItems(listed, { expanded: false, pinned: [] }).shown).includes('design-phases'))
  assert.equal(panels.find((p) => p.id === 'design-phases')?.essential, undefined, 'the registry itself is left alone')
})

test('a link to the four steps opens the project’s phases on a Pro or Team map only', () => {
  assert.equal(panelToOpen('journey', true), 'design-phases')
  assert.equal(panelToOpen('journey', false), 'journey')
  assert.equal(panelToOpen('actions', true), 'actions', 'a request already sent can still be followed')
  assert.equal(panelToOpen(null, true), null)
})
