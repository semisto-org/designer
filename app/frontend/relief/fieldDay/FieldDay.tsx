import { X } from 'lucide-react'
import { useEffect, useImperativeHandle, useRef, useState, type Ref, type RefObject } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { ReliefController } from '@/relief/controller'
import { toGrid } from '@/relief/grid'
import type { StudioHandle } from '@/relief/elements/ElementStudio'
import { lengthOf } from '@/relief/stroke/room'
import type { MapFeature } from '@/types'
import { BoardPage, BoardPins, type Picked } from './BoardPage.tsx'
import { facing, Flight, poseFor } from './flight.ts'
import type { Land } from './land.tsx'
import { LandSheet } from './landSheet.ts'
import { StakeLayer } from './stakes3d.ts'
import { StakesPage } from './StakesPage.tsx'
import type { FieldBoard } from './types.ts'
import './fieldDay.css'

export type FieldDayHandle = {
  /** An element touched on the land while the notebook is open. */
  touched: (id: number | null) => void
}
type Props = {
  ref?: Ref<FieldDayHandle>
  map: { id: number; name: string }
  controller: RefObject<ReliefController | null>
  studio: RefObject<StudioHandle | null>
  elements: MapFeature[]
  touch: boolean
  canEdit: boolean
  open: boolean
  /** Whether the ribbon can be pulled now: no other tool holds the page. */
  free: boolean
  onOpen: (open: boolean) => void
  /** The work whose stakes it opens on, when one comes back from its printed page. */
  first: number[] | null
  /** The land as it is, or the project on it. */
  onToday: (today: boolean) => void
  onFeatures: (features: MapFeature[]) => void
}
/** More than a line or a row ever has (FieldDay::Staking::MOST). */
const MOST_STAKES = 24

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** « Ce samedi »: from the 3D view, a ribbon to pull, and the notebook opens on what to do first on this land. */
export default function FieldDay(props: Props) {
  const { ref, map, open, free, onOpen } = props
  const book = useRef<FieldDayHandle>(null)
  useImperativeHandle(ref, () => ({ touched: (id) => book.current?.touched(id) }))
  if (!open) return free ? <Ribbon onPull={() => onOpen(true)} /> : null
  return <Book key={map.id} {...props} ref={book} />
}

/** The Saturday to come, as FieldDay.saturday counts it. */
function saturday(): Date {
  const day = new Date()
  day.setDate(day.getDate() + ((6 - day.getDay() + 7) % 7))
  return day
}

function Ribbon({ onPull }: { onPull: () => void }) {
  const day = saturday()
  return (
    <Button
      variant="ghost" onClick={onPull} aria-label={t('field_day.book.open')} title={t('field_day.book.open')}
      className="field-hang group absolute! right-(--scene-right) top-0 z-20 h-24 w-24 items-start! p-0! drop-shadow-[0_4px_8px_rgb(26_26_26/0.28)] hover:bg-transparent!"
    >
      <span className="field-ribbon flex h-full w-full flex-col items-center gap-0.5 bg-humus-400 px-1 pb-4 pt-3 font-hand font-bold leading-[0.95] text-loam-950 transition-[height] duration-200 group-hover:h-[calc(100%+6px)]">
        <span className="text-[1.45rem]">{t('field_day.book.this_saturday')}</span>
        <span className="text-xl font-semibold">{day.toLocaleDateString(document.documentElement.lang || 'fr', { day: 'numeric', month: 'short' })}</span>
      </span>
    </Button>
  )
}

function Book({ ref, map, controller, studio, elements, touch, canEdit, first, onOpen, onToday, onFeatures }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pins = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const [land, setLand] = useState<Land | null>(null)
  const [board, setBoard] = useState<FieldBoard | null>(null)
  const [picked, setPicked] = useState<Picked>(null)
  const [staked, setStaked] = useState<number[] | null>(first)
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
  useEffect(() => { read().catch(() => toast(t('field_day.book.lost'), { tone: 'error' })) }, [map.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // This Saturday the garden is still what it is: one stakes the land, not the project.
  useEffect(() => { if (land) land.today(!!staked) }, [land, staked])
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }) }, [staked])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || (event.target as HTMLElement | null)?.closest?.('input, textarea, dialog')) return
      event.stopImmediatePropagation()
      if (staked) setStaked(null)
      else if (picked) setPicked(null)
      else onOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [staked, picked, onOpen])

  useImperativeHandle(ref, () => ({
    touched(id) {
      if (staked || !board) return
      const works = [...board.phases.flatMap((phase) => phase.works), ...board.unphased]
      const first = board.first.findIndex((step) => id != null && step.featureIds.includes(id))
      const work = works.find((one) => id != null && one.featureIds.includes(id))
      setPicked(first >= 0 ? { key: `first-${first}`, ids: board.first[first].featureIds } : work && id != null ? { key: work.key, ids: work.layer === 'plants' ? [id] : work.featureIds } : null)
    },
  }))

  const leave = () => { setStaked(null); void read().catch(() => {}) }
  return (
    <>
      <canvas ref={canvas} width={1} height={1} className="pointer-events-none absolute inset-0 z-5 size-full" aria-hidden />
      <div ref={pins} className="pointer-events-none absolute inset-0 z-10 overflow-hidden" />
      <aside aria-label={t('field_day.book.title')} className="field-page field-turn absolute bottom-3 left-3 top-3 z-20 flex w-[25.5rem] flex-col overflow-hidden rounded-2xl shadow-xl ring-1 ring-loam-200">
        <header className="flex shrink-0 items-start justify-between pl-7 pr-2 pt-0">
          <span className="field-ribbon -mt-px inline-flex h-12 items-start bg-humus-400 px-3 pt-1.5 font-hand text-xl font-bold leading-none text-loam-950" aria-hidden>{t('field_day.book.this_saturday')}</span>
          <IconButton label={t('field_day.book.close')} onClick={() => onOpen(false)} className="mt-1.5 size-11!"><X /></IconButton>
        </header>
        <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pl-7 [scrollbar-width:thin]">
          {land && (staked
            ? <StakesPage key={staked.join()} map={map} ids={staked} elements={elements} land={land} studio={studio} touch={touch} canEdit={canEdit} onLeave={leave} onFeatures={onFeatures} onTasks={() => void read().catch(() => {})} />
            : <BoardPage mapId={map.id} board={board} setBoard={setBoard} elements={elements} land={land} canEdit={canEdit} picked={picked} onPick={setPicked} onStakes={setStaked} />)}
        </div>
      </aside>
      {land && board && !staked && <BoardPins board={board} elements={elements} land={land} picked={picked} onPick={setPicked} />}
    </>
  )
}
