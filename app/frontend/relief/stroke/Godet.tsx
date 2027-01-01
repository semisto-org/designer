import clsx from 'clsx'
import { Clover, Footprints, Hand, House, LassoSelect, LayoutGrid, Leaf, Shrub, Sprout, TreeDeciduous, Trees, Waves, X, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { Segmented } from '@/components/ui/Segmented'
import { InkSearch } from '@/relief/guild/InkSearch'
import type { MetItem } from '@/relief/guild/met'
import { t } from '@/lib/i18n'
import type { PlantStrata } from '@/relief/growth'
import type { KeeperState } from '@/relief/keep/keeper'
import { Steps } from '@/relief/keep/Steps'
import { WATER_INK, type Ink } from './hand.ts'
import type { PathKind } from './climb.ts'
import { PATH_INK, type PathInk } from './pathStroke.ts'
import { GODET_ID } from './room.ts'
import type { PlantInk } from './plantStroke.ts'
import { SHELTER_INK } from './shelterStroke.ts'

const GLYPHS: Partial<Record<PlantStrata, LucideIcon>> = { canopy: Trees, sub_canopy: TreeDeciduous, shrub: Shrub, herbaceous: Leaf, ground_cover: Clover }
const glyphOf = (strata: PlantStrata) => GLYPHS[strata] ?? Sprout

// Three dabs of paint, none quite round.
const DABS = [
  'M52 13c15 1 30 10 34 25 4 14-1 31-13 41-13 10-33 11-46 1C14 71 9 53 14 38 18 23 36 12 52 13Z',
  'M47 12c16-3 33 5 39 20 6 14 3 33-9 43-13 11-34 13-47 3C16 68 11 50 15 36c4-13 17-22 32-24Z',
  'M55 14c14 2 27 12 31 26 4 15-3 32-16 40-14 9-34 8-45-3C13 65 11 47 18 33c7-13 23-21 37-19Z',
]

/** An ink in its well: a dab of paint, and what it draws. */
const TONES = { water: 'text-(--stroke-water)', earth: 'text-humus-700', roof: 'text-prune-600', leaf: 'text-leaf-600' }
function Dab({ tone, shape = 0, children }: { tone: keyof typeof TONES | 'none'; shape?: number; children: ReactNode }) {
  return (
    <span className="relative flex size-full items-center justify-center" aria-hidden>
      {tone !== 'none' && (
        <svg viewBox="0 0 100 100" className={clsx('absolute inset-0 size-full!', TONES[tone])}>
          <path d={DABS[shape % 3]} fill="currentColor" />
          <path d={DABS[shape % 3]} fill="none" stroke="currentColor" strokeWidth="4" className="opacity-50 mix-blend-multiply" />
        </svg>
      )}
      <span className={clsx('relative flex size-[46%] [&_svg]:size-full!', tone === 'none' ? 'text-loam-800' : 'text-white')}>{children}</span>
    </span>
  )
}

function InkDab({ ink }: { ink: Ink | null }) {
  if (!ink) return <Dab tone="none"><Hand strokeWidth={1.7} /></Dab>
  if (ink.kind === 'water') return <Dab tone="water"><Waves strokeWidth={2} /></Dab>
  if (ink.kind === 'path') return <Dab tone="earth" shape={1}><Footprints strokeWidth={1.9} /></Dab>
  if (ink.kind === 'shelter') return <Dab tone="roof" shape={2}><House strokeWidth={1.9} /></Dab>
  const Glyph = glyphOf(ink.plant.strata)
  return <Dab tone="leaf" shape={ink.speciesId}><Glyph strokeWidth={1.9} /></Dab>
}

export function inkName(ink: Ink | null): string {
  if (!ink) return t('relief_stroke.godet.hand')
  if (ink.kind === 'water') return t('relief_stroke.godet.water')
  if (ink.kind === 'path') return t('relief_stroke.godet.path')
  return ink.kind === 'shelter' ? t('relief_stroke.godet.shelter') : ink.name
}

/** A slight bow, as the fingers of a hand resting on the corner of the sheet. */
const bow = (rank: number, count: number): CSSProperties => ({
  marginLeft: `${Math.round(34 - 34 * Math.sin(((rank + 0.6) / (count + 0.2)) * Math.PI * 0.62 + 0.55))}px`,
  animationDelay: `${(count - rank) * 18}ms`,
})

/**
 * The godet: the ink in hand, at the bottom of the sheet, with « Annuler »
 * and « Rétablir » beside it. It opens on the works of the land (water, path,
 * shelter), the plants of the palette and the whole library.
 */
export function Godet({ mapId, ink, inks, pathInk, onTake, onPlant, onMore, asked, types, above, kept, onStep, onGo, onOpen, said, lesson, circles, onCircle, touch, quiet }: {
  mapId: number
  ink: Ink | null
  /** The plants within reach, those used last first. */
  inks: PlantInk[]
  /** The path as it was last chosen, on foot or for a car. */
  pathInk: PathInk
  onTake: (ink: Ink | null) => void
  /** A plant found by its name or its role. */
  onPlant: (item: MetItem) => void
  /** Words to look for, asked from elsewhere on the page: the pot opens on them. */
  asked: { words: string } | null
  /** Nothing of the land is in hand: a letter typed there begins a name. */
  types: boolean
  /** What stands over the pot while it is closed (relief/guild). */
  above: ReactNode
  onMore: (page: 'root' | 'plants') => void
  /** The steps of the history, and what waits for the network. */
  kept: KeeperState
  onStep: (direction: 'undo' | 'redo') => void
  onGo: (count: number) => void
  /** The thread of steps opens. */
  onOpen: () => void
  /** What « Annuler » just took back. */
  said: string | null
  /** What the ink just taken can do, until it is used once. */
  lesson: string | null
  /** The next stroke of the empty hand goes round several things. */
  circles: boolean
  onCircle: (on: boolean) => void
  touch: boolean
  /** A stroke is being drawn: nothing here asks for the eye. */
  quiet: boolean
}) {
  const [open, setOpen] = useState(false)
  const [words, setWords] = useState('')
  // Written rather than pointed: the keyboard is wanted, on a tablet too.
  const [written, setWritten] = useState(false)
  useEffect(() => { if (!open) { setWords(''); setWritten(false) } }, [open])
  useEffect(() => {
    if (!asked) return
    setWords(asked.words)
    setOpen(true)
  }, [asked])
  useEffect(() => {
    if (!types || quiet || open) return
    const onLetter = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || !/^\p{L}$/u.test(event.key)) return
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable], dialog, [role="dialog"]')) return
      event.preventDefault()
      setWords(event.key)
      setWritten(true)
      setOpen(true)
    }
    window.addEventListener('keydown', onLetter)
    return () => window.removeEventListener('keydown', onLetter)
  }, [types, quiet, open])
  const id = useId()
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (root.current?.contains(event.target as Node)) return
      setOpen(false)
      // This press only closes the inks: it draws nothing on the land.
      if (event.target instanceof HTMLCanvasElement) event.stopImmediatePropagation()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      setOpen(false)
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  function take(next: Ink | null) {
    setOpen(false)
    onTake(next)
  }

  type Choice = { key: string; name: string; dab: ReactNode; on: boolean; pick: () => void }
  const well = (one: Ink | null): Choice => ({ key: one?.key ?? 'hand', name: inkName(one), dab: <InkDab ink={one} />, on: (ink?.key ?? null) === (one?.key ?? null), pick: () => take(one) })
  // From the top: the whole library, the plants, what one builds side by side, the empty hand under the thumb.
  const rows: Choice[][] = [
    [{ key: 'more', name: t('relief_stroke.godet.all'), dab: <Dab tone="none"><LayoutGrid strokeWidth={1.7} /></Dab>, on: false, pick: () => { setOpen(false); onMore('root') } }],
    ...(inks.length ? inks.map((one) => [well(one)])
      : [[{ key: 'plants', name: t('relief_stroke.godet.choose'), dab: <Dab tone="leaf"><Sprout strokeWidth={1.9} /></Dab>, on: false, pick: () => { setOpen(false); onMore('plants') } }]]),
    [well(WATER_INK), well(pathInk), well(SHELTER_INK)],
    [well(null)],
  ]

  return (
    <div ref={root} className={clsx('stroke-keeps pointer-events-none absolute bottom-[calc(1.25rem+var(--ink-up,0rem))] left-(--scene-left) z-20 has-data-thread:z-30 flex flex-col items-start transition-[left,bottom] duration-200', !quiet && '[&_button]:pointer-events-auto')}>
      {open && (
        <div id={id} role="group" aria-label={t('relief_stroke.godet.label')} className="mb-3 flex flex-col items-start gap-1.5">
          <InkSearch mapId={mapId} words={words} focus={!touch || written} onWords={setWords} onTake={(item) => { setOpen(false); onPlant(item) }} glyph={(item) => { const Glyph = glyphOf(item.effectiveStrata); return <Dab tone="leaf" shape={item.speciesId}><Glyph strokeWidth={1.9} /></Dab> }} />
          {!words.trim() && rows.map((row, rank) => (
            <div key={row[0].key} style={bow(rank, rows.length)} className="stroke-ink flex max-w-[calc(100vw-var(--scene-left)-0.75rem)] flex-wrap gap-1.5">
              {row.map((one) => (
                <RowButton
                  key={one.key} onClick={one.pick} aria-pressed={one.on}
                  className={clsx(
                    'flex! h-12 w-auto! max-w-64 items-center! gap-2 rounded-full! bg-paper py-1! pl-1! pr-4! text-left shadow-[0_3px_10px_rgb(26_26_26/0.16)] ring-1',
                    one.on ? 'ring-2 ring-prune-600' : 'ring-loam-200 hover:ring-prune-600',
                  )}
                >
                  <span className="size-10 shrink-0">{one.dab}</span>
                  <span className="min-w-0 truncate text-base font-medium text-loam-900">{one.name}</span>
                </RowButton>
              ))}
            </div>
          ))}
        </div>
      )}
      {!open && above}
      {!open && lesson && !quiet && (
        <p className="stroke-ink mb-2 max-w-48 rounded-2xl rounded-bl-sm bg-paper/95 px-3.5 py-2 text-sm leading-snug text-loam-800 shadow-[0_3px_10px_rgb(26_26_26/0.14)]">{lesson}</p>
      )}
      {!open && ink?.kind === 'path' && !quiet && (
        <Segmented<PathKind>
          label={t('relief_stroke.way.label')} value={ink.way} solid onChange={(way) => onTake({ ...PATH_INK, way })} className="pointer-events-auto mb-2 bg-paper [&_button]:min-h-12! [&_button]:px-4! shadow-[0_3px_10px_rgb(26_26_26/0.16)] ring-1 ring-loam-200"
          options={[{ value: 'path', label: t('relief_stroke.way.path') }, { value: 'track', label: t('relief_stroke.way.track') }]}
        />
      )}
      {!open && !said && (
        <p className="mb-1 max-w-56 -rotate-2 truncate rounded-full bg-paper/90 px-2.5 font-hand text-[1.375rem] font-semibold leading-7 text-loam-900" aria-hidden>{inkName(ink)}</p>
      )}
      <p role="status" className={clsx(!open && said ? 'stroke-ink mb-1.5 max-w-72 text-balance rounded-2xl rounded-bl-sm bg-paper/95 px-3.5 py-1.5 font-hand text-[1.375rem] font-semibold leading-6 text-loam-900 shadow-[0_3px_10px_rgb(26_26_26/0.14)]' : 'sr-only')}>{open ? null : said}</p>
      <div id={GODET_ID} className="flex items-center gap-2">
        <IconButton
          label={open ? t('relief_stroke.godet.close') : `${t('relief_stroke.godet.open')} (${inkName(ink)})`}
          aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((was) => !was)}
          className={clsx('bg-paper! p-1.5 shadow-[0_4px_14px_rgb(26_26_26/0.22)] ring-1 ring-loam-200 [&_svg]:size-full', touch ? 'size-18!' : 'size-16!')}
        >
          {open ? <span className="flex size-6 text-loam-800"><X /></span> : <InkDab ink={ink} />}
        </IconButton>
        {!ink && !open && (
          <IconButton
            label={t('relief_repair.circle.button')} pressed={circles} onClick={() => onCircle(!circles)}
            className={clsx('size-12! bg-paper! text-loam-800! shadow-[0_3px_10px_rgb(26_26_26/0.18)] ring-1 ring-loam-200', circles && 'ring-2! ring-prune-600!', quiet && 'opacity-40!')}
          ><LassoSelect /></IconButton>
        )}
        <Steps state={kept} onStep={onStep} onGo={onGo} onOpen={() => { setOpen(false); onOpen() }} quiet={quiet} />
      </div>
    </div>
  )
}
