import clsx from 'clsx'
import { Check, MapPinned, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Fold } from '@/components/ui/Fold'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import type { Picked } from './onLand.tsx'
import type { FieldPhase, FieldWork } from './types.ts'
import { gathered, stakings } from './works.ts'

/** What a line leads to; nothing while the phases are only looked at. */
export type WorkActs = { busy: boolean; onStakes: (ids: number[]) => void; onTask?: (work: FieldWork) => void }

/** The works of a phase or a layer: when each can be done, why it waits, and what to do about it now. */
export function WorkList({ works, open = false, picked, onPick, acts }: {
  works: readonly FieldWork[]
  open?: boolean
  picked: Picked
  onPick: (picked: Picked) => void
  acts?: WorkActs
}) {
  return (
    <ul className={clsx('divide-y divide-loam-200/70', !open && 'border-l-2 border-loam-200 pl-1')}>
      {gathered(works, (count, species) => t('field_day.book.plants', { count, species })).map((work) => {
        const on = picked?.key === work.key
        return (
          <li key={work.key}>
            <RowButton aria-pressed={on} onClick={() => onPick(on ? null : { key: work.key, ids: work.featureIds })} className={clsx('min-h-[44px] items-center! gap-2! px-2 py-1.5', on && 'bg-white/80')}>
              <span className={clsx('min-w-0 flex-1 leading-snug', work.state === 'done' ? 'text-loam-500 line-through decoration-loam-400' : 'text-loam-900')}>{work.label}</span>
              <StateNote work={work} />
            </RowButton>
            {on && work.state !== 'done' && (
              <div className="field-turn px-2 pb-3">
                <p className="text-sm leading-snug text-loam-700">{whyThen(work)}</p>
                {work.each && work.each.length > 1 && <Nursery each={work.each} />}
                {acts && <Acts work={work} {...acts} />}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Acts({ work, busy, onStakes, onTask }: { work: FieldWork } & WorkActs) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {stakings(work).map(({ ids, line, rank }) => (
        <Button key={ids[0]} size="sm" variant="secondary" className="min-h-[44px]" onClick={() => onStakes(ids)}>
          <MapPinned className="size-4" aria-hidden />
          {line ? t('field_day.book.stakes_of', { work: line }) : t(rank === 'first' ? 'field_day.book.stakes_first' : rank === 'next' ? 'field_day.book.stakes_next' : 'field_day.book.stakes', { count: ids.length })}
        </Button>
      ))}
      {onTask && <Button size="sm" variant="ghost" className="min-h-[44px]" disabled={busy} onClick={() => onTask(work)}><Plus className="size-4" aria-hidden />{t('field_day.book.to_tasks')}</Button>}
    </div>
  )
}

/** What one asks the nursery for: how many of each. */
function Nursery({ each }: { each: NonNullable<FieldWork['each']> }) {
  return (
    <div className="mt-2">
      <p className="font-hand text-lg font-semibold leading-none text-prune-700">{t('field_day.book.species')}</p>
      <ul className="mt-1.5 columns-2 gap-4 text-sm leading-snug text-loam-800">
        {each.map(({ name, count }) => <li key={name} className="break-inside-avoid py-0.5 tabular-nums">{count} <span className="text-loam-500" aria-hidden>×</span> {name}</li>)}
      </ul>
    </div>
  )
}

/** One phase, folded under its name and when it comes. */
export function PhaseFold({ phase, when, open, children }: { phase: FieldPhase; when: string; open: boolean; children: ReactNode }) {
  return (
    <div className="[&>div>button]:min-h-[44px]">
      <Fold defaultOpen={open} label={
        <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-base">
          <span>{phase.name}</span>
          <span className="shrink-0 font-hand text-lg font-semibold leading-tight text-loam-600">{when}</span>
        </span>
      }>{children}</Fold>
    </div>
  )
}

function StateNote({ work }: { work: FieldWork }) {
  if (work.state === 'done') return <Check className="size-5 shrink-0 text-leaf-600" aria-label={t('field_day.book.done')} />
  const wait = work.state === 'wait'
  const text = !wait ? t(work.state === 'partly' ? 'field_day.book.partly' : 'field_day.book.now') : work.waits?.month ? t('field_day.book.in_month', { month: work.waits.month }) : t('field_day.book.after_digging')
  return <span className={clsx('shrink-0 font-hand text-xl font-semibold leading-none', wait ? 'text-loam-600' : 'text-leaf-700')}>{text}</span>
}

/** Why now, or why not yet: never a « maintenant » without its reason. */
function whyThen({ waits, state, season, digs, layer }: FieldWork): string {
  if (!waits) return t(season && season !== 'any' ? 'field_day.book.why.in_season' : 'field_day.book.why.free')
  const month = waits.month ?? ''
  if (waits.reason === 'digging' && layer === 'access' && state === 'wait') return t('field_day.book.why.digging_way', { work: waits.work ?? '' })
  if (waits.reason === 'digging' && layer !== 'plants' && state === 'partly') return t('field_day.book.why.digging_part', { work: waits.work ?? '' })
  if (waits.reason === 'digging') return t(state === 'partly' ? 'field_day.book.why.digging_some' : 'field_day.book.why.digging', { work: waits.work ?? '', count: waits.count ?? 1 })
  if (waits.reason === 'phase') return t('field_day.book.why.phase', { month })
  if (waits.reason === 'outside') return t('field_day.book.why.outside', { month })
  if (waits.season === 'dry' && digs?.how === 'buried') return t('field_day.book.why.buried', { month })
  if (waits.season === 'dry' && digs?.m3) return t('field_day.book.why.levelled', { month, m3: digs.m3 })
  return t(`field_day.book.why.${waits.season === 'dry' ? 'dry' : waits.season === 'dormant' ? 'dormant' : 'season'}`, { month })
}
