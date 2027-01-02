import clsx from 'clsx'
import { Check, Sprout } from 'lucide-react'
import { useState } from 'react'
import { router } from '@inertiajs/react'
import { Button } from '@/components/ui/Button'
import { confirmAction } from '@/components/ui/confirm'
import { Input } from '@/components/ui/Field'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { isDone, isSettled, leftOf, sheetsToSettle, valueOf } from './model'
import type { ReviewSheet } from './types'
import type { Review } from './useReview'
import { fieldLabel } from './values'

export function Thumb({ sheet, className }: { sheet: ReviewSheet; className?: string }) {
  const photo = photosOf(sheet)[0]
  return photo
    ? <img src={photo.cardUrl} alt="" loading="lazy" className={clsx('shrink-0 rounded-lg bg-loam-100 object-cover', className)} />
    : <span className={clsx('grid shrink-0 place-items-center rounded-lg bg-loam-100 text-loam-300', className)}><Sprout className="h-5 w-5" aria-hidden /></span>
}

/** The photos as they will be published: the chosen one first, those left out gone. */
export function photosOf(s: ReviewSheet) {
  const { main, out = [] } = s.decisions.photos ?? {}
  const kept = s.photos.filter((p) => !out.includes(p.id))
  return [...kept.filter((p) => p.id === main), ...kept.filter((p) => p.id !== main)]
}

export const latinOf = (s: ReviewSheet) => (s.decisions.naming?.act === 'rename' ? s.decisions.naming.to : s.latinName)
export const commonOf = (s: ReviewSheet) => (valueOf(s, 'common_names') as string | null) ?? s.commonName

function Count({ left }: { left: number }) {
  return (
    <span className={clsx('grid h-7 min-w-7 shrink-0 place-items-center self-center rounded-full px-1.5 text-sm font-semibold tabular-nums', left ? 'bg-humus-100 text-humus-700' : 'bg-leaf-200 text-leaf-700')}
      aria-label={t('plant_review.queue.to_decide', { count: left })} role="img">
      {left || <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden />}
    </span>
  )
}

function SheetRow({ sheet, review, note }: { sheet: ReviewSheet; review: Review; note?: string }) {
  const done = isDone(sheet)
  const current = review.sheet?.id === sheet.id && review.view === 'sheet'
  return (
    <li>
      <RowButton onClick={() => review.openSheet(sheet.id)} aria-current={current || undefined}
        className={clsx('min-h-14 items-center! p-2', current ? 'bg-white shadow-md hover:bg-white!' : 'hover:bg-loam-100!')}>
        <Thumb sheet={sheet} className="h-10 w-10" />
        <span className="min-w-0 flex-1">
          <span className={clsx('block leading-tight', done ? 'text-loam-500' : 'font-semibold text-loam-900')}>{latinOf(sheet)}</span>
          <span className="block truncate text-sm text-loam-500">
            {note ?? (sheet.outcome ? t(`plant_review.queue.outcomes.${sheet.outcome}`) : commonOf(sheet) ?? t('plant_review.queue.no_common_name'))}
          </span>
        </span>
        {!done && !note && <Count left={leftOf(sheet)} />}
      </RowButton>
    </li>
  )
}

/** The left column: the sheets of the lot, or the fields to settle across them. */
export function Queue({ review }: { review: Review }) {
  const [search, setSearch] = useState('')
  const { sheets, questions } = review
  if (review.view === 'field') return <Fields review={review} />

  const words = search.trim().toLowerCase()
  const shown = sheets.filter((s) => `${latinOf(s)} ${commonOf(s) ?? ''}`.toLowerCase().includes(words))
  const [todo, done] = [shown.filter((s) => !isDone(s)), shown.filter(isDone)]
  const finished = sheets.filter(isDone).length
  const release = async () => {
    if (await confirmAction({ title: t('plant_review.queue.release_title'), body: t('plant_review.queue.release_body'), confirmLabel: t('plant_review.queue.release') })) router.delete('/plants/review/lot')
  }
  return (
    <>
      {questions.length > 0 && (
        <section>
          <h2 className="px-2 text-xl">{t('plant_review.queue.questions')}</h2>
          <ul className="mt-1.5">{questions.map((s) => <SheetRow key={s.id} sheet={s} review={review} note={t('plant_review.queue.asked_by', { name: s.question?.by ?? '…' })} />)}</ul>
        </section>
      )}
      {sheets.length > 0 && (
        <>
          <div className="px-2">
            <h2 className="text-xl">{t('plant_review.queue.title', { count: sheets.length })}</h2>
            <p className="mt-1 text-sm text-loam-500">{t('plant_review.queue.reserved')}</p>
          </div>
          <div className="mx-2 h-1.5 shrink-0 overflow-hidden rounded-full bg-loam-200" role="img" aria-label={t('plant_review.queue.progress', { done: finished, total: sheets.length })}>
            <span className="block h-full rounded-full bg-leaf-400 transition-[width] duration-300" style={{ width: `${(100 * finished) / sheets.length}%` }} />
          </div>
          <Input id="review-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('plant_review.queue.search')} aria-label={t('plant_review.queue.search')} className="min-h-11 shrink-0 rounded-full! px-4!" />
          {shown.length === 0 && <p className="px-2 text-sm text-loam-500">{t('plant_review.queue.no_match')}</p>}
          <ul>{todo.map((s) => <SheetRow key={s.id} sheet={s} review={review} />)}</ul>
          {done.length > 0 && (
            <section>
              <h3 className="px-2 text-sm font-medium text-loam-500">{t('plant_review.queue.done')}</h3>
              <ul>{done.map((s) => <SheetRow key={s.id} sheet={s} review={review} />)}</ul>
            </section>
          )}
          {finished < sheets.length && <Button variant="ghost" size="sm" className="self-start" onClick={release}>{t('plant_review.queue.release')}</Button>}
        </>
      )}
    </>
  )
}

function Fields({ review }: { review: Review }) {
  return (
    <>
      <div className="px-2">
        <h2 className="text-xl">{t('plant_review.queue.fields_title')}</h2>
        <p className="mt-1 text-sm text-loam-500">{t('plant_review.queue.fields_intro')}</p>
      </div>
      <ul>
        {review.openFields.map((field) => (
          <li key={field}>
            <RowButton onClick={() => review.openField(field)} aria-current={field === review.field || undefined}
              className={clsx('min-h-12 items-center! px-3 py-2', field === review.field ? 'bg-white shadow-md hover:bg-white!' : 'hover:bg-loam-100!')}>
              <span className="flex-1 font-semibold">{fieldLabel(field)}</span>
              <Count left={sheetsToSettle(review.sheets, field).filter((s) => !isSettled(s, field)).length} />
            </RowButton>
          </li>
        ))}
      </ul>
    </>
  )
}
