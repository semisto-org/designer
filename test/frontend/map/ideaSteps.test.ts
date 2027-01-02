import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actOf, against, firstAct } from '../../../app/frontend/map/editor/ideaSteps.ts'
import { StepRefused, UndoHistory } from '../../../app/frontend/map/editor/history.ts'

test('an idea begun goes aside and comes back: never a second copy', () => {
  const step = { is: 'begun' as const, id: 7, from: null, plan: 6 }
  assert.deepEqual(actOf(step, 'undo'), { do: 'throw', id: 7, plan: 6, own: true })
  assert.deepEqual(actOf(step, 'redo'), { do: 'back', id: 7, plan: 6 })
})

test('taken back, a choice or a name says what it had left there: someone else’s since then stays', () => {
  assert.deepEqual(actOf({ is: 'kept', id: 7, was: 6 }, 'undo'), { do: 'keep', id: 6, was: 7 })
  assert.deepEqual(actOf({ is: 'named', id: 7, name: 'En haut', was: 'Essai' }, 'undo'), { do: 'name', id: 7, name: 'Essai', was: 'En haut' })
  assert.deepEqual(firstAct({ is: 'named', id: 7, name: 'En haut', was: 'Essai' }), { do: 'name', id: 7, name: 'En haut' })
  assert.equal(actOf({ is: 'kept', id: 7, was: null }, 'undo'), null)
})

test('the opposite of a step, when something was done since', () => {
  assert.deepEqual(against({ is: 'thrown', id: 7 }), { is: 'back', id: 7 })
  assert.deepEqual(against({ is: 'begun', id: 7, from: 6, plan: null }), { is: 'thrown', id: 7 })
  assert.deepEqual(against({ is: 'kept', id: 7, was: 6 }), { is: 'kept', id: 6, was: 7 })
})

test('a step to an idea is kept with the others, waits where it is without network, and leaves the list once refused', async () => {
  const none = { undo: async () => assert.fail(), redo: async () => assert.fail() }
  const first = new UndoHistory({ limit: Infinity })
  first.record({ label: 'le choix', idea: { is: 'kept', id: 7, was: 6 }, ...none })
  const later = new UndoHistory({ limit: Infinity })
  later.restore(JSON.parse(JSON.stringify(first.kept())))
  const asked: unknown[] = []
  let fails: Error | null = new Error('no network')
  later.remake = async (idea, direction) => { asked.push([idea.is, direction]); if (fails) throw fails }
  await assert.rejects(later.undo(), /no network/)
  assert.deepEqual([later.canUndo, later.canRedo], [true, false])
  fails = null
  assert.equal((await later.undo())?.label, 'le choix')
  assert.equal(later.canRedo, true)
  fails = new StepRefused('Quelqu’un en a gardé une autre')
  await assert.rejects(later.redo(), /gardé une autre/)
  assert.deepEqual([later.canUndo, later.canRedo], [false, false])
  assert.deepEqual(asked, [['kept', 'undo'], ['kept', 'undo'], ['kept', 'redo']])
})
