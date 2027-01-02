import { Head, Link, router } from '@inertiajs/react'
import clsx from 'clsx'
import { Keyboard } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Wordmark } from '@/components/Logo'
import { HelpButton } from '@/components/help/HelpButton'
import { AskDialog, KeysDialog } from '@/components/plants/review/dialogs'
import { isDone } from '@/components/plants/review/model'
import { PhotoDialog } from '@/components/plants/review/PhotoDialog'
import { PlantHeader } from '@/components/plants/review/PlantHeader'
import { Queue } from '@/components/plants/review/Queue'
import { Reader } from '@/components/plants/review/Reader'
import { FieldBody, Foot, SheetBody } from '@/components/plants/review/SheetBody'
import type { FieldSpecs, Outcome, ReviewSheet } from '@/components/plants/review/types'
import { useKeys } from '@/components/plants/review/useKeys'
import { useReview } from '@/components/plants/review/useReview'
import { Button, ButtonLink } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { t } from '@/lib/i18n'

type Props = {
  sheets: ReviewSheet[]
  questions: ReviewSheet[]
  stock: { free: number; corrections: number }
  fields: FieldSpecs
  lotSize: number
}

/**
 * The review of the plant catalogue: the lot on the left, the plant and its
 * values in the middle, the sources on the right. Everything a reviewer needs
 * for a sheet without leaving the screen, and without leaving the keyboard.
 */
export default function CatalogueReviews({ sheets, questions, stock, fields, lotSize }: Props) {
  const review = useReview({ sheets, questions, fields })
  const [dialog, setDialog] = useState<'ask' | 'photos' | 'keys' | null>(null)
  useKeys(review, { ask: () => setDialog('ask'), photos: () => setDialog('photos'), keys: () => setDialog('keys') })
  const { sheet, view, line } = review
  const close = () => setDialog(null)
  const working = sheet !== null && view !== 'end'

  // The open line stays in sight; another plant starts from the top.
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => { if (scroller.current && view === 'sheet') scroller.current.scrollTop = 0 }, [sheet?.id, view])
  useEffect(() => {
    const box = scroller.current
    const row = box?.querySelector<HTMLElement>('[data-current-line]')
    if (!box || !row) return
    const [r, b] = [row.getBoundingClientRect(), box.getBoundingClientRect()]
    if (r.top < b.top + 10 || r.bottom > b.bottom - 20) box.scrollTop += r.top - b.top - 60
  }, [line, sheet?.id, view, review.draft !== null])

  return (
    <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-paper text-base text-loam-800 min-[68.75rem]:grid-cols-[minmax(0,1fr)_minmax(370px,430px)] min-[89.375rem]:grid-cols-[270px_minmax(0,1fr)_430px]">
      <Head title={t('plant_review.top.title')} />
      <header className="col-span-full flex items-center gap-1.5 border-b border-loam-200 bg-white px-3 py-1.5 sm:gap-3.5 sm:px-5 sm:py-2">
        <Link href="/plants" aria-label={t('plant_review.top.back')} title={t('plant_review.top.back')} className="shrink-0"><Wordmark className="h-7" compact="mobile" beta={false} /></Link>
        <span className="hidden text-loam-500 min-[56.25rem]:inline">{t('plant_review.top.title')}</span>
        <span className="flex-1" />
        {review.sheets.length > 0 && (
          <Segmented value={view === 'field' ? 'field' : 'sheet'} onChange={review.setView} label={t('plant_review.top.view')}
            options={[{ value: 'sheet', label: t('plant_review.top.by_sheet') }, { value: 'field', label: t('plant_review.top.by_field') }]} />
        )}
        <Link href="/plants/review/stock" className="hidden rounded-lg px-2.5 py-1.5 text-sm font-medium text-loam-600 hover:bg-loam-100 hover:text-loam-900 sm:inline">{t('plant_review.top.stock')}</Link>
        <IconButton label={t('plant_review.top.shortcuts')} onClick={() => setDialog('keys')} className="hidden! sm:inline-flex!"><Keyboard /></IconButton>
        <HelpButton slug="relire-le-catalogue" compact />
      </header>

      {(review.queueOpen || review.readerOpen) && <div aria-hidden onClick={() => { review.setQueueOpen(false); review.setReaderOpen(false) }} className={clsx('fixed inset-0 z-[19] bg-prune-900/40', review.queueOpen ? 'min-[89.375rem]:hidden' : 'min-[68.75rem]:hidden')} />}

      <aside aria-label={t('plant_review.queue.label')}
        className={clsx('flex-col gap-3.5 overflow-y-auto border-r border-loam-200 bg-loam-50 px-3 py-4.5 min-[89.375rem]:static min-[89.375rem]:flex min-[89.375rem]:w-auto', review.queueOpen ? 'fixed inset-y-0 left-0 z-20 flex w-[min(330px,88vw)]' : 'hidden')}>
        <Queue review={review} />
      </aside>

      <main className="flex min-h-0 min-w-0 flex-col">
        {working && <PlantHeader sheet={sheet} review={review} onPhotos={() => setDialog('photos')} />}
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-3 pb-9 pt-3.5 sm:px-4.5 min-[89.375rem]:px-7">
          <div className="mx-auto max-w-200">
            {view === 'field' ? <FieldBody review={review} />
              : working ? <SheetBody key={sheet.id} sheet={sheet} review={review} />
                : <Between sheets={review.sheets} stock={stock} lotSize={lotSize} />}
          </div>
        </div>
        {view !== 'end' && <Foot review={review} onAsk={() => setDialog('ask')} />}
      </main>

      <aside aria-label={t('plant_review.reader.label')}
        className={clsx('min-h-0 min-w-0 flex-col border-loam-200 bg-white min-[68.75rem]:static min-[68.75rem]:flex min-[68.75rem]:rounded-none min-[68.75rem]:border-l', review.readerOpen ? 'fixed inset-x-0 bottom-0 top-32 z-20 flex rounded-t-2xl' : 'hidden')}>
        {working && <Reader sheet={sheet} review={review} />}
      </aside>

      {dialog === 'ask' && <AskDialog onClose={close} onSend={review.ask} />}
      {dialog === 'keys' && <KeysDialog onClose={close} />}
      {dialog === 'photos' && sheet && <PhotoDialog sheet={sheet} review={review} onClose={close} />}
    </div>
  )
}

