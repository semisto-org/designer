import { Link } from '@inertiajs/react'
import clsx from 'clsx'
import { ChevronDown, Footprints, Move } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatDate } from '@/collab/time'
import { Button, buttonClass } from '@/components/ui/Button'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import type { NumberedRemark, RemarkAction } from './model'

const TONE = { now: 'bg-prune-700', later: 'bg-humus-500', seen: 'bg-leaf-600' }

/** One remark: its number on the plan and its title, and once opened why, what to do, and where to go and look. */
export function RemarkRow({ mapId, remark, open, canEdit, busy, onToggle, onOutside, onMove, onUnsee }: {
  mapId: number
  remark: NumberedRemark
  open: boolean
  canEdit: boolean
  busy: boolean
  onToggle: () => void
  onOutside: () => void
  onMove: (action: Extract<RemarkAction, { kind: 'move' }>) => void
  onUnsee: () => void
}) {
  const { action, seen } = remark
  const tone = seen ? TONE.seen : remark.now ? TONE.now : TONE.later
  return (
    <li id={`remark-${remark.number}`} className="scroll-mt-24">
      <RowButton aria-expanded={open} onClick={onToggle} className="items-center px-4 py-3.5">
        <span className={clsx('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white', tone)}>{remark.number}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-loam-600">{t(`diagnosis.themes.${remark.theme}`)}</span>
          <span className="block font-semibold text-loam-900">{remark.title}</span>
        </span>
        <ChevronDown className={clsx('h-5 w-5 shrink-0 text-loam-500 transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
      </RowButton>
      {open && (
        <div className="space-y-3 px-4 pb-5 sm:pl-14">
          <p className="leading-relaxed text-loam-800">{remark.why}</p>
          {remark.todo && <p className="leading-relaxed text-loam-800"><strong>{t('diagnosis.remark.todo')}</strong> {remark.todo}</p>}
          <p className="text-sm text-loam-600">{t('diagnosis.remark.source', { source: remark.source })}</p>
          {seen && <p className="text-sm text-leaf-800">{seen.by ? t('diagnosis.remark.seen_by', { date: formatDate(seen.at), name: seen.by }) : t('diagnosis.remark.seen_on', { date: formatDate(seen.at) })}</p>}
          <Actions>
            {canEdit && action?.kind === 'move' && !seen && (
              <Button className="min-h-11" disabled={busy} onClick={() => onMove(action)}>
                <Move className="h-4 w-4" aria-hidden />{t('diagnosis.remark.move', { name: action.name, distance: action.distanceM })}
              </Button>
            )}
            {!seen && (
              <Button variant="secondary" className="min-h-11" onClick={onOutside}><Footprints className="h-4 w-4" aria-hidden />{t('diagnosis.remark.outside')}</Button>
            )}
            {action && <Link href={`/maps/${mapId}?feature=${action.featureId}`} className={buttonClass('ghost', 'md', 'min-h-11')}>{t('diagnosis.remark.open')}</Link>}
            {seen && canEdit && <Button variant="ghost" className="min-h-11" onClick={onUnsee}>{t('diagnosis.remark.unsee')}</Button>}
          </Actions>
        </div>
      )}
    </li>
  )
}

const Actions = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-2 pt-1">{children}</div>
