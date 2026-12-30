import { LoaderCircle, MessageCircleQuestion } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Textarea } from '@/components/ui/Field'
import { HandNote } from '@/components/ui/HandNote'
import { Kbd } from '@/components/ui/Kbd'
import { t } from '@/lib/i18n'
import { relativeTime } from '@/lib/relativeTime'
import { FieldRow, MergeRow } from './FieldRow'
import { NAME, groupsOf, isDone, isMerging, isSettled, leftOf, linesOf, mergeFields, sheetsToSettle, valueOf } from './model'
import { NameRow } from './NameRow'
import { latinOf, photosOf } from './Queue'
import type { ReviewSheet } from './types'
import type { Review } from './useReview'
import { fieldLabel, monthLabel, thisMonth } from './values'

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mt-6 first:mt-1.5">
      <h2 className="mb-2 flex flex-wrap items-baseline gap-x-2.5 text-xl">{title}{hint && <span className="font-sans text-sm font-normal text-loam-500">{hint}</span>}</h2>
      <div className="rounded-2xl bg-white ring-1 ring-loam-200">{children}</div>
    </section>
  )
}

/** « Par fiche »: a plant from what is in question to what nobody says. */
export function SheetBody({ sheet: s, review }: { sheet: ReviewSheet; review: Review }) {
  const month = thisMonth()
  const blooms = (valueOf(s, 'flowering_months') as number[] | null)?.includes(month)
  const ripe = (valueOf(s, 'harvest_months') as number[] | null)?.includes(month)
  const nameLine = linesOf(s, review.target, review.nameShown).includes(NAME)
  const credits = [...new Set(photosOf(s).map((p) => [p.author, p.license].filter(Boolean).join(', ')))]
  if (s.fields.length === 0 && isDone(s)) return <Done sheet={s} review={review} />
  return (
    <>
      {(blooms || ripe) && !isDone(s) && <HandNote tone="leaf" className="mb-3">{t(blooms ? 'plant_review.sheet.hand_flowering' : 'plant_review.sheet.hand_harvest', { month: monthLabel(month) })}</HandNote>}
      <Done sheet={s} review={review} />
      <Talk sheet={s} review={review} />
      {nameLine && <NameRow sheet={s} review={review} />}
      {isMerging(s) ? <Merging sheet={s} review={review} /> : <Values sheet={s} review={review} />}
      {!nameLine && !review.locked && <Button variant="ghost" size="sm" className="mt-4 min-h-11 font-medium!" onClick={review.showName}>{t('plant_review.name.change')}</Button>}
      <footer className="mt-6 space-y-1.5 text-sm text-loam-500">
        <p>{s.proposedBy ? t('plant_review.sheet.proposed', { name: s.proposedBy, date: relativeTime(s.proposedAt) }) : t('plant_review.sheet.proposed_unknown', { date: relativeTime(s.proposedAt) })}</p>
        {s.mapsCount > 0 && <p>{t('plant_review.sheet.on_maps', { count: s.mapsCount })}</p>}
        {!review.locked && <Reading sheet={s} review={review} />}
        {credits.length > 0 && <p>{t('plant_review.sheet.photo_credits')} {credits.join(' ; ')}.</p>}
      </footer>
    </>
  )
}

function Values({ sheet: s, review }: { sheet: ReviewSheet; review: Review }) {
  const groups = groupsOf(s)
  const left = groups.decide.filter((f) => !isSettled(s, f)).length
  const rows = (fields: string[]) => fields.map((f) => <FieldRow key={f} sheet={s} field={f} review={review} />)
  return (
    <>
      {groups.decide.length > 0 && <Group title={t('plant_review.sheet.groups.decide')} hint={left ? t('plant_review.sheet.groups.decide_left', { left, count: groups.decide.length }) : t('plant_review.sheet.groups.decide_none')}>{rows(groups.decide)}</Group>}
      {groups.agree.length > 0 && <Group title={t('plant_review.sheet.groups.agree')} hint={t('plant_review.sheet.groups.agree_hint')}>{rows(groups.agree)}</Group>}
      {groups.open.length > 0 && <Group title={t('plant_review.sheet.groups.open')} hint={t('plant_review.sheet.groups.open_hint')}>{rows(groups.open)}</Group>}
    </>
  )
}

function Merging({ sheet: s, review }: { sheet: ReviewSheet; review: Review }) {
  const { target } = review
  if (!target) return isDone(s) ? null : <LoaderCircle className="mx-auto my-8 h-6 w-6 animate-spin text-loam-400" aria-hidden />
  const fields = mergeFields(s, target)
  if (fields.length === 0) return <p className="mt-4 text-loam-500">{t('plant_review.sheet.merge_same')}</p>
  return (
    <Group title={t('plant_review.sheet.merge_title', { name: target.latinName })} hint={t('plant_review.sheet.merge_count', { count: fields.length })}>
      {fields.map((f) => <MergeRow key={f} sheet={s} target={target} field={f} review={review} />)}
    </Group>
  )
}

function Done({ sheet: s, review }: { sheet: ReviewSheet; review: Review }) {
  if (!s.outcome || s.outcome === 'asking') return null
  return (
    <div className="mb-3.5 flex flex-wrap items-center gap-x-3 rounded-xl bg-humus-50 px-3.5 py-2 text-humus-700">
      <p>{t(`plant_review.sheet.done_${s.outcome}`)}</p>
      {s.outcome !== 'merged' && <Button variant="ghost" className="min-h-11" onClick={() => review.reopen(s.id)}>{t('plant_review.sheet.reopen')}</Button>}
    </div>
  )
}

