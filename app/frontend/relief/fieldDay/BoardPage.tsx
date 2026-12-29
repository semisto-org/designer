import clsx from 'clsx'
import { Check, ChevronRight, Loader2, MapPinned, Plus, Sprout } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { Fold } from '@/components/ui/Fold'
import { HandNote } from '@/components/ui/HandNote'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { Skeleton } from '@/components/ui/Skeleton'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { MapFeature } from '@/types'
import { drawWork, type Shown } from './ink.ts'
import { LandPin, middleOf, PinButton, shapeOf, type Land } from './land.tsx'
import type { FieldBoard, FieldTask, FieldWork } from './types.ts'
import { dayText, monthText } from './words.ts'
import { byLayer, gathered } from './works.ts'

/** What is chosen on the page and shows on the land. */
export type Picked = { key: string; ids: number[] } | null

/** « Ce samedi »: what to begin with, the works in their order, and what one goes to see. */
export function BoardPage({ mapId, board, setBoard, elements, land, canEdit, picked, onPick, onStakes }: {
  mapId: number
  board: FieldBoard | null
  setBoard: (board: FieldBoard) => void
  elements: MapFeature[]
  land: Land
  canEdit: boolean
  picked: Picked
  onPick: (picked: Picked) => void
  onStakes: (ids: number[]) => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const byId = useMemo(() => new Map(elements.map((f) => [f.properties.id, f])), [elements])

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
  const addTask = (task: { title?: string; due_on?: string; feature_ids?: number[] }) =>
    write('task', async () => (await api<{ board: FieldBoard }>(`/maps/${mapId}/field_day`, { method: 'POST', body: { task } })).board)

  useBoardOnLand(board, byId, land, picked)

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
  const works_of = (list: FieldWork[], open: boolean) => (
    <WorkList works={gathered(list, (count, species) => t('field_day.book.plants', { count, species }))} open={open} picked={picked} canEdit={canEdit} busy={busy != null}
      onPick={onPick} onStakes={onStakes} onTask={(work) => void addTask({ title: t('field_day.book.task_for', { work: work.label }), due_on: board.saturday, feature_ids: (work.nowIds ?? work.todoIds).slice(0, 50) })} />
  )
  return (
    <>
      <Heading board={board} />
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
                      {step.stakeable && <Button size="sm" className="min-h-11" onClick={() => onStakes(step.featureIds)}><MapPinned className="size-4" aria-hidden />{t('field_day.book.stakes', { count: step.featureIds.length })}</Button>}
                      {canEdit && <Button size="sm" variant="ghost" className="min-h-11" disabled={busy != null} onClick={() => void addTask({ title: t(`field_day.book.act.${step.act}`, { work: step.label }), due_on: board.saturday, feature_ids: step.featureIds })}><Plus className="size-4" aria-hidden />{t('field_day.book.to_tasks')}</Button>}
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
              <Button size="sm" variant="secondary" className="mt-2.5 min-h-11" disabled={busy != null} onClick={() => void write('proposal', async () => { await api(`/maps/${mapId}/implementation/proposal`, { method: 'POST' }); return null })}>
                {busy === 'proposal' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sprout className="size-4" aria-hidden />}{t('field_day.book.propose')}
              </Button>
            )}
          </div>
        )}
        {board.phases.map((phase, i) => (
          <Fold key={phase.id} defaultOpen={i === board.phases.findIndex((one) => !one.done)} label={
            <span className="flex items-baseline justify-between gap-3 text-base">
              <span>{phase.name}</span>
              <span className="shrink-0 font-hand text-lg font-semibold text-loam-600">{phase.done ? t('field_day.book.phase_done') : phase.startsOn && phase.startsOn > board.saturday ? t('field_day.book.from', { month: monthText(phase.startsOn) }) : t('field_day.book.phase_now')}</span>
            </span>
          }>{works_of(phase.works, false)}</Fold>
        ))}
        {board.unphased.length > 0 && (board.phases.length > 0
          ? <Fold label={<span className="text-base">{t('field_day.book.unphased')}</span>}>{works_of(board.unphased, false)}</Fold>
          : byLayer(board.unphased).map(({ step, works }) => (
            <div key={step} className="mt-3">
              <h4 className="font-hand text-xl font-semibold leading-none text-prune-700">{t(`field_day.book.steps.${step}`)}</h4>
              {works_of(works, true)}
            </div>
          )))}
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

