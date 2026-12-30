import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react'
import { vocab } from '@/components/plants/format'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { commonOf, latinOf, photosOf, Thumb } from './Queue'
import { valueOf } from './model'
import type { ReviewSheet } from './types'
import type { Review } from './useReview'

/** Which plant this is: always in sight above the values, whatever one scrolls to (Michael's first remark). */
export function PlantHeader({ sheet: s, review, onPhotos }: { sheet: ReviewSheet; review: Review; onPhotos: () => void }) {
  const latin = latinOf(s)
  const type = valueOf(s, 'plant_type')
  const count = photosOf(s).length
  const bySheet = review.view === 'sheet'
  const position = review.sheets.indexOf(s) + 1
  return (
    <header className="z-[2] flex shrink-0 items-center gap-1 border-b border-loam-200 bg-white px-3 py-1.5 shadow-sm sm:px-4 sm:py-2.5">
      <IconButton label={count ? t('plant_review.header.photos', { count }) : t('plant_review.photos.search')} onClick={onPhotos} className="group relative mr-2 h-13! w-13! rounded-xl! sm:mr-3 sm:h-16! sm:w-21!">
        <Thumb sheet={s} className="h-full w-full rounded-xl!" />
        <span className="absolute bottom-1 right-1 flex h-6 min-w-6 items-center justify-center gap-1 rounded-md bg-white/95 px-1 text-sm font-semibold text-prune-700 group-hover:bg-prune-600 group-hover:text-white">
          {count > 1 && count}<Maximize2 className="h-4! w-4!" aria-hidden />
        </span>
      </IconButton>
      <div className="min-w-0 flex-1" aria-live="polite">
        <h1 className="text-xl leading-[1.1] sm:text-3xl sm:leading-[1.08]">{latin}</h1>
        <p className="mt-0.5 text-sm text-loam-500 sm:text-base">
          {latin !== s.latinName && <><s>{s.latinName}</s>, </>}
          {[commonOf(s) ?? t('plant_review.queue.no_common_name'), typeof type === 'string' && vocab('plant_type', type).toLowerCase()].filter(Boolean).join(', ')}
          {s.family && <span className="hidden sm:inline">, {s.family}</span>}
        </p>
      </div>
      {bySheet && position > 0 && (
        <>
          <span className="hidden whitespace-nowrap px-1.5 text-sm text-loam-500 sm:inline">{t('plant_review.header.position', { position, count: review.sheets.length })}</span>
          <IconButton label={t('plant_review.header.previous')} onClick={() => review.turn(-1)} className="hidden! sm:inline-flex! h-11! w-11!"><ChevronLeft /></IconButton>
          <IconButton label={t('plant_review.header.next')} onClick={() => review.turn(1)} className="h-11! w-11!"><ChevronRight /></IconButton>
        </>
      )}
      <IconButton label={t('plant_review.header.sources')} onClick={() => review.setReaderOpen(true)} className="h-11! w-11! min-[68.75rem]:hidden!"><BookOpen /></IconButton>
      <IconButton label={t(bySheet ? 'plant_review.header.all_sheets' : 'plant_review.header.all_fields')} onClick={() => review.setQueueOpen(true)} className="h-11! w-11! min-[89.375rem]:hidden!"><ChevronDown /></IconButton>
    </header>
  )
}
