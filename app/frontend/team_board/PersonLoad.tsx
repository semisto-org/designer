import { Link } from '@inertiajs/react'
import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { Pill } from '@/components/ui/Pill'
import { api } from '@/lib/api'
import { tf } from '@/lib/content'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { durationInput, formatDuration, formatMonth, parseDuration } from '@/time_entries/format'
import type { BoardMemberLoad, LoadMonth, MemberHours } from '@/types/teamBoard'
import { formatDay, toDate, useBoard } from './board'

const shortMonth = new Intl.DateTimeFormat(localeTag(), { month: 'short' })
const monthName = (month: string) => shortMonth.format(toDate(`${month}-01`))
const PENCILLED = 'border border-dashed border-leaf-600 bg-[repeating-linear-gradient(135deg,var(--color-leaf-200)_0_2px,var(--color-leaf-50)_2px_5px)]'
const over = (m: LoadMonth) => m.availableMinutes != null && m.signedMinutes > m.availableMinutes
const hours = (minutes: number) => tf('team_board.load.hours', { hours: Math.round(minutes / 60) })

/** One line that answers « when could they take a project? ». */
export function FreeLine({ load, today }: { load: MemberHours; today: string }) {
  const signed = load.steps.filter((s) => !s.pencilled)
  const crowded = load.months.filter(over).map((m) => monthName(m.month))
  const last = signed.map((s) => s.endsOn).sort().pop()
  return (
    <p className="text-sm text-loam-700">
      {load.freeOn
        ? load.freeOn <= today ? t('team_board.load.free_now') : t('team_board.load.free_on', { date: formatDay(load.freeOn) })
        : last && t('team_board.load.until', { date: formatDay(last) })}
      {crowded.length > 0 && <span className="block font-semibold text-clay-700">{t('team_board.load.over_in', { months: crowded.join(', ') })}</span>}
    </p>
  )
}

/**
 * The six months to come of one person: the hours of their signed steps
 * against the hours they have (the pale track), and beside them, never on
 * top, those of the steps still pencilled in.
 */
