import { Check, ChevronRight, Loader2, Printer, RotateCcw, Share, Smartphone } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Button, buttonClass } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { StakingPage as Data, Taken } from './types.ts'
import { drawSheets, handOver, pageUrl, sheetsPdf } from './sheets.ts'
import { dayText } from './words.ts'

/**
 * « Je l'emporte »: the page torn from the notebook, seen as it will be on
 * paper, and what goes into the tasks, where the phone finds it again.
 */
export function TakeAway({ map, page, canEdit, touch, onTaken, onNext, onClose }: {
  map: { id: number; name: string }
  page: Data
  canEdit: boolean
  touch: boolean
  onTaken: (taken: Taken) => void
  /** The next page of a long line, when there is one. */
  onNext?: () => void
  onClose: () => void
}) {
  const { staking, doubts, day } = page
  const [images, setImages] = useState<string[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const file = useRef<File | null>(null)
  const open = useMemo(() => doubts.filter((doubt) => !doubt.taskId), [doubts])
  const [wanted, setWanted] = useState<Set<string>>(() => new Set(open.filter((doubt) => doubt.on != null && doubt.on <= day).map((doubt) => doubt.key)))
  const [busy, setBusy] = useState(false)
  const [away, setAway] = useState<{ tasks: number } | null>(null)

  // Drawn before one asks: a tablet only opens its share sheet straight from the finger.
  useEffect(() => {
    let gone = false
    setFailed(false)
    void drawSheets(map, page).then(async (sheets) => {
      if (gone) return
      file.current = await sheetsPdf(sheets, t('field_day.page.title', { work: staking.label }))
      if (!gone) setImages(sheets.map((sheet) => sheet.toDataURL('image/png')))
    }).catch(() => { if (!gone) setFailed(true) })
    return () => { gone = true }
    // The same page, whatever its tasks have become since.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.id, staking.label, staking.stakes, tries])

  /** The page at its own address needs the server; the one in hand does not. */
  const look = (event: MouseEvent) => {
    if (navigator.onLine || !file.current) return
    event.preventDefault()
    const url = URL.createObjectURL(file.current)
    window.open(url, '_blank')
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  async function take() {
    setBusy(true)
    let kept = false
    try {
      const writing = canEdit ? api<Taken>(`/maps/${map.id}/staking`, {
        method: 'POST',
        body: { features: staking.features.map((f) => f.id), a: staking.fixed.a?.key, b: staking.fixed.b?.key, spacing: staking.spacing, part: staking.part?.n, on: day, doubts: [...wanted] },
      }) : null
      // The two go together: the paper in the hand, the tasks on the map.
      writing?.catch(() => {})
      kept = file.current ? await handOver(file.current, touch) : false
      const taken = await writing
      if (taken) onTaken(taken)
      if (kept || taken) setAway({ tasks: taken?.tasks.length ?? 0 })
    } catch (error) {
      toast(error instanceof ApiError && typeof error.data.message === 'string' ? error.data.message : t(kept ? 'field_day.take.tasks_lost' : 'field_day.book.lost'), { tone: 'error' })
    } finally { setBusy(false) }
  }

  const on = dayText(day).toLocaleLowerCase(localeTag())
  const sheet = failed ? (
    <div className="mt-3 rounded-2xl bg-white/80 p-3.5 ring-1 ring-loam-200" role="alert">
      <p className="text-sm leading-snug text-loam-900">{t('field_day.take.failed')}</p>
      <Button variant="secondary" className="mt-2.5 min-h-[44px]" onClick={() => setTries((n) => n + 1)}><RotateCcw className="size-4" aria-hidden />{t('field_day.take.again')}</Button>
    </div>
  ) : (
    <a href={pageUrl(map.id, page)} onClick={look} target="_blank" rel="noopener" className="group mt-3 block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-prune-600" aria-label={t('field_day.take.look_closer')}>
      <span className="relative mx-auto block w-[15.5rem]">
        {images ? (
          <>
            {images[1] && <img src={images[1]} alt="" className="absolute inset-0 translate-x-3 translate-y-2 rotate-3 rounded-xs shadow-md ring-1 ring-loam-200" />}
            <img src={images[0]} alt={t('field_day.page.title', { work: staking.label })} className="field-turn relative -rotate-1 rounded-xs shadow-lg ring-1 ring-loam-200 transition-transform group-hover:rotate-0" />
          </>
        ) : <Skeleton className="aspect-[210/297] w-full" />}
      </span>
    </a>
  )
  if (away) {
    return (
      <div className="mt-2">
        {sheet}
        <p className="mt-6 font-hand text-3xl font-bold leading-none text-leaf-800">{t('field_day.take.away')}</p>
        <ul className="mt-2 space-y-1.5 text-sm leading-snug text-loam-800">
          {images && <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-leaf-700" aria-hidden />{t('field_day.take.away_pdf')}</li>}
          {away.tasks > 0 && <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-leaf-700" aria-hidden />{t('field_day.take.away_tasks', { count: away.tasks })}</li>}
          <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-leaf-700" aria-hidden />{t('field_day.take.away_back')}</li>
        </ul>
        {onNext && <Button size="lg" className="mt-4 w-full" onClick={onNext}>{t('field_day.stakes.next_page')}<ChevronRight className="size-5" aria-hidden /></Button>}
        <Button variant="secondary" size="lg" className="mt-2 w-full" onClick={onClose}>{t('field_day.stakes.to_stakes')}</Button>
      </div>
    )
  }
  return (
    <div className="mt-2">
      <p className="text-sm leading-snug text-loam-800">{t('field_day.take.why')}</p>
      {sheet}
      {canEdit && (
        <fieldset className="mt-7">
          <legend className="flex items-center gap-1.5 font-serif text-lg font-semibold text-loam-900"><Smartphone className="size-4" aria-hidden />{t('field_day.take.tasks')}</legend>
          <p className="mt-0.5 text-sm leading-snug text-loam-700">{t('field_day.take.tasks_why')}</p>
          <p className="mt-1 flex min-h-[44px] items-center gap-3 text-sm text-loam-900"><Check className="size-5 shrink-0 text-leaf-700" aria-hidden /><span>{staking.part ? t('field_day.take.stake_task_part', { from: staking.part.from, to: staking.part.to, day: on }) : t('field_day.take.stake_task', { count: staking.stakes.length, day: on })}</span></p>
          {open.map((doubt) => (
            <label key={doubt.key} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-loam-900">
              <input
                type="checkbox" className="size-6 shrink-0 rounded border-loam-300 text-leaf-600 focus:ring-prune-600" checked={wanted.has(doubt.key)}
                onChange={(event) => setWanted((now) => { const next = new Set(now); if (event.target.checked) next.add(doubt.key); else next.delete(doubt.key); return next })}
              />
              <span>{doubt.title}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="field-foot sticky -bottom-5 -mx-5 mt-4 flex gap-2 border-t border-loam-200 bg-paper px-5 py-3">
        <Button size="lg" className="flex-1 whitespace-nowrap px-4!" disabled={busy || (failed ? !canEdit : !images)} onClick={() => void take()}>{busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Share className="size-5" aria-hidden />}{t(failed ? 'field_day.take.tasks_only' : 'field_day.take.go')}</Button>
        <a href={`${pageUrl(map.id, page)}&print=1`} onClick={look} target="_blank" rel="noopener" className={buttonClass('ghost', 'lg', 'whitespace-nowrap px-4!')}><Printer className="size-5" aria-hidden />{t('field_day.take.print')}</a>
      </div>
    </div>
  )
}
