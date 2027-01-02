import { ArrowLeft, Check, ChevronsDownUp, ChevronsUpDown, Loader2, Redo2, Undo2, X } from 'lucide-react'
import clsx from 'clsx'
import { router } from '@inertiajs/react'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { Button, ButtonLink } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import type { UndoHistory } from '@/map/editor/history'
import type { RainSettings, RainStats, ReliefController, SunInfo } from '@/relief/controller'
import type { MapData, MapFeature } from '@/types'
import type { ReliefOverview } from '@/types/relief'
import { formatNumber } from '../format.ts'
import { StartKit } from './kit.ts'
import { Look } from './look.ts'
import { MarksPage } from './MarksPage.tsx'
import { OutlinePage } from './OutlinePage.tsx'
import { shapeOf } from './outline.ts'
import { DecemberPage, StormPage, VisitPage } from './ReadingPages.tsx'
import { PAGES, type Page } from './session.ts'
import type { StartProps } from './types.ts'
import { useFineRelief, type Fine } from './useFineRelief.ts'
import type { First } from './useFirstRelief.ts'
import '../fieldDay/fieldDay.css'
import './start.css'

/** A house stands at the address: this much land around it shows first (m). */
const AROUND_HOME_M = 95

export type StartActs = {
  /** The winter sun at its highest, or none. */
  noon: (on: boolean) => void
  /** An hour of rain from its first drop, or none. */
  storm: (on: boolean) => void
  togglePlay: () => void
  /** « Ce samedi » opens in place of this notebook. */
  saturday: () => void
  /** The page's own cards close. */
  clear: () => void
}

export type StartBookProps = {
  map: MapData
  start: StartProps
  history: UndoHistory
  /** The land has no fine relief yet when the page opens. */
  begins: boolean
  /** The hook of the first relief, as long as the page started on it. */
  first: First | null
  /** The address was put right: the page goes there. */
  onPlace?: () => Promise<void>
  /** What is under one's feet now is that first relief. */
  onFirst: boolean
  overview: ReliefOverview
  /** The relief standing in the view, by its version. */
  landed: string
  /** The finer one came and could not be laid down. */
  troubled: boolean
  controller: RefObject<ReliefController | null>
  elements: MapFeature[]
  touch: boolean
  phone: boolean
  /** Whether the notebook has the page: nothing else is open. */
  free: boolean
  sun: SunInfo
  stats: RainStats | null
  playing: boolean
  rain: RainSettings
  acts: StartActs
  onKit: (kit: StartKit | null) => void
}

/** What each page of the notebook works with. */
export type PageProps = StartBookProps & { kit: StartKit; fine: ReturnType<typeof useFineRelief>; look: Look | null; go: (page: Page) => void }