function WorkList({ works, open, picked, canEdit, busy, onPick, onStakes, onTask }: {
  works: FieldWork[]
  open: boolean
  picked: Picked
  canEdit: boolean
  busy: boolean
  onPick: (picked: Picked) => void
  onStakes: (ids: number[]) => void
  onTask: (work: FieldWork) => void
}) {
  return (
    <ul className={clsx('divide-y divide-loam-200/70', !open && 'border-l-2 border-loam-200 pl-1')}>
      {works.map((work) => {
        const on = picked?.key === work.key
        return (
          <li key={work.key}>
            <RowButton aria-pressed={on} onClick={() => onPick(on ? null : { key: work.key, ids: work.featureIds })} className={clsx('min-h-11 items-center! gap-2! px-2 py-1.5', on && 'bg-white/80')}>
              <span className={clsx('min-w-0 flex-1 leading-snug', work.state === 'done' ? 'text-loam-500 line-through decoration-loam-400' : 'text-loam-900')}>{work.label}</span>
              <StateNote work={work} />
            </RowButton>
            {on && work.state !== 'done' && (
              <div className="field-turn px-2 pb-3">
                {work.waits && <p className="text-sm leading-snug text-loam-700">{whyWait(work)}</p>}
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {work.stakeIds.length > 0 && <Button size="sm" variant="secondary" className="min-h-11" onClick={() => onStakes(work.layer === 'plants' && work.kind === 'plant' ? (work.nowIds ?? work.stakeIds).slice(0, 24) : work.stakeIds.slice(0, 1))}><MapPinned className="size-4" aria-hidden />{t('field_day.book.stakes', { count: work.layer === 'plants' ? work.stakeIds.length : 1 })}</Button>}
                  {canEdit && <Button size="sm" variant="ghost" className="min-h-11" disabled={busy} onClick={() => onTask(work)}><Plus className="size-4" aria-hidden />{t('field_day.book.to_tasks')}</Button>}
                </div>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function StateNote({ work }: { work: FieldWork }) {
  if (work.state === 'done') return <Check className="size-5 shrink-0 text-leaf-600" aria-label={t('field_day.book.done')} />
  const wait = work.state === 'wait'
  const text = !wait ? t(work.state === 'partly' ? 'field_day.book.partly' : 'field_day.book.now') : work.waits?.month ? t('field_day.book.in_month', { month: work.waits.month }) : t('field_day.book.after_digging')
  return <span className={clsx('shrink-0 font-hand text-xl font-semibold leading-none', wait ? 'text-loam-600' : 'text-leaf-700')}>{text}</span>
}

function whyWait({ waits, state }: FieldWork): string {
  if (!waits) return ''
  if (waits.reason === 'digging') return t(state === 'partly' ? 'field_day.book.why.digging_some' : 'field_day.book.why.digging', { work: waits.work ?? '', count: waits.count ?? 1 })
  if (waits.reason === 'phase') return t('field_day.book.why.phase', { month: waits.month ?? '' })
  return t(`field_day.book.why.${waits.season === 'dry' ? 'dry' : waits.season === 'dormant' ? 'dormant' : 'season'}`, { month: waits.month ?? '' })
}

function Tasks({ mapId, board, canEdit, busy, write, addTask, onPick, picked }: {
  mapId: number
  board: FieldBoard
  canEdit: boolean
  busy: string | null
  write: (key: string, run: () => Promise<FieldBoard | null>) => Promise<void>
  addTask: (task: { title: string; due_on: string; feature_ids?: number[] }) => Promise<void>
  onPick: (picked: Picked) => void
  picked: Picked
}) {
  const [title, setTitle] = useState('')
  if (!board.tasks.length && !canEdit) return null
  const add = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) return
    // About what is chosen on the land, when something is.
    void addTask({ title: title.trim(), due_on: board.saturday, ...(picked ? { feature_ids: picked.ids.slice(0, 50) } : {}) }).then(() => setTitle(''))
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
          return (
            <li key={task.id} className={clsx('flex items-start', on && 'rounded-xl bg-white/80')}>
              <IconButton label={t(done ? 'field_day.book.untick' : 'field_day.book.tick', { task: task.title })} pressed={done} disabled={!canEdit || busy != null} onClick={() => void tick(task)} className="size-11!">
                {busy === `task-${task.id}` ? <Loader2 className="animate-spin" /> : <span className={clsx('grid size-6! place-items-center rounded-full ring-2 ring-inset', done ? 'bg-leaf-600 text-white ring-leaf-600' : 'ring-loam-400')}>{done && <Check className="size-4!" strokeWidth={3} />}</span>}
              </IconButton>
              <RowButton disabled={!task.features.length} aria-pressed={on} onClick={() => onPick(on ? null : { key: `task-${task.id}`, ids: task.features.map((f) => f.id) })} className="min-h-11 flex-1 items-center! py-2 pr-2 disabled:hover:bg-transparent">
                <span className="min-w-0 flex-1">
                  <span className={clsx('block text-sm leading-snug', done ? 'text-loam-500 line-through decoration-loam-400' : 'text-loam-900')}>{task.title}</span>
                  {!done && (task.dueOn || task.assignee) && <span className="block text-sm text-loam-600">{[task.dueOn && dayText(task.dueOn), task.assignee?.name].filter(Boolean).join(' · ')}</span>}
                </span>
                {task.features.length > 0 && <ChevronRight className="size-4 shrink-0 text-loam-400" aria-hidden />}
              </RowButton>
            </li>
          )
        })}
      </ul>
      {canEdit && (
        <form onSubmit={add} className="mt-1 flex items-center gap-1.5">
          <Input value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} placeholder={t('field_day.book.task_placeholder')} aria-label={t('field_day.book.task_placeholder')} className="min-h-11 rounded-full! px-4! text-base!" />
          <IconButton type="submit" label={t('field_day.book.add_task')} tone="prune" disabled={!title.trim() || busy != null} className="size-11!"><Plus /></IconButton>
        </form>
      )}
    </section>
  )
}

/** On the land: the first steps numbered in ink, the rest in pencil with its month, what is chosen in full. */
function useBoardOnLand(board: FieldBoard | null, byId: Map<number, MapFeature>, land: Land, picked: Picked) {
  const shown = useMemo(() => {
    const shapes = (ids: readonly number[]) => ids.flatMap((id) => {
      const feature = byId.get(id)
      const shape = feature && shapeOf(land, feature)
      return shape ? [{ ...shape, layer: feature.properties.layer }] : []
    })
    const works = board ? [...board.phases.flatMap((phase) => phase.works), ...board.unphased] : []
    const first = new Set(board?.first.flatMap((step) => step.featureIds))
    return {
      first: board?.first.map((step) => shapes(step.featureIds)) ?? [],
      waiting: works.filter((work) => work.layer !== 'plants' && work.state === 'wait').flatMap((work) => shapes(work.todoIds.filter((id) => !first.has(id)))),
      picked: picked ? shapes(picked.ids) : [],
    }
  }, [board, byId, land, picked])

  useEffect(() => {
    const on = (list: Array<{ points: Array<{ x: number; y: number }>; closed: boolean; layer: string }>): Shown[] => list.map((one) => ({ ...one, points: one.points.map((p) => land.sheet.spot(p)) }))
    land.sheet.show((paper) => {
      if (!shown.picked.length) on(shown.waiting).forEach((one) => drawWork(paper, one, 'pencil'))
      if (shown.picked.length) on(shown.picked).forEach((one) => drawWork(paper, one, 'ink'))
      else on(shown.first.flat()).forEach((one) => drawWork(paper, one, 'ink'))
    })
    return () => land.sheet.show(null)
  }, [land, shown])

  // Opening the page: this Saturday's places first, seen together from where one was looking.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || !board) return
    opened.current = true
    const all = shown.first.flat().flatMap((one) => one.points)
    if (all.length > 1) land.look([...all, ...shown.waiting.flatMap((one) => one.points)])
  }, [board, shown, land])

  useEffect(() => {
    if (!shown.picked.length) return
    const all = shown.picked.flatMap((one) => one.points)
    land.look(all, { line: shown.picked.length === 1 && !shown.picked[0].closed ? all : undefined })
    // Only when another thing is chosen, not when the land is drawn again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked])
}

/** The numbers of the first steps and the months of the others, hanging over the land. */
export function BoardPins({ board, elements, land, picked, onPick }: { board: FieldBoard; elements: MapFeature[]; land: Land; picked: Picked; onPick: (picked: Picked) => void }) {
  const byId = useMemo(() => new Map(elements.map((f) => [f.properties.id, f])), [elements])
  const middle = (ids: readonly number[]) => {
    const feature = byId.get(ids[0])
    const shape = feature && shapeOf(land, feature)
    return shape ? middleOf(shape.points, shape.closed) : null
  }
  const first = new Set(board.first.map((step) => step.key))
  const waiting = [...board.phases.flatMap((phase) => phase.works), ...board.unphased].filter((work) => work.layer !== 'plants' && work.state === 'wait' && !first.has(work.key)).slice(0, 12)
  return (
    <>
      {waiting.map((work) => {
        const at = middle(work.todoIds)
        return at && (
          <LandPin key={work.key} land={land} at={at} className="-translate-x-1/2 -translate-y-1/2">
            <Button variant="ghost" aria-label={`${work.label}, ${work.waits?.month ? t('field_day.book.in_month', { month: work.waits.month }) : t('field_day.book.after_digging')}`} onClick={() => onPick({ key: work.key, ids: work.featureIds })}
              className={clsx('pointer-events-auto min-h-11 px-1! py-0! hover:bg-transparent!', picked && picked.key !== work.key && 'opacity-60')}>
              <span className="whitespace-nowrap rounded-full bg-paper/90 px-2.5 py-0.5 font-hand text-lg font-semibold leading-tight text-loam-700 shadow-[0_1px_4px_rgb(26_26_26/0.25)]">{work.waits?.month ?? t('field_day.book.later')}</span>
            </Button>
          </LandPin>
        )
      })}
      {board.first.map((step, i) => {
        const at = middle(step.featureIds)
        return at && (
          <LandPin key={step.key} land={land} at={at} up={0.4} className="-translate-x-1/2 -translate-y-1/2">
            <PinButton label={t(`field_day.book.act.${step.act}`, { work: step.label })} tone={picked?.key === `first-${i}` ? 'chosen' : 'leaf'} onPress={() => onPick({ key: `first-${i}`, ids: step.featureIds })}>{i + 1}</PinButton>
          </LandPin>
        )
      })}
    </>
  )
}
