import { Redo2, Undo2, X } from 'lucide-react'
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { toGrid } from '@/relief/grid'
import { lengthOf } from '@/relief/stroke/room'
import { partAsked } from './asked.ts'
import { BoardPage } from './BoardPage.tsx'
import { facing, Flight, poseFor } from './flight.ts'
import type { Land } from './land.tsx'
import { LandSheet } from './landSheet.ts'
import { BoardPins, type Picked } from './onLand.tsx'
import { PhasingPage } from './Phases.tsx'
import { StakeLayer } from './stakes3d.ts'
import { StakesPage } from './StakesPage.tsx'
import type { FieldBoard, Phasing } from './types.ts'
import type { BookProps } from './FieldDay.tsx'

/** More than a line or a row ever has (FieldDay::Staking::MOST). */
const MOST_STAKES = 24

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The notebook laid beside the land: what to do first, then the stakes of one work. */
export default function Book({ ref, map, controller, studio, elements, touch, canEdit, first, again, onOpen, onToday, onFeatures, onReturn, phased, onPhased }: BookProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pins = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const [land, setLand] = useState<Land | null>(null)
  const [board, setBoard] = useState<FieldBoard | null>(null)
  const [picked, setPicked] = useState<Picked>(null)
  // The phases Semisto's method would make, while one reads them.
  const [phasing, setPhasing] = useState<Phasing | null>(null)
  const shown = useMemo(() => (board && phasing ? { ...board, first: [], phases: phasing.phases, unphased: [] } : board), [board, phasing])
  const [staked, setStaked] = useState<number[] | null>(first)
  // The address on a printed page also says which stretch of a long line it is.
  const [part] = useState(() => (first ? partAsked(window.location.search) : null))
  // Goes up when the tasks changed, here or with « Annuler ».
  const [told, setTold] = useState(0)
  const today = useRef(onToday)
  today.current = onToday

  useEffect(() => {
    const view = controller.current
    const ground = view?.strokeLand
    if (!view || !ground || !canvas.current || !pins.current) return
    const sheet = new LandSheet(ground, canvas.current)
    const calm = reducedMotion()
    const layer = new StakeLayer((at) => ground.altitude(at), MOST_STAKES, calm)
    const flight = new Flight(() => controller.current, calm)
    let standing = false
    sheet.onLook = () => { if (standing && (layer.moving || layer.lifted)) view.setGuest(layer) }
    const root = canvas.current.parentElement!
    const stop = () => flight.stop()
    root.addEventListener('pointerdown', stop, true)
    root.addEventListener('wheel', stop, { capture: true, passive: true })
    setLand({
      sheet, pins: pins.current,
      at: (position) => toGrid(ground.meta, position),
      stake(spots, chosen = null, fresh = false) {
        standing = !!spots
        if (spots) layer.set(spots, chosen, fresh)
        view.setGuest(spots ? layer : null)
      },
      look(spots, { line, pitch = 46 } = {}) {
        const eye = ground.eye()
        if (!spots.length || !eye) return
        const styles = getComputedStyle(root)
        const heading = ((view.heading() ?? 0) * 180) / Math.PI
        const room = { width: eye.width, height: eye.height, left: lengthOf(styles.getPropertyValue('--scene-left')) + 56, right: lengthOf(styles.getPropertyValue('--scene-right')) + 24, top: 90, bottom: 116 }
        flight.to(ground.meta, poseFor(spots, room, { bearing: line ? facing(line, heading) : heading, pitch }))
      },
      left: () => lengthOf(getComputedStyle(root).getPropertyValue('--scene-left')),
      today: (on) => today.current(on),
    })
    return () => {
      flight.stop()
      root.removeEventListener('pointerdown', stop, true)
      root.removeEventListener('wheel', stop, true)
      view.setGuest(null)
      layer.dispose()
      sheet.dispose()
      today.current(false)
      setLand(null)
    }
  }, [controller])

  const read = () => api<{ board: FieldBoard }>(`/maps/${map.id}/field_day`).then(({ board }) => setBoard(board))
  useEffect(() => { read().catch(() => toast(t('field_day.book.lost'), { tone: 'error' })) }, [map.id, again]) // eslint-disable-line react-hooks/exhaustive-deps
  const tasksChanged = () => { setTold((n) => n + 1); void read().catch(() => {}) }

  // Another step of « Annuler » can be there after any change: asked again each time the page is drawn.
  const [stepping, setStepping] = useState(false)
  const steps = studio.current?.steps()
  const step = async (direction: 'undo' | 'redo') => {
    setStepping(true)
    try { await studio.current?.step(direction) } finally { setStepping(false); tasksChanged() }
  }

  // This Saturday the garden is still what it is: one stakes the land, not the project.
  useEffect(() => { if (land) land.today(!!staked) }, [land, staked])
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }) }, [staked, phasing])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || (event.target as HTMLElement | null)?.closest?.('input, textarea, dialog')) return
      event.stopImmediatePropagation()
      if (staked) setStaked(null)
      else if (picked) setPicked(null)
      else if (phasing) setPhasing(null)
      else onOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [staked, picked, phasing, onOpen])

  useImperativeHandle(ref, () => ({
    touched(id) {
      if (staked || !shown) return
      const works = [...shown.phases.flatMap((phase) => phase.works), ...shown.unphased]
      const first = shown.first.findIndex((step) => id != null && step.featureIds.includes(id))
      const work = works.find((one) => id != null && one.featureIds.includes(id))
      setPicked(first >= 0 ? { key: `first-${first}`, ids: shown.first[first].featureIds } : work && id != null ? { key: work.key, ids: work.layer === 'plants' ? [id] : work.featureIds } : null)
    },
  }))

  const leave = () => { setStaked(null); void read().catch(() => {}) }
  return (
    <>
      <canvas ref={canvas} width={1} height={1} className="pointer-events-none absolute inset-0 z-5 size-full" aria-hidden />
      <div ref={pins} className="pointer-events-none absolute inset-0 z-10 overflow-hidden" />
      <aside aria-label={t('field_day.book.title')} className="field-page field-turn absolute bottom-3 left-3 top-3 z-20 flex w-[25.5rem] flex-col overflow-hidden rounded-2xl shadow-xl ring-1 ring-loam-200">
        <header className="flex shrink-0 items-start justify-between pl-7 pr-2 pt-0">
          <span className="field-ribbon -mt-px inline-flex h-12 items-start bg-humus-400 px-3 pt-1.5 font-hand text-xl font-bold leading-none text-loam-950" aria-hidden>{t('field_day.book.title')}</span>
          <div className="mt-1.5 flex">
            {canEdit && (
              <>
                <IconButton label={t('field_day.book.undo')} disabled={stepping || !steps?.undo} onClick={() => void step('undo')} className="size-[44px]!"><Undo2 /></IconButton>
                <IconButton label={t('field_day.book.redo')} disabled={stepping || !steps?.redo} onClick={() => void step('redo')} className="size-[44px]!"><Redo2 /></IconButton>
              </>
            )}
            <IconButton label={t('field_day.book.close')} onClick={() => onOpen(false)} className="size-[44px]!"><X /></IconButton>
          </div>
        </header>
        <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pl-7 [scrollbar-width:thin]">
          {land && (staked
            ? <StakesPage key={staked.join()} map={map} ids={staked} part={staked === first ? part : null} again={told + again} elements={elements} land={land} studio={studio} touch={touch} canEdit={canEdit} onLeave={leave} onFeatures={onFeatures} onTasks={tasksChanged} onReturn={(made) => { onReturn(made); tasksChanged() }} onStep={step} />
            : phasing && shown
              ? <PhasingPage key={phasing.seen} mapId={map.id} phasing={phasing} board={shown} elements={elements} land={land} picked={picked} onPick={setPicked} onChanged={setPhasing} onLeave={() => { setPicked(null); setPhasing(null) }}
                  onKept={(made, next) => { onPhased(made); setBoard(next); setPicked(null); setPhasing(null) }} />
              : <BoardPage mapId={map.id} board={board} setBoard={setBoard} elements={elements} land={land} canEdit={canEdit} picked={picked} kept={phased} onPick={setPicked} onStakes={setStaked}
                  onPhasing={(next) => { setPicked(null); setPhasing(next) }} onTakenBack={(next) => { onPhased(null); setBoard(next) }} />)}
        </div>
      </aside>
      {land && shown && !staked && <BoardPins board={shown} elements={elements} land={land} picked={picked} onPick={setPicked} />}
    </>
  )
}
