import clsx from 'clsx'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Avatar } from '@/collab/Avatar'
import { ChipButton } from '@/components/ui/ChipButton'
import { Input } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { api } from '@/lib/api'
import { tf } from '@/lib/content'
import { t } from '@/lib/i18n'
import { durationInput, formatDuration, parseDuration } from '@/time_entries/format'
import type { StepKind } from '@/types/teamBoard'

type StaffingPerson = {
  id: number
  name: string
  avatarUrl: string | null
  /** The hours planned on this step, null when not on it. */
  minutes: number | null
  /** What is left of their hours between the step's dates; null when their weekly hours are unknown. */
  freeMinutes: number | null
}
type Staffing = { available: boolean; people?: StaffingPerson[]; leftMinutes?: Record<StepKind, number | null> }

/**
 * « Qui travaille dessus » of a season step: the team's members with the
 * room each has between the step's dates, read again when the dates move.
 * Only the map's team gets them, never its client.
 */
export function useStepPeople({ mapId, stepId, kind, startsOn, dueOn, open }: { mapId: string; stepId: number | null; kind: StepKind; startsOn: string; dueOn: string; open: boolean }) {
  const [staffing, setStaffing] = useState<Staffing | null>(null)
  // The hours as typed, by person; null until someone changes them.
  const [typed, setTyped] = useState<Record<number, string> | null>(null)

  useEffect(() => { setStaffing(null); setTyped(null) }, [mapId, stepId, open])
  useEffect(() => {
    if (!open || !mapId || !startsOn || !dueOn || dueOn < startsOn) return
    let current = true
    const query = new URLSearchParams({ starts_on: startsOn, due_on: dueOn, ...(stepId ? { step_id: String(stepId) } : {}) })
    // A moment after the last change: typing a date goes through several.
    const timer = window.setTimeout(() => {
      api<Staffing>(`/maps/${mapId}/season_steps/staffing?${query}`)
        .then((answer) => { if (current) setStaffing(answer) })
        // The step can still be saved without its people.
        .catch(() => {})
    }, 150)
    return () => { current = false; window.clearTimeout(timer) }
  }, [mapId, stepId, startsOn, dueOn, open])

  const people = staffing?.available ? staffing.people ?? [] : []
  const hours = typed ?? Object.fromEntries(people.filter((p) => p.minutes != null).map((p) => [p.id, durationInput(p.minutes!)]))
  const chosen = people.filter((p) => p.id in hours)
  const planned = chosen.map((p) => ({ user_id: p.id, minutes: parseDuration(hours[p.id]) }))
  const total = planned.reduce((sum, p) => sum + (p.minutes ?? 0), 0)
  const left = staffing?.leftMinutes?.[kind] ?? null
  return {
    people, hours, chosen, total, left,
    add: (id: number) => {
      // What the offer still has for this step, less what others take.
      const rest = left != null ? left - total : 0
      setTyped({ ...hours, [id]: rest > 0 ? durationInput(rest) : '' })
    },
    set: (id: number, text: string) => setTyped({ ...hours, [id]: text }),
    remove: (id: number) => setTyped(Object.fromEntries(Object.entries(hours).filter(([key]) => Number(key) !== id))),
    invalid: planned.some((p) => p.minutes == null),
    /** What to save: nothing while nobody touched it. */
    params: typed && staffing?.available ? { people: planned.map((p) => ({ user_id: p.user_id, minutes: p.minutes! })) } : {},
  }
}

function Room({ minutes, planned }: { minutes: number | null; planned: number }) {
  if (minutes == null) return <span className="text-loam-500">{t('team_board.staffing.unknown')}</span>
  // To the hour: a room is a rough idea, not an account.
  const rest = Math.round((minutes - planned) / 60) * 60
  return (
    <span className={clsx(rest < 0 ? 'font-semibold text-clay-700' : 'text-loam-600')}>
      {rest < 0 ? tf('team_board.staffing.over', { hours: formatDuration(-rest) }) : tf('team_board.staffing.free', { hours: formatDuration(rest) })}
    </span>
  )
}

export function StepPeople({ staffing }: { staffing: ReturnType<typeof useStepPeople> }) {
  const { people, chosen, hours, total, left } = staffing
  if (people.length === 0) return null
  const others = people.filter((p) => !(p.id in hours)).sort((a, b) => (b.freeMinutes ?? -Infinity) - (a.freeMinutes ?? -Infinity))
  return (
    <fieldset>
      <legend className="text-sm font-medium text-loam-700">{t('team_board.staffing.title')}</legend>
      <p className="mt-0.5 text-sm text-loam-500">{tf('team_board.staffing.hint')}</p>
      {chosen.length > 0 && (
        <ul className="mt-2 divide-y divide-loam-100 rounded-xl ring-1 ring-inset ring-loam-200">
          {chosen.map((person) => {
            const minutes = parseDuration(hours[person.id])
            return (
              <li key={person.id} className="flex items-center gap-3 px-3 py-2">
                <Avatar name={person.name} url={person.avatarUrl} className="h-8 w-8 text-sm" />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block truncate font-medium text-loam-900">{person.name}</span>
                  <Room minutes={person.freeMinutes} planned={minutes ?? 0} />
                </span>
                <span className="flex w-28 shrink-0 items-center gap-1.5 text-sm text-loam-600">
                  <Input
                    inputMode="decimal" value={hours[person.id]} onChange={(e) => staffing.set(person.id, e.target.value)}
                    aria-label={t('team_board.staffing.hours_of', { name: person.name })} aria-invalid={minutes == null} placeholder="0" className="text-right"
                  />
                  h
                </span>
                <IconButton size="sm" label={t('team_board.staffing.remove', { name: person.name })} onClick={() => staffing.remove(person.id)}><X /></IconButton>
              </li>
            )
          })}
        </ul>
      )}
      {others.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {others.map((person) => (
            <ChipButton key={person.id} onClick={() => staffing.add(person.id)}>
              {person.name} · <Room minutes={person.freeMinutes} planned={0} />
            </ChipButton>
          ))}
        </div>
      )}
      {left != null && (
        <p className={clsx('mt-2 text-sm', total > left ? 'font-semibold text-clay-700' : 'text-loam-600')}>
          {tf('team_board.staffing.offer', { left: formatDuration(left), planned: formatDuration(total) })}
        </p>
      )}
    </fieldset>
  )
}
