import clsx from 'clsx'
import { ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { latinOf, photosOf } from './Queue'
import type { PhotoCandidate, ReviewSheet } from './types'
import type { Review } from './useReview'

type Found = PhotoCandidate[] | 'unavailable'
const searched = new Map<number, Found>()

const partLabel = (part: string | null | undefined, main: boolean) => t(part === 'flower' ? 'plant_review.photos.flower' : part === 'fruit' ? 'plant_review.photos.fruit' : main ? 'plant_review.photos.main' : 'plant_review.photos.catalogue')

/** The plant's photos in large, to choose from: which one leads, which goes, and free ones to add. */
export function PhotoDialog({ sheet: s, review, onClose }: { sheet: ReviewSheet; review: Review; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const photos = photosOf(s)
  const [index, setIndex] = useState(0)
  const [found, setFound] = useState<Found | null>(() => searched.get(s.id) ?? null)
  const [searching, setSearching] = useState(false)
  const adding = s.decisions.photos?.add ?? []
  // The gallery, then what iNaturalist offers: one walk through both.
  const candidates = Array.isArray(found) ? found : []
  const all = [
    ...photos.map((p, i) => ({ key: `p${p.id}`, thumb: p.cardUrl, url: p.url, label: partLabel(p.part, i === 0), author: p.author, license: p.license, page: p.pageUrl, photo: p, candidate: null })),
    ...candidates.map((c) => ({ key: `c${c.id}`, thumb: c.previewUrl, url: c.url, label: partLabel(c.part, false), author: c.author, license: c.license, page: c.pageUrl, photo: null, candidate: c })),
  ]
  const at = Math.min(index, all.length - 1)
  const shown = all[at]
  const step = (by: number) => all.length > 1 && setIndex((at + by + all.length) % all.length)

  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal() }, [])

  const search = () => {
    setSearching(true)
    api<{ photos: PhotoCandidate[]; unavailable?: boolean }>(`/plants/review/${s.id}/photos`)
      .then((r) => { const answer: Found = r.unavailable ? 'unavailable' : r.photos; if (answer !== 'unavailable') searched.set(s.id, answer); setFound(answer); if (r.photos.length) setIndex(photos.length) })
      .catch(() => setFound('unavailable'))
      .finally(() => setSearching(false))
  }

  const added = shown?.candidate ? adding.some((a) => a.id === shown.candidate!.id) : false
  const toggleAdd = (c: PhotoCandidate) => review.photos((p) => ({ ...p, add: added ? (p.add ?? []).filter((a) => a.id !== c.id) : [...(p.add ?? []), { id: c.id, part: c.part }] }))

  return (
    <dialog
      ref={ref} aria-label={latinOf(s)} onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) ref.current?.close() }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1) }
        if (e.key.toLowerCase() === 'p') ref.current?.close()
      }}
      className="m-auto w-[min(72rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-1.5rem)] overflow-hidden rounded-2xl bg-white p-0 text-loam-900 shadow-2xl backdrop:bg-prune-950/85 open:flex open:flex-col"
    >
      <div className="relative flex min-h-48 flex-1 items-center justify-center overflow-hidden bg-loam-100">
        {shown ? <img key={shown.key} src={shown.url} alt={`${s.latinName}, ${shown.label}`} className="max-h-[calc(100dvh-17rem)] min-h-0 w-full object-contain" />
          : <p className="px-6 py-16 text-center text-loam-500">{t('plant_review.photos.none')}</p>}
        {all.length > 1 && (
          <>
            <IconButton label={t('plant_review.photos.previous')} onClick={() => step(-1)} className="absolute! left-3 h-12! w-12! bg-white/95! text-prune-700!"><ChevronLeft /></IconButton>
            <IconButton label={t('plant_review.photos.next')} onClick={() => step(1)} className="absolute! right-3 h-12! w-12! bg-white/95! text-prune-700!"><ChevronRight /></IconButton>
          </>
        )}
      </div>
      {(all.length > 1 || found !== null || searching || !review.locked) && (
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto px-4 pt-3">
          {all.length > 1 && all.map((p, i) => (
            <span key={p.key} className={clsx('relative shrink-0', i === photos.length && i > 0 && 'ml-2 border-l border-loam-200 pl-4')}>
              <RowButton aria-label={p.label} aria-current={i === at || undefined} onClick={() => setIndex(i)} className={clsx('m-0.5 w-auto! rounded-lg!', i === at && 'ring-[3px] ring-prune-600')}>
                <img src={p.thumb} alt="" className={clsx('h-12 w-16 rounded-lg object-cover', i !== at && 'opacity-75')} />
              </RowButton>
              {p.candidate && adding.some((a) => a.id === p.candidate!.id) && <span aria-hidden className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-leaf-600" />}
            </span>
          ))}
          {!review.locked && found === null && (
            <ChipButton onClick={search} disabled={searching} icon={searching ? <LoaderCircle className="animate-spin" aria-hidden /> : undefined} className="min-h-11 shrink-0 px-3.5!">
              {t(searching ? 'plant_review.photos.searching' : 'plant_review.photos.search')}
            </ChipButton>
          )}
          {found === 'unavailable' && <p role="status" className="text-sm text-loam-500">{t('plant_review.photos.unavailable')}</p>}
          {Array.isArray(found) && found.length === 0 && <p role="status" className="text-sm text-loam-500">{t('plant_review.photos.no_candidates')}</p>}
        </div>
      )}
      <div className="flex shrink-0 flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl">{latinOf(s)}</h2>
          {shown && (
            <p className="text-sm text-loam-500">
              {shown.label}. {[shown.author, shown.license].filter(Boolean).join(', ')}. <a href={shown.page} target="_blank" rel="noopener noreferrer" className="text-prune-600 underline underline-offset-2">{t('plant_review.photos.original')}</a>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {!review.locked && shown?.photo && at > 0 && <Button variant="secondary" className="min-h-11" onClick={() => { const { id } = shown.photo!; setIndex(0); review.photos((p) => ({ ...p, main: id })) }}>{t('plant_review.photos.set_main')}</Button>}
          {!review.locked && shown?.photo && <Button variant="ghost" className="min-h-11" onClick={() => { const { id } = shown.photo!; review.photos((p) => ({ ...p, main: p.main === id ? undefined : p.main, out: [...(p.out ?? []), id] })) }}>{t('plant_review.photos.remove')}</Button>}
          {!review.locked && shown?.candidate && <Button variant={added ? 'ghost' : 'leaf'} className="min-h-11" onClick={() => toggleAdd(shown.candidate!)}>{t(added ? 'plant_review.photos.take_off' : 'plant_review.photos.add')}</Button>}
          <Button variant="secondary" className="min-h-11" onClick={() => ref.current?.close()}>{t('plant_review.photos.close')}</Button>
        </div>
      </div>
    </dialog>
  )
}