const COUNTS: Record<Outcome, string> = { published: 'plant_review.end.published', merged: 'plant_review.end.merged', rejected: 'plant_review.end.rejected', asking: 'plant_review.end.asking' }

/** Before the first lot, and once one is done: what was achieved, and the next one if one wants it. */
function Between({ sheets, stock, lotSize }: { sheets: ReviewSheet[]; stock: Props['stock']; lotSize: number }) {
  const [taking, setTaking] = useState(false)
  const done = sheets.length > 0 && sheets.every(isDone)
  const counts = (['published', 'merged', 'rejected', 'asking'] as const).map((o) => ({ o, count: sheets.filter((s) => s.outcome === o).length })).filter((x) => x.count > 0)
  const next = Math.min(lotSize, stock.free)
  const take = () => router.post('/plants/review/lot', {}, { onStart: () => setTaking(true), onFinish: () => setTaking(false) })
  return (
    <div className="mx-auto max-w-xl py-10 text-center sm:py-16">
      <h1 className="text-3xl sm:text-4xl">{t(done ? 'plant_review.end.title' : 'plant_review.start.title')}</h1>
      {done ? (
        <>
          <p className="mt-3 text-loam-500">{counts.map(({ o, count }) => t(COUNTS[o], { count })).join(', ')}. {counts.some((x) => x.o === 'published') && t('plant_review.end.note')}</p>
          <HandNote tone="leaf" className="mt-5">{t('plant_review.end.outside')}</HandNote>
        </>
      ) : <p className="mt-3 text-loam-500">{t('plant_review.start.intro')}</p>}
      {next > 0 ? (
        <>
          <p className="mt-6 text-loam-600">{t('plant_review.start.free', { count: stock.free })}</p>
          <Button size="lg" className="mt-3" disabled={taking} onClick={take}>{t('plant_review.start.take', { count: next })}</Button>
          {!done && <p className="mt-3 text-sm text-loam-500">{t('plant_review.start.reserved')}</p>}
        </>
      ) : <p className="mt-6 text-loam-600">{t('plant_review.start.empty')}</p>}
      <p className="mt-4"><ButtonLink href="/plants/review/stock" variant="ghost">{t('plant_review.end.stock')}</ButtonLink></p>
    </div>
  )
}