/** The notebook of the first hour: the outline, three marks, December, a storm, and one thing to go and see. */
export default function StartBook(props: StartBookProps) {
  const { map, start, history, begins, controller, onKit, landed, free, onFirst, acts, overview, troubled } = props
  const [kit] = useState(() => new StartKit({ map, start, history, begins, given: (next) => router.replaceProp('map', next) }))
  useEffect(() => {
    onKit(kit)
    if (import.meta.env.MODE === 'development') Object.assign(window, { __start: kit })
    return () => { kit.dispose(); onKit(null) }
  }, [kit]) // eslint-disable-line react-hooks/exhaustive-deps
  const session = useSyncExternalStore(kit.session.subscribe, kit.session.get)
  const lent = useSyncExternalStore(kit.subscribe, kit.get)
  const outline = useSyncExternalStore(kit.outline.subscribe, kit.outline.get)
  const fine = useFineRelief(map.id, overview, landed, troubled)
  const { mode, page, folded } = session

  const mark = useRef<HTMLSpanElement>(null)
  const [look, setLook] = useState<Look | null>(null)
  useEffect(() => {
    const root = mark.current?.parentElement
    if (!root) return
    const made = new Look(() => controller.current, root)
    setLook(made)
    return () => made.dispose()
  }, [controller])

  // The first thing one sees is one's own place, laid flat then unfolded.
  const seen = useRef(false)
  useEffect(() => {
    if (!look || seen.current || !mode) return
    seen.current = true
    const meta = controller.current?.strokeLand?.meta
    if (!meta) return
    const land = shapeOf(meta, kit.outline.get().shown.boundary).flat(2)
    const middle = { x: ((meta.cols - 1) * meta.cellSizeM) / 2, y: ((meta.rows - 1) * meta.cellSizeM) / 2 }
    look.at(land.length ? land : [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: middle.x + x * AROUND_HOME_M, y: middle.y + y * AROUND_HOME_M })), { bearing: 0, pitch: 36, unfold: onFirst })
  }, [look, mode, controller, kit, onFirst])

  // One asked to see wider: the eye steps back once that land is there.
  const span = useRef(0)
  useEffect(() => {
    const meta = controller.current?.strokeLand?.meta
    if (!meta) return
    const [wide, deep] = [(meta.cols - 1) * meta.cellSizeM, (meta.rows - 1) * meta.cellSizeM]
    const before = span.current
    span.current = wide
    if (!look || !onFirst || !before || wide < before * 1.5) return
    look.at([[0.22, 0.22], [0.78, 0.22], [0.78, 0.78], [0.22, 0.78]].map(([x, y]) => ({ x: wide * x, y: deep * y })), { bearing: 0, pitch: 36 })
  }, [landed]) // eslint-disable-line react-hooks/exhaustive-deps

  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }) }, [page, mode])
  const { clear } = acts
  useEffect(() => { clear() }, [page, mode]) // eslint-disable-line react-hooks/exhaustive-deps

  // Escape puts down what is begun first (StartHand#key), then closes the correction.
  useEffect(() => {
    if (mode !== 'correct') return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !(event.target as HTMLElement | null)?.closest?.('input, textarea, dialog')) kit.session.close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, kit])

  const pageProps: PageProps = { ...props, kit, fine, look, go: (next) => kit.session.open(next) }
  const number = PAGES.indexOf(page)
  const undoable = !!lent && (lent.kept.done.length > 0 || session.doing.open > 0)

  return (
    <>
      <span ref={mark} hidden />
      {!mode ? free && <LandTag kit={kit} fine={fine} areaM2={outline.shown.boundary ? kit.outline.areaM2 : 0} /> : (
        <aside
          aria-label={t('relief_start.book.title')} data-start-book
          className={clsx('field-page field-turn absolute z-20 flex flex-col overflow-hidden shadow-xl ring-1 ring-loam-200',
            'max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-2xl max-sm:pb-[env(safe-area-inset-bottom)] sm:left-3 sm:top-3 sm:w-[25.5rem] sm:rounded-2xl',
            folded ? '' : 'max-sm:max-h-[48dvh] sm:max-h-[calc(100dvh-1.5rem)]')}
        >
          <header className="flex shrink-0 items-start justify-between pl-6 pr-1.5">
            <span className="flex items-start gap-2">
              <span className="field-ribbon -mt-px inline-flex h-12 items-start whitespace-nowrap bg-humus-400 px-3 pt-1.5 font-hand text-xl font-bold leading-none text-loam-950" aria-hidden>
                {t(mode === 'start' ? 'relief_start.book.title' : 'relief_start.book.land')}
              </span>
              {mode === 'start' && <Dots at={number} />}
            </span>
            <div className="mt-1.5 flex">
              <IconButton label={t('relief_start.book.undo')} disabled={!undoable} onClick={() => lent?.onStep('undo')} className="size-[44px]!"><Undo2 /></IconButton>
              <IconButton label={t('relief_start.book.redo')} disabled={!lent?.kept.undone.length} onClick={() => lent?.onStep('redo')} className="size-[44px]!"><Redo2 /></IconButton>
              <IconButton label={t(folded ? 'relief_start.book.unfold' : 'relief_start.book.fold')} aria-expanded={!folded} onClick={() => kit.session.set({ folded: !folded })} className="size-[44px]!">{folded ? <ChevronsUpDown /> : <ChevronsDownUp />}</IconButton>
              {(mode === 'correct' || !onFirst) && <IconButton label={t('relief_start.book.close')} onClick={() => kit.session.close()} className="size-[44px]!"><X /></IconButton>}
            </div>
          </header>
          {!folded && (
            <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pl-7 pt-1 [scrollbar-width:thin]">
              <div key={mode === 'correct' ? 'correct' : page} className="start-write">
                {mode === 'correct' || page === 'outline' ? <OutlinePage {...pageProps} />
                  : page === 'marks' ? <MarksPage {...pageProps} />
                    : page === 'december' ? <DecemberPage {...pageProps} />
                      : page === 'storm' ? <StormPage {...pageProps} /> : <VisitPage {...pageProps} />}
              </div>
              {mode === 'start' && (
                <footer className="mt-4 flex items-center justify-between">
                  {number > 0 && (
                    <Button variant="ghost" className="-ml-3 min-h-[44px]" onClick={() => kit.session.open(PAGES[number - 1])}><ArrowLeft className="size-4" aria-hidden />{t('relief_start.book.back')}</Button>
                  )}
                  {onFirst && number === 0 && <ButtonLink href="/maps" variant="ghost" className="-ml-3 min-h-[44px]"><ArrowLeft className="size-4" aria-hidden />{t('relief_start.book.maps')}</ButtonLink>}
                </footer>
              )}
            </div>
          )}
          <p aria-live="polite" className={clsx('shrink-0 px-7 font-hand text-xl leading-tight text-prune-800', lent?.said ? 'border-t border-dashed border-loam-300 py-2' : 'h-0 overflow-hidden')}>{lent?.said}</p>
        </aside>
      )}
    </>
  )
}

