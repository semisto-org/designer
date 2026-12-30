import { Loader2, Map as MapIcon, Maximize2, PenLine, RotateCcw, Spline, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { formatNumber } from '../format.ts'
import { toGrid } from '../grid.ts'
import { areaOnGlobe } from './area.ts'
import { geometryOf, roomLeft, shapeOf } from './outline.ts'
import { area, FineStrip, Title, type PageProps } from './StartBook.tsx'

/** Nearer than this to the edge of the relief, what the neighbours send (water, shade) is not on it (m). */
const TIGHT_M = 15
/** The address is a point beside a road: the ring says « about here » (m). */
const ADDRESS_M = 9

/** Around one's land: its parcels touched one after the other, or its edge followed with the hand. */
export function OutlinePage({ map, kit, controller, first, onFirst, start, touch, fine, look, go }: PageProps) {
  const session = useSyncExternalStore(kit.session.subscribe, kit.session.get)
  const { shown, saving, waiting, refused } = useSyncExternalStore(kit.outline.subscribe, kit.outline.get)
  const [leaving, setLeaving] = useState(false)
  const { doing, hint, tool, asking, mode } = session
  const correcting = mode === 'correct'
  const meta = controller.current?.strokeLand?.meta ?? null
  const relief = first?.state?.relief ?? null
  const cellM = meta?.cellSizeM ?? null

  const live = doing.shape && meta ? geometryOf(meta, doing.shape) : null
  const measured = live ? areaOnGlobe(live) : areaOnGlobe(shown.boundary)
  const corners = (doing.shape && doing.corner ? doing.shape : meta ? shapeOf(meta, shown.boundary) : []).flat(2).length
  const drawn = shown.boundary != null
  const room = meta && drawn ? roomLeft(meta, shapeOf(meta, shown.boundary)) : Infinity
  const pointing = touch ? 'touch' : 'mouse'

  // Where the address leads, until one's land is drawn around it.
  const { center } = map
  useEffect(() => {
    if (!meta || !center || drawn || correcting) return
    kit.pin({ at: toGrid(meta, center), metres: ADDRESS_M, words: t('relief_start.waiting.place') })
    return () => kit.pin(null)
  }, [kit, meta, center, drawn, correcting])

  async function done() {
    setLeaving(true)
    // The import reads the outline the map has: every gesture gets there first.
    const kept = await kit.outline.settled()
    setLeaving(false)
    if (!kept) return
    if (correcting) return kit.session.close()
    if (meta) look?.at(shapeOf(meta, kit.outline.get().shown.boundary).flat(2), { pitch: 46 })
    void fine.ask()
    go('marks')
  }

  const trouble = refused ?? (hint && t(`relief_start.outline.hints.${hint}`))
  return (
    <>
      <Title>{t(correcting ? 'relief_start.outline.title_correct' : 'relief_start.outline.title')}</Title>
      {start.parcels && (
        <div role="group" aria-label={t('relief_start.outline.tools')} className="mt-3 grid grid-cols-2 gap-2">
          <Way on={tool === 'parcels'} icon={<MapIcon aria-hidden />} onTake={() => kit.session.take('parcels')}>{t('relief_start.outline.parcels')}</Way>
          <Way on={tool === 'around'} icon={<PenLine aria-hidden />} onTake={() => kit.session.take('around')}>{t('relief_start.outline.around')}</Way>
        </div>
      )}
      <p className="mt-3 text-base leading-snug text-loam-700">
        {tool === 'parcels' ? t('relief_start.outline.parcels_how') : drawn ? t('relief_start.outline.side_how') : t(`relief_start.outline.around_${pointing}`)}
      </p>

      <div className="mt-4 flex items-end justify-between gap-3 border-t-2 border-dashed border-loam-300 pt-3">
        <p aria-live="polite" className="min-w-0">
          {measured > 0
            ? <span className="field-underline font-hand text-[3.4rem] font-bold leading-[0.9] tabular-nums text-prune-800">{area(measured)}</span>
            : <span className="font-hand text-3xl leading-none text-loam-500">{t('relief_start.outline.none')}</span>}
          {drawn && (
            <span className="mt-2 block text-sm text-loam-600">
              {[shown.parcels.length ? t('relief_start.outline.parcels_count', { count: shown.parcels.length }) : null, t('relief_start.outline.corners_count', { count: corners })].filter(Boolean).join(' · ')}
            </span>
          )}
        </p>
        <span className="flex h-6 items-center gap-1.5 pb-1 text-sm text-loam-600">
          {(asking || saving) && <><Loader2 className="size-4 animate-spin" aria-hidden />{t(asking ? 'relief_start.outline.asking' : 'relief_start.outline.saving')}</>}
        </span>
      </div>

      {trouble && <p role="status" className="start-write mt-3 rounded-xl bg-humus-50 px-3 py-2 text-base leading-snug text-loam-900">{trouble}</p>}
      {waiting && <p role="status" className="mt-3 text-base text-loam-800">{t('relief_start.outline.waits')}</p>}
      {drawn && !trouble && <p className="mt-2 text-base leading-snug text-loam-700">{t(`relief_start.outline.adjust_${pointing}`)}</p>}

      <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
        {doing.open > 2 && tool === 'around' && <Button variant="secondary" className="min-h-[44px]" onClick={() => kit.hand?.close()}><Spline className="size-4" aria-hidden />{t('relief_start.outline.close_way')}</Button>}
        {doing.corner && !doing.shape && <Button variant="secondary" className="min-h-[44px]" onClick={() => kit.hand?.takeCorner()}><Trash2 className="size-4" aria-hidden />{t('relief_start.outline.take_corner')}</Button>}
      </div>

      {correcting && room < TIGHT_M && fine.is !== 'coming' && fine.is !== 'asking' && fine.is !== 'laying' && (
        <div className="start-write mt-3 rounded-xl bg-humus-50 px-3 py-2.5">
          <p className="text-base leading-snug text-loam-900">{t(room < 0 ? 'relief_start.outline.beyond' : 'relief_start.outline.tight', { metres: formatNumber(Math.max(1, Math.abs(room))) })}</p>
          <Button variant="secondary" className="mt-2 min-h-[44px]" onClick={() => void kit.outline.settled().then((kept) => { if (kept) void fine.ask() })}>{t('relief_start.outline.fetch_again')}</Button>
        </div>
      )}
      <FineStrip fine={fine} cellM={correcting ? cellM : null} className="mt-3" />

      <div className="mt-4 flex items-center gap-2">
        <Button size="lg" className="flex-1" disabled={leaving || (!correcting && !drawn) || doing.shape != null} onClick={() => void done()}>
          {leaving && <Loader2 className="size-5 animate-spin" aria-hidden />}{t(correcting ? 'relief_start.outline.done' : 'relief_start.outline.mine')}
        </Button>
        {drawn && !correcting && (
          <Button variant="ghost" className="min-h-12" onClick={() => kit.outline.draw(null, t('relief_start.outline.steps.cleared'))}><RotateCcw className="size-4" aria-hidden />{t('relief_start.outline.again')}</Button>
        )}
      </div>

      {onFirst && relief && cellM != null && (
        <div className="mt-4 border-t border-dashed border-loam-300 pt-3 text-sm leading-snug text-loam-600">
          <p>{relief.sourceM ? t('relief_start.outline.precision_coarse', { cell: formatNumber(relief.sourceM) }) : t('relief_start.outline.precision', { cell: formatNumber(cellM) })}</p>
          {first && !relief.wide && !relief.sourceM && (
            <Button variant="ghost" className="-ml-3 mt-1 min-h-[44px]" disabled={first.asking || first.coming} onClick={() => void first.ask(true)}><Maximize2 className="size-4" aria-hidden />{t('relief_start.outline.wide')}</Button>
          )}
          {first?.coming && <p className="mt-1 flex items-center gap-2 text-loam-800"><Loader2 className="size-4 animate-spin" aria-hidden />{t('relief_start.waiting.ground', { provider: first.state?.providerLabel ?? '' })}</p>}
          {first?.error && <p className="mt-1 text-clay-700">{first.error}</p>}
        </div>
      )}
    </>
  )
}

export function Way({ on, icon, children, onTake }: { on: boolean; icon: ReactNode; children: ReactNode; onTake: () => void }) {
  return (
    <RowButton aria-pressed={on} onClick={onTake}
      className={clsx('min-h-14 items-center! gap-2.5! px-3 py-2 text-base font-semibold leading-tight [&_svg]:size-5 [&_svg]:shrink-0', on ? 'bg-prune-700 text-white hover:bg-prune-700!' : 'bg-white text-loam-900 ring-1 ring-loam-300')}>
      {icon}<span className="min-w-0 flex-1">{children}</span>
    </RowButton>
  )
}
