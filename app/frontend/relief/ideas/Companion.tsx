import { useState } from 'react'
import { Check, Footprints } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { tf as t } from '@/lib/content'
import { formatNumber } from '@/relief/format'
import type { Lesson } from './lesson.ts'
import { failedSaid, landSaid, litres, placeSaid, sunSaid } from './say.ts'

type Names = readonly [string, string]

/** One lesson, as the companion says it. */
function lessonSaid(lesson: Lesson, names: Names): string {
  const metres = 'metres' in lesson ? formatNumber(Math.round(lesson.metres)) : ''
  const fed = 'reach' in lesson && lesson.reach ? ` ${t('relief_ideas.lesson.reach', { its: landSaid(lesson.reach.its), other: landSaid(lesson.reach.other) })}` : ''
  switch (lesson.is) {
    case 'same': return t('relief_ideas.lesson.same')
    case 'sun': return [
      t(lesson.day === 'summer' ? 'relief_ideas.lesson.sun_june' : 'relief_ideas.lesson.sun_december', { name: names[lesson.more], place: placeSaid(lesson.place), year: lesson.year, hours: sunSaid(lesson.hours) }),
      lesson.short ? t('relief_ideas.lesson.vegetables') : lesson.grows ? t('relief_ideas.lesson.grows') : '',
    ].filter(Boolean).join(' ')
    case 'falls': return t('relief_ideas.lesson.falls', { name: names[lesson.idea], other: names[1 - lesson.idea], metres, place: lesson.garden }) + fed
    case 'higher': return t('relief_ideas.lesson.higher', { name: names[lesson.idea], metres }) + fed
    case 'held': return t('relief_ideas.lesson.held', { name: names[lesson.more], count: formatNumber(litres(lesson.m3)) })
    case 'full': return [t('relief_ideas.lesson.full'), lesson.fed ? t('relief_ideas.lesson.fed', { one: landSaid(lesson.fed[0]), other: landSaid(lesson.fed[1]), first: names[0], second: names[1] }) : ''].filter(Boolean).join(' ')
    case 'fewer': return t('relief_ideas.lesson.fewer', { name: names[lesson.idea], count: lesson.plants })
  }
}

/** What the difference means on this land: the two things that matter most. */
export function LessonNote({ lessons, names }: { lessons: readonly Lesson[]; names: Names }) {
  const [first, second] = lessons
  if (!first) return null
  return (
    <div className="font-hand text-xl font-medium leading-6 text-loam-950">
      <p>{lessonSaid(first, names)}</p>
      {second && !(first.is === 'sun' && (first.short || first.grows)) && <p className="mt-1.5">{lessonSaid(second, names)}</p>}
    </div>
  )
}

/** What one goes and looks at on the land before choosing. */
const OUTSIDE = { sun: 'shade', falls: 'water', higher: 'water', held: 'water', full: 'water', fewer: 'stakes' } as const
/** What is already noted, by its question (Ideas::Outside): the server says so, whatever the tab or the language. */
export type NotedOutside = Record<string, { taskId: number; done: boolean }>

/** One thing to go and see outside before choosing, kept with the project's tasks. */
export function OutsideNote({ mapId, lesson, names, about, noted, onNoted }: { mapId: number; lesson: Lesson | null; names: Names; about: { pond: number[] }; noted: NotedOutside | null; onNoted: (question: string, task: NotedOutside[string]) => void }) {
  const [busy, setBusy] = useState(false)
  if (!lesson || lesson.is === 'same') return null
  const what = OUTSIDE[lesson.is]
  const place = lesson.is === 'sun' ? placeSaid(lesson.place) : ''
  const says = t(`relief_ideas.outside.${what}`, { place })
  const question = lesson.is === 'sun' ? `shade:${lesson.place.key}` : what
  const task = noted?.[question]
  async function keep(told: Exclude<Lesson, { is: 'same' }>) {
    setBusy(true)
    try {
      const ids = told.is === 'sun' ? [told.place.first?.id, told.place.second?.id] : what === 'water' ? about.pond : []
      const said = await api<{ noted: NotedOutside[string] }>(`/maps/${mapId}/ideas/outside`, { method: 'POST', body: { outside: {
        question, title: t(`relief_ideas.outside.${what}_task`, { place }), notes: `${says}\n\n${lessonSaid(told, names)}`, feature_ids: [...new Set(ids)].filter((id) => id != null && id > 0),
      } } })
      onNoted(question, said.noted)
    } catch (error) {
      toast(failedSaid(error), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <p className="flex items-center gap-1.5 font-hand text-xl font-bold leading-6 text-leaf-700"><Footprints className="size-4.5 shrink-0" aria-hidden />{t('relief_ideas.outside.title')}</p>
      <p className="font-hand text-xl font-medium leading-6 text-loam-950">{says}</p>
      {task
        ? <p role="status" className="mt-1.5 flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-leaf-700"><Check className="size-4" aria-hidden />{t(task.done ? 'relief_ideas.outside.seen' : 'relief_ideas.outside.kept')}</p>
        : <Button variant="secondary" className="mt-1.5 min-h-[44px]" disabled={busy || !noted} onClick={() => void keep(lesson)}>{t('relief_ideas.outside.keep')}</Button>}
    </div>
  )
}