/** Five marks in the margin: where one is. */
function Dots({ at }: { at: number }) {
  const words = t('relief_start.book.page', { page: at + 1, count: PAGES.length })
  return (
    <span role="img" aria-label={words} title={words} className="mt-4 flex gap-1">
      {PAGES.map((page, i) => (
        <span key={page} className={clsx('size-[9px] rounded-full border-[1.5px] border-prune-700', i < at ? 'bg-prune-300' : i === at && 'bg-prune-700')} />
      ))}
    </span>
  )
}

/** The outline can be corrected at any time: a tag under the ribbon says what one's land measures. */
function LandTag({ kit, fine, areaM2 }: { kit: StartKit; fine: Fine; areaM2: number }) {
  const coming = fine.is === 'asking' || fine.is === 'coming' || fine.is === 'laying'
  return (
    <Button
      variant="ghost" onClick={() => kit.session.correct()} aria-label={t('relief_start.book.correct')} title={t('relief_start.book.correct')}
      className="absolute! right-(--scene-right) top-27 z-10 min-h-[44px] w-24 flex-col gap-0.5! rounded-xl! bg-paper px-1! py-2! shadow-lg ring-1 ring-loam-200 hover:bg-white! max-sm:hidden"
    >
      <span className="font-hand text-lg font-bold leading-none text-prune-700">{t('relief_start.book.land')}</span>
      <span className="text-sm font-semibold leading-tight tabular-nums text-loam-900">{coming ? t('relief_start.fine.progress', { progress: formatNumber(fine.progress) }) : area(areaM2)}</span>
    </Button>
  )
}

/** « 8 420 m² », « 1,55 ha »: what one says of a land. */
export function area(m2: number): string {
  return m2 < 10_000 ? `${formatNumber(m2)} m²` : `${formatNumber(m2 / 10_000, 2)} ha`
}

/** Where the fine relief stands, on any page: the land stays one's own meanwhile. */
export function FineStrip({ fine, cellM, className }: { fine: PageProps['fine']; cellM: number | null; className?: string }) {
  if (fine.is === 'none') return null
  if (fine.is === 'failed') {
    return (
      <div className={clsx('flex items-center gap-3 rounded-xl bg-clay-50 py-1.5 pl-3 pr-1.5 text-base leading-snug text-loam-900', className)}>
        <p className="flex-1">{t('relief_start.fine.failed')} {fine.error}</p>
        <Button variant="secondary" className="min-h-[44px]" onClick={() => void fine.ask()}>{t('relief_start.fine.retry')}</Button>
      </div>
    )
  }
  if (fine.is === 'there') {
    return cellM == null ? null : (
      <p className={clsx('start-write flex items-start gap-2 text-base leading-snug text-loam-800', className)}>
        <Check className="mt-0.5 size-5 shrink-0 text-leaf-700" strokeWidth={3} aria-hidden />
        {cellM === 1 ? t('relief_start.fine.there_metre') : t('relief_start.fine.there', { cell: cellM < 1 ? `${formatNumber(cellM * 100)} cm` : `${formatNumber(cellM, cellM % 1 ? 1 : 0)} m` })}
      </p>
    )
  }
  const share = fine.is === 'coming' ? fine.progress : fine.is === 'laying' ? 100 : 0
  return (
    <div className={clsx('rounded-xl bg-white/70 px-3 py-2 ring-1 ring-loam-200', className)}>
      <p className="flex items-baseline justify-between gap-2 text-base font-semibold text-loam-900">
        <span className="flex items-center gap-2">
          {fine.is !== 'coming' && <Loader2 className="size-4 animate-spin text-prune-600" aria-hidden />}
          {t(`relief_start.fine.${fine.is}`)}
        </span>
        {fine.is === 'coming' && <span className="font-hand text-2xl leading-none tabular-nums text-prune-700">{t('relief_start.fine.progress', { progress: formatNumber(share) })}</span>}
      </p>
      <span role="progressbar" aria-valuenow={share} aria-valuemin={0} aria-valuemax={100} aria-label={t(`relief_start.fine.${fine.is}`)} className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-loam-200">
        <span className="block h-full rounded-full bg-leaf-600 transition-[width] duration-700" style={{ width: `${Math.max(3, share)}%` }} />
      </span>
      {fine.is !== 'laying' && <p className="mt-1.5 text-sm text-loam-600">{t('relief_start.fine.stays')}</p>}
    </div>
  )
}

/** The fine relief did not come: what the pages that read the land say then is said of the first one, and called so. */
export function OnFirst({ onFirst, start, controller, fine }: PageProps) {
  if (!onFirst) return null
  const cell = start.sourceM ?? controller.current?.strokeLand?.meta.cellSizeM ?? null
  return (
    <>
      <FineStrip fine={fine} cellM={null} className="mt-3" />
      {cell != null && <p className="mt-3 rounded-xl bg-humus-50 px-3 py-2 text-base leading-snug text-loam-900">{t('relief_start.fine.on_first', { cell: formatNumber(cell) })}</p>}
    </>
  )
}

export const Title = ({ children }: { children: ReactNode }) => <h1 className="font-serif text-[2rem] font-semibold leading-[1.05] text-loam-950">{children}</h1>
