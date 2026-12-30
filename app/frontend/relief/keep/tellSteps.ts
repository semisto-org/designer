// « Annuler », « Rétablir », a jump through the history and the answer to a
// question, told as they turn out: the word waits for what the map says.

import { t } from '@/lib/i18n'
import type { Direction, UndoEntry } from '@/map/editor/history'
import type { Keeper } from './keeper.ts'
import type { Came, Parcel } from './outbox.ts'

/** Without an answer in this long (ms), what is under way is said. */
const SLOW_MS = 700

/** What to say when it is done, when it waits for the network, and meanwhile. */
type Told = Record<'done' | 'waits' | 'slow', string>

const ONE = { undo: { done: 'undo.undone', waits: 'relief_repair.steps.undone_here', slow: 'relief_repair.steps.undoing' }, redo: { done: 'undo.redone', waits: 'relief_repair.steps.redone_here', slow: 'relief_repair.steps.redoing' } } as const
const SEVERAL = { undo: { done: 'relief_repair.steps.back', waits: 'relief_repair.steps.back_here', slow: 'relief_repair.steps.going_back' }, redo: { done: 'relief_repair.steps.forward', waits: 'relief_repair.steps.forward_here', slow: 'relief_repair.steps.going_forward' } } as const

const told = (keys: { [when in keyof Told]: string }, values: Record<string, string | number>): Told => ({ done: t(keys.done, values), waits: t(keys.waits, values), slow: t(keys.slow, values) })
const stepped = (direction: Direction, label: string) => told(ONE[direction], { label })
const jumped = (count: number) => told(SEVERAL[count < 0 ? 'undo' : 'redo'], { count: Math.abs(count) })

/** `choice` made on a question of `parcel` about « name ». */
export type Settled = { parcel: Parcel; choice: 'mine' | 'theirs' | 'both'; gone: boolean; name: string; /** Null: the person, elsewhere; empty: nobody knows who. */ who: string | null; copy: string }

export function tellSteps({ keeper, say, seen, failed }: {
  keeper: Pick<Keeper, 'get' | 'step' | 'go' | 'outcome' | 'outbox'>
  say: (text: string | null) => void
  /** The step is on the map: its outlines show for a moment. */
  seen: (entry: UndoEntry) => void
  /** Why a step could not be done. */
  failed: (error: unknown) => string
}) {
  /** Only the last thing asked speaks. */
  let turn = 0

  const refused = (error: unknown) => say(failed(error))

  async function tell(words: Told, came: () => Promise<Came>, then?: () => void) {
    const mine = ++turn
    const latest = () => mine === turn
    const slow = setTimeout(() => { if (latest()) say(words.slow) }, SLOW_MS)
    const is = await came()
    clearTimeout(slow)
    if (is === 'done' || is === 'waits') then?.()
    if (!latest()) return
    if (is === 'done' || is === 'waits') say(words[is])
    // Called off before it was done.
    else if (is === 'dropped') say(t('relief_repair.steps.called_off'))
    // The card that asks, or that says why, speaks for itself.
    else say(null)
  }

  return {
    step(direction: Direction) {
      const { done, undone } = keeper.get()
      const next = direction === 'undo' ? done[done.length - 1] : undone[0]
      if (!next) { turn++; return say(t(`relief_repair.steps.nothing_to_${direction}`)) }
      const { label } = next
      void keeper.step(direction).then((entry) => entry && tell(stepped(direction, label), () => keeper.outcome(), () => seen(entry)), refused)
    },
    /** Straight to a moment of the thread; the next jump waits for this one. */
    go(count: number) {
      if (keeper.get().going) return
      void keeper.go(count).then((steps) => {
        if (steps) return tell(jumped(count < 0 ? -steps : steps), () => keeper.outcome())
      }, refused)
    },
    settled({ parcel, choice, gone, name, who, copy }: Settled) {
      if (choice !== 'mine') {
        turn++
        return say(choice === 'both' ? t('relief_repair.settled.both', { name: copy }) : gone ? t('relief_repair.settled.gone', { name }) : who ? t('relief_repair.settled.theirs', { who }) : t(who == null ? 'relief_repair.settled.now' : 'relief_repair.settled.other'))
      }
      const { through, done, label, token } = parcel
      const words = through ? jumped(done === 'undo' ? -through.length : through.length) : stepped(done === 'undo' ? 'undo' : 'redo', label)
      const kept = done === 'undo' || through ? words.done : gone ? t('relief_repair.settled.back', { name }) : t('relief_repair.settled.mine')
      void tell({ ...words, done: kept }, () => keeper.outbox.came(token))
    },
  }
}