export function LoadStrip({ load }: { load: MemberHours }) {
  const top = Math.max(1, ...load.months.map((m) => Math.max(m.availableMinutes ?? 0, m.signedMinutes, m.pencilledMinutes)))
  const height = (minutes: number) => `${minutes > 0 ? Math.max(6, (minutes / top) * 100) : 0}%`
  return (
    <ul className="grid grid-cols-6 gap-1.5">
      {load.months.map((m) => {
        const text = [
          `${formatMonth(m.month)} : ${hours(m.signedMinutes)}`,
          m.availableMinutes != null && t('team_board.load.of_available', { hours: hours(m.availableMinutes) }),
          m.pencilledMinutes > 0 && t('team_board.load.plus_pencilled', { hours: hours(m.pencilledMinutes) }),
        ].filter(Boolean).join(', ')
        return (
          <li key={m.month} title={text} aria-label={text}>
            <span aria-hidden className="relative flex h-12 items-end gap-0.5 border-b border-loam-300">
              {m.availableMinutes != null && <span style={{ height: height(m.availableMinutes) }} className="absolute inset-x-0 bottom-0 rounded-t bg-loam-100" />}
              <span style={{ height: height(m.signedMinutes) }} className={clsx('relative flex-1 rounded-t', over(m) ? 'bg-clay-500' : 'bg-leaf-500')} />
              {m.pencilledMinutes > 0 && <span style={{ height: height(m.pencilledMinutes) }} className={clsx('relative flex-1 rounded-t', PENCILLED)} />}
            </span>
            <span aria-hidden className="mt-0.5 block text-center text-sm text-loam-500">{monthName(m.month)}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** One person's months and steps, and the hours they give the team in a week. */
export function PersonDialog({ person, onClose, onChanged }: { person: BoardMemberLoad | null; onClose: () => void; onChanged: () => void }) {
  const load = person?.load
  if (!person || !load) return <Dialog open={false} onClose={onClose} title="">{null}</Dialog>
  return (
    <Dialog open onClose={onClose} title={person.name}>
      <div className="space-y-6">
        <WeeklyHours key={person.id} load={load} you={person.you} onSaved={onChanged} />
        {load.steps.length === 0 ? (
          <p className="text-loam-700">{tf('team_board.load.no_steps')}</p>
        ) : (
          <>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-loam-200 text-left text-loam-600">
                  <th scope="col" className="py-1.5 font-medium">{t('team_board.load.month')}</th>
                  <th scope="col" className="py-1.5 text-right font-medium">{t('team_board.load.signed')}</th>
                  <th scope="col" className="py-1.5 text-right font-medium">{t('team_board.season.forecast')}</th>
                  <th scope="col" className="py-1.5 text-right font-medium">{t('team_board.load.available')}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {load.months.map((m) => (
                  <tr key={m.month} className="border-b border-loam-100">
                    <th scope="row" className="py-1.5 text-left font-normal text-loam-800 first-letter:uppercase">{formatMonth(m.month)}</th>
                    <td className={clsx('py-1.5 text-right', over(m) ? 'font-semibold text-clay-700' : 'text-loam-900')}>{hours(m.signedMinutes)}</td>
                    <td className="py-1.5 text-right text-loam-600">{m.pencilledMinutes > 0 ? hours(m.pencilledMinutes) : ''}</td>
                    <td className="py-1.5 text-right text-loam-600">{m.availableMinutes != null ? hours(m.availableMinutes) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <section>
              <h3 className="font-serif text-xl text-prune-800">{t('team_board.load.steps')}</h3>
              <ul className="mt-1 divide-y divide-loam-100">
                {load.steps.map((step) => (
                  <li key={step.stepId} className="flex items-start justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0">
                      <Link href={`/maps/${step.mapId}/tasks?step=${step.stepId}`} className="font-semibold text-prune-700 hover:underline">{step.name}</Link>
                      <span className="block text-loam-600">
                        {step.title}, {step.late ? t('team_board.load.late', { date: formatDay(step.endsOn) }) : t('team_board.load.until_date', { date: formatDay(step.endsOn) })}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-semibold tabular-nums text-loam-900">{tf('team_board.load.left', { hours: formatDuration(step.leftMinutes) })}</span>
                      <span className="block text-loam-600">{tf('team_board.load.planned', { hours: formatDuration(step.plannedMinutes) })}</span>
                      {step.pencilled && <Pill tone="neutral">{t('team_board.season.forecast_legend')}</Pill>}
                    </span>
                  </li>
                ))}
              </ul>
              {load.onSiteMinutes > 0 && <p className="mt-2 font-hand text-xl text-leaf-700">{tf('team_board.load.on_site', { hours: formatDuration(load.onSiteMinutes) })}</p>}
            </section>
            <p className="text-sm text-loam-600">{tf('team_board.load.method')}</p>
          </>
        )}
      </div>
    </Dialog>
  )
}

function WeeklyHours({ load, you, onSaved }: { load: MemberHours; you: boolean; onSaved: () => void }) {
  const { teamId, notify } = useBoard()
  const saved = load.weeklyMinutes ? durationInput(load.weeklyMinutes) : ''
  const [text, setText] = useState(saved)
  const [busy, setBusy] = useState(false)
  useEffect(() => setText(saved), [saved])
  const minutes = parseDuration(text)
  const invalid = text.trim() !== '' && minutes == null

  if (!load.canSetHours) {
    return <p className="text-sm text-loam-700">{load.weeklyMinutes ? tf('team_board.load.weekly_of', { hours: formatDuration(load.weeklyMinutes) }) : t('team_board.load.weekly_unknown')}</p>
  }

  async function save() {
    setBusy(true)
    try {
      await api(`/teams/${teamId}/memberships/${load.membershipId}/hours`, { method: 'PATCH', body: { weekly_minutes: minutes } })
      notify(t('team_board.frieze.saved'))
      onSaved()
    } catch (e) {
      notify((e as Error).message || t('team_board.frieze.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!invalid) void save() }} className="flex items-end gap-2">
      <div className="flex-1">
        <Field label={t(you ? 'team_board.load.weekly_yours' : 'team_board.load.weekly')} hint={tf('team_board.load.weekly_hint')} error={invalid ? t('team_board.load.weekly_error') : undefined}>
          <Input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder="24" />
        </Field>
      </div>
      {text !== saved && <Button type="submit" size="sm" disabled={busy || invalid}>{t('common.save')}</Button>}
    </form>
  )
}
