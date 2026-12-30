import { tf as t } from '@/lib/content'
import type { Side } from './marks.ts'
import { said, type NameOf } from './said.ts'

/** What differs in one idea, in words, on a slip under its name. */
export function Slip({ side: { own, moves, changed, missing }, nameOf }: { side: Side; nameOf: NameOf }) {
  return (
    <div className="idea-slip mt-2 w-fit max-w-88 bg-paper/92 px-3 py-1.5 font-hand text-xl font-semibold leading-6 text-loam-950">
      {own.length > 0 && <p>{t('relief_ideas.differ.own', { what: said(own, nameOf) })}</p>}
      {moves.length > 0 && <p>{t('relief_ideas.differ.moved', { what: said(moves.flatMap((move) => move.here), nameOf) })}</p>}
      {changed.length > 0 && <p>{t('relief_ideas.differ.changed', { what: said(changed, nameOf) })}</p>}
      {missing.length > 0 && <p className="text-loam-600">{t('relief_ideas.differ.missing', { what: said(missing, nameOf) })}</p>}
    </div>
  )
}
