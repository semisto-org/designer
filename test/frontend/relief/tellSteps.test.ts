import '../support/app.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Came } from '../../../app/frontend/relief/keep/outbox.ts'
import type { UndoEntry } from '../../../app/frontend/map/editor/history.ts'

const { tellSteps } = await import('../../../app/frontend/relief/keep/tellSteps.ts')
const { copyName } = await import('../../../app/frontend/relief/keep/names.ts')

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const LABEL = 'le déplacement de « Banc »'

/** A page that hears what is said, and a map that answers when it is told to. */
function page(done = [LABEL], undone: string[] = []) {
  const entries = (labels: string[]) => labels.map((label) => ({ label }) as UndoEntry)
  const heard: Array<string | null> = []
  const answers: Array<(came: Came) => void> = []
  const seen: string[] = []
  const asked: number[] = []
  const state = { done: entries(done), undone: entries(undone), going: 0 }
  const told = () => new Promise<Came>((resolve) => { answers.push(resolve) })
  const steps = tellSteps({
    keeper: {
      get: () => state, step: async (direction: string) => (direction === 'undo' ? state.done.at(-1) : state.undone[0]) ?? null,
      go: async (count: number) => { asked.push(count); state.going = Math.abs(count); return Math.abs(count) }, outcome: told, outbox: { came: told },
    } as never,
    say: (text) => heard.push(text), seen: ({ label }) => seen.push(label), failed: String,
  })
  return { steps, heard, seen, state, asked, answer: async (came: Came, i = 0) => { answers[i](came); await wait(0) } }
}

test('« Annulé » is said once the map has it, not before', async () => {
  const { steps, heard, seen, answer } = page()
  steps.step('undo')
  await wait(5)
  assert.deepEqual([heard, seen], [[], []])
  await answer('done')
  assert.deepEqual([heard, seen], [[`Annulé : ${LABEL}.`], [LABEL]])
})

test('when the map asks, the card speaks and the bar says nothing', async () => {
  for (const came of ['asked', 'refused'] as const) {
    const { steps, heard, seen, answer } = page([], [LABEL])
    steps.step('redo')
    await wait(5)
    await answer(came)
    assert.deepEqual([heard, seen], [[null], []])
  }
})

test('without network it says so, and a question called off says that nothing changed', async () => {
  for (const [came, said] of [['waits', /^Annulé ici : .*dès que le réseau revient\.$/], ['dropped', /^Rien n'a changé/]] as const) {
    const { steps, heard, answer } = page()
    steps.step('undo')
    await wait(5)
    await answer(came)
    assert.match(heard[0]!, said)
  }
})

test('a slow answer: what is under way is said; only the last press speaks', async () => {
  const { steps, heard, answer } = page([LABEL, 'le deuxième'])
  steps.step('undo')
  await wait(760)
  assert.deepEqual(heard, ["J'annule : le deuxième…"])
  steps.step('undo')
  await wait(5)
  await answer('done', 0)
  assert.equal(heard.length, 1)
  await answer('done', 1)
  assert.equal(heard.length, 2)
})

test('a jump cannot be started twice', async () => {
  const { steps, heard, asked, answer } = page()
  steps.go(-13)
  await wait(5)
  steps.go(-2)
  await wait(5)
  assert.deepEqual(asked, [-13])
  await answer('done')
  assert.deepEqual(heard, ['13 pas en arrière.'])
})

test('nothing to undo here does not say that nothing was done', () => {
  const { steps, heard } = page([])
  steps.step('undo')
  assert.match(heard[0]!, /^Rien à annuler ici.*sur cet appareil/)
})

test('the answer to a question is said for what it does', async () => {
  const parcel = { token: 'a', done: 'undo', label: LABEL } as never
  const about = { parcel, gone: false, name: 'La mare', who: 'Dominique', copy: 'La mare (version de Camille)' }
  const cases = [
    [{ ...about, choice: 'theirs' }, 'On garde la version de Dominique.'],
    [{ ...about, choice: 'theirs', who: null }, "On laisse comme c'est."],
    [{ ...about, choice: 'theirs', gone: true }, '« La mare » reste hors de la carte.'],
    [{ ...about, choice: 'both' }, "J'ai gardé les deux : la tienne s'appelle « La mare (version de Camille) »."],
  ] as const
  for (const [settled, said] of cases) {
    const { steps, heard } = page()
    steps.settled(settled)
    assert.deepEqual(heard, [said])
  }
  const { steps, heard, answer } = page()
  steps.settled({ ...about, choice: 'mine' })
  assert.deepEqual(heard, [])
  await answer('done')
  assert.deepEqual(heard, [`Annulé : ${LABEL}.`])
})

test('a copy takes a name nobody has yet', () => {
  assert.equal(copyName('La mare', 'Camille', new Set(['La mare'])), 'La mare (version de Camille)')
  assert.equal(copyName('La mare', 'Camille', new Set(['La mare (version de Camille)'])), 'La mare (version de Camille 2)')
  assert.equal(copyName('La mare', null, new Set()), 'La mare (autre version)')
})
