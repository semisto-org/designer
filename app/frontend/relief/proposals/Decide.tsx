import { Check, Layers2, Move, Pencil, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { formatNumber } from '@/relief/format'
import { capital } from '@/relief/keep/names'
import { Warned } from '@/relief/stroke/Warned'
import type { HeldState } from '@/relief/repair/RepairHand'
import { SKETCH_YEARS } from './proposalsModel.ts'
import type { Whose } from './whose.ts'

/** Beside a proposal one holds: why the AI put it there, what the land says of it, and the person's word on it. */
export function Decide({ state: { lines, warnings, beneath }, reason, whose, grown, touch, onDecide, onBeneath, onClose }: {
  state: HeldState
  reason: string | null
  whose: Whose
  /** How tall it will stand, as the pencil draws it on the land (m). */
  grown: number | null
  touch: boolean
  onDecide: (accept: boolean) => void
  onBeneath: () => void
  onClose: () => void
}) {
  if (!lines) return null
  return (
    <div className="p-3.5 pt-2.5">
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 font-hand text-xl leading-tight text-prune-700"><Pencil className="size-4 shrink-0" aria-hidden />{t(`relief_proposals.card.mark.${whose.is}`, whose.is === 'theirs' ? { name: whose.name } : {})}</p>
          <p className="font-serif text-xl font-semibold leading-tight text-loam-900">{capital(lines.title)}</p>
        </div>
        <IconButton label={t('relief_proposals.card.close')} onClick={onClose} className="-mr-2.5 -mt-2 size-12!"><X /></IconButton>
      </div>
      <p className="proposal-reason my-2 max-h-44 overflow-y-auto pl-2.5 font-hand text-[1.4rem] leading-[1.2] text-prune-950">{reason || t(`relief_proposals.card.no_reason.${whose.is === 'mine' ? 'mine' : 'any'}`)}</p>
      {grown != null && <p className="text-sm leading-snug text-loam-800">{t('relief_proposals.card.grown', { years: SKETCH_YEARS, height: formatNumber(grown) })}</p>}
      {lines.more.map((line) => <p key={line} className="text-sm leading-snug text-loam-800">{capital(line)}</p>)}
      {warnings.map((one) => <Warned key={one.text} tone={one.tone} className="text-sm leading-snug">{one.text}</Warned>)}
      <p className="mt-1.5 flex items-start gap-1.5 text-sm leading-snug text-loam-700"><Move className="mt-0.5 size-4 shrink-0 text-prune-600" aria-hidden />{t(touch ? 'relief_proposals.card.adjust_touch' : 'relief_proposals.card.adjust_mouse')}</p>
      <div className="mt-2.5 flex gap-2">
        <Button variant="leaf" className="min-h-12 flex-1" onClick={() => onDecide(true)}><Check className="size-5" aria-hidden />{t('relief_proposals.card.accept')}</Button>
        <Button variant="secondary" className="min-h-12 flex-1" onClick={() => onDecide(false)}><X className="size-5" aria-hidden />{t('relief_proposals.card.refuse')}</Button>
      </div>
      {beneath && (
        <Button size="sm" variant="ghost" className="-mx-2.5 mt-1 min-h-12 max-w-full" onClick={onBeneath}>
          <Layers2 className="size-4 shrink-0" aria-hidden /><span className="truncate">{t('relief_repair.held.beneath', { name: beneath })}</span>
        </Button>
      )}
    </div>
  )
}