/** Where the comparison with the open pages stands, when it has something to say. */
function Reading({ sheet: s, review }: { sheet: ReviewSheet; review: Review }) {
  if (s.check === 'done') return null
  if (s.check === 'pending') return <p role="status" className="flex items-center gap-2"><LoaderCircle className="h-4 w-4 shrink-0 animate-spin" aria-hidden />{t('plant_review.sheet.reading')}</p>
  return <p>{t(s.check === 'error' ? 'plant_review.sheet.read_failed' : 'plant_review.sheet.not_read')} <Button variant="ghost" size="sm" onClick={() => review.readPages(s.id)}>{t('plant_review.sheet.read')}</Button></p>
}

/** A question asked about this sheet, with its answer or the box to write it. */
function Talk({ sheet: s, review }: { sheet: ReviewSheet; review: Review }) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const q = s.question
  if (!q) return null
  const send = () => { setSending(true); void review.answer(s.id, text.trim()).finally(() => setSending(false)) }
  return (
    <section className="mb-4 space-y-3 rounded-2xl bg-lichen-100 px-4 py-3.5">
      <div>
        <p className="text-sm text-loam-600">{review.isQuestion ? t('plant_review.ask.asks', { name: q.by ?? '…' }) : t('plant_review.ask.your_question')}</p>
        <p className="whitespace-pre-line font-medium">{q.text}</p>
      </div>
      {q.answer && <div><p className="text-sm text-loam-600">{t('plant_review.ask.answered', { name: q.answeredBy ?? '…' })}</p><p className="whitespace-pre-line font-medium">{q.answer}</p></div>}
      {review.isQuestion && !q.answer && (
        <>
          <Field label={t('plant_review.ask.answer_label')} hint={t('plant_review.ask.answer_hint', { name: q.by ?? '…' })}>
            <Textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <Button className="min-h-11" disabled={sending || !text.trim()} onClick={send}>{t('plant_review.ask.answer')}</Button>
        </>
      )}
    </section>
  )
}

/** « Par champ »: one value at a time across the lot, the fastest way through a series. */
export function FieldBody({ review }: { review: Review }) {
  const rows = sheetsToSettle(review.sheets, review.field)
  const left = rows.filter((s) => !isSettled(s, review.field)).length
  return (
    <>
      <h2 className="mt-1.5 text-2xl">{fieldLabel(review.field)}</h2>
      <p className="mb-4 mt-1.5 text-loam-500">
        {rows.length === 0 ? t('plant_review.by_field.nothing') : left === 0 ? t('plant_review.by_field.settled') : t('plant_review.by_field.left', { left, count: rows.length })}
      </p>
      {rows.length > 0 && <div className="rounded-2xl bg-white ring-1 ring-loam-200">{rows.map((s) => <FieldRow key={s.id} sheet={s} field={review.field} review={review} label={latinOf(s)} />)}</div>}
    </>
  )
}

/** The bar at the foot: what to do next, always at the same place. */
export function Foot({ review, onAsk }: { review: Review; onAsk: () => void }) {
  const s = review.sheet
  const main = 'min-h-11 text-base! max-sm:order-first max-sm:w-full'
  if (review.view === 'field') {
    const next = nextField(review)
    return (
      <Bar>
        <span className="flex-1" />
        {next ? <Button data-main className={main} onClick={() => review.openField(next)}>{t('plant_review.foot.next_field', { field: fieldLabel(next) })} <Kbd onDark>↵</Kbd></Button>
          : <Button variant="secondary" className={main} onClick={() => review.setView('sheet')}>{t('plant_review.foot.back_to_sheets')}</Button>}
      </Bar>
    )
  }
  if (!s || review.isQuestion) return null
  if (isDone(s)) return <Bar><span className="flex-1" /><Button variant="secondary" className={main} onClick={() => review.turn(1)}>{t('plant_review.foot.next_sheet')} <Kbd>N</Kbd></Button></Bar>
  const left = leftOf(s)
  const merging = isMerging(s)
  return (
    <Bar>
      <Button variant="ghost" className="min-h-11 px-2.5! font-medium! sm:px-4!" onClick={onAsk}><MessageCircleQuestion className="hidden h-5 w-5 min-[89.375rem]:block" aria-hidden />{t('plant_review.foot.ask')}</Button>
      <Button variant="ghost" className="min-h-11 px-2.5! font-medium! sm:px-4!" onClick={review.reject}>{t('plant_review.foot.reject')}</Button>
      <span className="flex-1 max-sm:hidden" />
      {left > 0 && !(s.doubtfulName && !s.decisions.naming) && <Button variant="ghost" className="min-h-11 px-2.5! font-medium! sm:px-4!" onClick={() => void review.publish(true)}>{t('plant_review.foot.as_is')}</Button>}
      <Button data-main className={main} disabled={merging && !review.target} onClick={() => void review.publish()}>
        {left > 0 ? t('plant_review.foot.next_value', { count: left }) : <>{t(merging ? 'plant_review.foot.merge' : 'plant_review.foot.publish')} <Kbd onDark>↵</Kbd></>}
      </Button>
    </Bar>
  )
}

/** Once a field is settled everywhere, the next one that is not. */
function nextField(review: Review): string | null {
  const open = (f: string) => sheetsToSettle(review.sheets, f).some((s) => !isSettled(s, f))
  return open(review.field) ? null : review.openFields.find(open) ?? null
}

const Bar = ({ children }: { children: ReactNode }) => <div className="flex shrink-0 flex-wrap items-center gap-1 border-t border-loam-200 bg-white px-3 py-2 sm:flex-nowrap sm:gap-1.5 sm:px-4.5 sm:py-2.5">{children}</div>
