import clsx from 'clsx'
import { Check, ChevronRight, Loader2, MapPinned, Plus, Sprout } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { HandNote } from '@/components/ui/HandNote'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { Skeleton } from '@/components/ui/Skeleton'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { MapFeature } from '@/types'
import type { Land } from './land.tsx'
import { useBoardOnLand, type Picked } from './onLand.tsx'
import { PhasingKept } from './Phases.tsx'
import type { FieldBoard, FieldTask, FieldWork, Phased, Phasing } from './types.ts'
import { dayText, sinceText } from './words.ts'
import { PhaseFold, WorkList } from './WorkList.tsx'
import { aboutOf, byLayer } from './works.ts'

/** « Ce samedi »: what to begin with, the works in their order, and what one goes to see. */
export function BoardPage({ mapId, board, setBoard, elements, land, canEdit, picked, kept, onPick, onStakes, onPhasing, onTakenBack }: {
  mapId: number
  board: FieldBoard | null
  setBoard: (board: FieldBoard) => void
  elements: MapFeature[]
  land: Land
  canEdit: boolean
  picked: Picked
  /** The phases just kept, while they can be taken back. */
  kept: Phased | null
  onPick: (picked: Picked) => void
  onStakes: (ids: number[]) => void
  onPhasing: (phasing: Phasing) => void
  onTakenBack: (board: FieldBoard) => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  /** Runs one write; its refusal is said, never swallowed. */
  async function write(key: string, run: () => Promise<FieldBoard | null>) {
    setBusy(key)
    try {
      const next = await run()
      setBoard(next ?? (await api<{ board: FieldBoard }>(`/maps/${mapId}/field_day`)).board)
    } catch (error) {
      toast(error instanceof ApiError && typeof error.data.message === 'string' ? error.data.message : t('field_day.book.lost'), { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }
  const addTask = (task: { title?: string; due_on?: string; act?: string; feature_ids?: number[] }) =>
    write('task', async () => (await api<{ board: FieldBoard }>(`/maps/${mapId}/field_day`, { method: 'POST', body: { task } })).board)

  useBoardOnLand(board, elements, land, picked)

  if (!board) return <div className="space-y-3 pt-2"><Skeleton className="h-9 w-48" /><Skeleton className="h-20 w-full" /><Skeleton className="h-40 w-full" /></div>
  const works = [...board.phases.flatMap((phase) => phase.works), ...board.unphased]
  if (!works.length && !board.tasks.length) {
    return (
      <>
        <Heading board={board} />
        <p className="mt-4 text-loam-800">{t('field_day.book.empty')}</p>
        <HandNote arrow="down" tone="leaf" className="mt-3">{t('field_day.book.empty_note')}</HandNote>
      </>
    )
  }
  const acts = { busy: busy != null, onStakes, onTask: canEdit ? (work: FieldWork) => void addTask({ title: t('field_day.book.task_for', { work: work.label }), due_on: board.saturday, feature_ids: work.nowIds ?? work.todoIds }) : undefined }
  return (
    <>
      <Heading board={board} />
      {kept && kept.phases.every((id) => board.phases.some((phase) => phase.id === id)) && <PhasingKept mapId={mapId} made={kept} onTakenBack={onTakenBack} />}
      {board.first.length > 0 && (
        <section className="mt-5">
          <h3 className="font-serif text-xl font-semibold text-loam-900"><span className="field-underline">{t('field_day.book.first')}</span></h3>
          <ol className="mt-2 space-y-1">
            {board.first.map((step, i) => {
              const on = picked?.key === `first-${i}`
              return (
                <li key={step.key} className={clsx('rounded-2xl transition-colors', on && 'bg-white/80 shadow-sm ring-1 ring-loam-200')}>
                  <RowButton aria-pressed={on} onClick={() => onPick(on ? null : { key: `first-${i}`, ids: step.featureIds })} className="px-2 py-2.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-leaf-600 font-hand text-2xl font-bold leading-none text-white" aria-hidden>{i + 1}</span>
                    <span className="min-w-0">
                      <span className="block text-base font-semibold leading-snug text-loam-900">{t(`field_day.book.act.${step.act}`, { work: step.label })}</span>
                      <span className="mt-0.5 block text-sm leading-snug text-loam-700">{step.why}</span>
                    </span>
                  </RowButton>
                  {on && (
                    <div className="field-turn flex flex-wrap gap-1.5 pb-3 pl-14 pr-2">
                      {step.stakeable && <Button size="sm" className="min-h-[44px]" onClick={() => onStakes(step.featureIds)}><MapPinned className="size-4" aria-hidden />{t('field_day.book.stakes', { count: step.featureIds.length })}</Button>}
                      {canEdit && <Button size="sm" variant="ghost" className="min-h-[44px]" disabled={busy != null} onClick={() => void addTask({ title: t(`field_day.book.act.${step.act}`, { work: step.label }), due_on: board.saturday, act: step.act, feature_ids: step.featureIds })}><Plus className="size-4" aria-hidden />{t('field_day.book.to_tasks')}</Button>}
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        </section>
      )}

      <Tasks mapId={mapId} board={board} canEdit={canEdit} busy={busy} write={write} addTask={addTask} onPick={onPick} picked={picked} />

      <section className="mt-6">
        <h3 className="font-serif text-xl font-semibold text-loam-900">{t('field_day.book.order')}</h3>
        <p className="mt-0.5 text-sm text-loam-700">{t('field_day.book.order_why')}</p>
        {board.proposal && (
          <div className="mt-3 rounded-2xl bg-white/80 p-3.5 ring-1 ring-loam-200">
            <p className="text-sm leading-snug text-loam-800">{t('field_day.book.proposal')}</p>
            {canEdit && (
              <Button size="sm" variant="secondary" className="mt-2.5 min-h-[44px]" disabled={busy != null} onClick={() => void write('proposal', async () => { onPhasing((await api<{ phasing: Phasing }>(`/maps/${mapId}/field_day/phasing`)).phasing); return board })}>
                {busy === 'proposal' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sprout className="size-4" aria-hidden />}{t('field_day.book.propose')}
              </Button>
            )}
          </div>
        )}
        {board.phases.map((phase, i) => (
          <PhaseFold key={phase.id} phase={phase} open={i === board.phases.findIndex((one) => !one.done)}
            when={phase.done ? t('field_day.book.phase_done') : phase.startsOn && phase.startsOn > board.saturday ? t('field_day.book.from', { month: sinceText(phase.startsOn, board.saturday) }) : t('field_day.book.phase_now')}>
            <WorkList works={phase.works} picked={picked} onPick={onPick} acts={acts} />
          </PhaseFold>
        ))}
        {(board.phases.length > 0 ? board.unphased.length > 0 ? [{ step: null, works: board.unphased }] : [] : byLayer(board.unphased)).map(({ step, works }) => (
          <div key={step} className="mt-3">
            <h4 className="font-hand text-xl font-semibold leading-none text-prune-700">{step ? t(`field_day.book.steps.${step}`) : t('field_day.book.unphased')}</h4>
            <WorkList open works={works} picked={picked} onPick={onPick} acts={acts} />
          </div>
        ))}
        {board.drawnAsExisting > 0 && <p className="mt-3 text-sm leading-snug text-loam-600">{t('field_day.book.drawn_as_existing', { count: board.drawnAsExisting })}</p>}
      </section>
    </>
  )
}

function Heading({ board }: { board: FieldBoard }) {
  return (
    <>
      <h2 className="font-serif text-[2rem] font-semibold leading-none text-loam-900">{dayText(board.saturday)}</h2>
      <p className="mt-3 text-base leading-snug text-loam-800">{board.seasonText}</p>
    </>
  )
}

function Tasks({ mapId, board, canEdit, busy, write, addTask, onPick, picked }: {
  mapId: number
  board: FieldBoard
  canEdit: boolean
  busy: string | null
  write: (key: string, run: () => Promise<FieldBoard | null>) => Promise<void>
  addTask: (task: { title: string; due_on: string }) => Promise<void>
  onPick: (picked: Picked) => void
  picked: Picked
}) {
  const [title, setTitle] = useState('')
  if (!board.tasks.length && !canEdit) return null
  const add = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) return
    // A line of one's own is about nothing in particular: what is chosen on the land has its own button.
    void addTask({ title: title.trim(), due_on: board.saturday }).then(() => setTitle(''))
  }
  const tick = (task: FieldTask) => write(`task-${task.id}`, async () => {
    await api(`/maps/${mapId}/tasks/${task.id}`, { method: 'PATCH', body: { task: { completed: !task.completedAt } } })
    return null
  })
  return (
    <section className="mt-6">
      <h3 className="font-serif text-xl font-semibold text-loam-900">{t('field_day.book.tasks')}</h3>
      <ul className="mt-1 divide-y divide-loam-200/70">
        {board.tasks.map((task) => {
          const done = !!task.completedAt
          const on = picked?.key === `task-${task.id}`
          const about = aboutOf(task)
          return (
            <li key={task.id} className={clsx('flex items-start', on && 'rounded-xl bg-white/80')}>
              <IconButton label={t(done ? 'field_day.book.untick' : 'field_day.book.tick', { task: task.title })} pressed={done} disabled={!canEdit || busy != null} onClick={() => void tick(task)} className="size-[44px]!">
                {busy === `task-${task.id}` ? <Loader2 className="animate-spin" /> : <span className={clsx('grid size-6! place-items-center rounded-full ring-2 ring-inset', done ? 'bg-leaf-600 text-white ring-leaf-600' : 'ring-loam-400')}>{done && <Check className="size-4!" strokeWidth={3} />}</span>}
              </IconButton>
              <RowButton disabled={!about.length} aria-pressed={on} onClick={() => onPick(on ? null : { key: `task-${task.id}`, ids: about })} className="min-h-[44px] flex-1 items-center! py-2 pr-2 disabled:hover:bg-transparent">
                <span className="min-w-0 flex-1">
                  <span className={clsx('block text-sm leading-snug', done ? 'text-loam-500 line-through decoration-loam-400' : 'text-loam-900')}>{task.title}</span>
                  {!done && (task.dueOn || task.assignee) && <span className="block text-sm text-loam-600">{[task.dueOn && dayText(task.dueOn, { year: task.dueOn.slice(0, 4) !== board.saturday.slice(0, 4) }), task.assignee?.name].filter(Boolean).join(' · ')}</span>}
                </span>
                {about.length > 0 && <ChevronRight className="size-4 shrink-0 text-loam-400" aria-hidden />}
              </RowButton>
            </li>
          )
        })}
      </ul>
      {canEdit && (
        <form onSubmit={add} className="mt-1 flex items-center gap-1.5">
          <Input value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} placeholder={t('field_day.book.task_placeholder')} aria-label={t('field_day.book.task_placeholder')} className="min-h-[44px] rounded-full! px-4! text-base!" />
          <IconButton type="submit" label={t('field_day.book.add_task')} tone="prune" disabled={!title.trim() || busy != null} className="size-[44px]!"><Plus /></IconButton>
        </form>
      )}
    </section>
  )
}
