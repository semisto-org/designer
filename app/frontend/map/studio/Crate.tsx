import clsx from 'clsx'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PlainButton } from '@/components/ui/PlainButton'
import { t } from '@/lib/i18n'
import { elementPicture } from '@/map/drawing/pictures'
import { useEditor, type Editor } from '@/map/editor/EditorContext'
import { Fire, Slip, Sprite, Stones } from './art'
import { UNNAMED } from './dress'
import { emptyHands, takeElement, takePlant } from './hands'
import type { HandsLayout } from './interface'
import { openOnly, studioStore, useStudio, type PlantInHand } from './store'

/** What the two trays hold: the water one digs or keeps, the corners one makes. */
const WATER = ['pond', 'swale', 'water_tank', 'rain_garden', 'spring']
const CORNER = ['bench', 'gathering_circle', 'fire_pit', 'raised_bed', 'shelter', 'shed', 'greenhouse', 'poultry_house', 'compost', 'beehive']

/** Moved further than this (px), a press on a slot carries the plant to the land. */
const DRAG = 8

type Slot = { key: string; label: string; art: (size: number) => ReactNode; plant?: PlantInHand['size']; tray?: 'water' | 'corner'; take: (editor: Editor) => void }

const SLOTS = (): Slot[] => [
  { key: 'tree', label: t('studio.crate.tree'), art: (s) => <Sprite name="pommier_fruit" size={s} />, plant: 'tree', take: (e) => void takePlant(e, 'tree') },
  { key: 'shrub', label: t('studio.crate.shrub'), art: (s) => <Sprite name="groseillier_fruit" size={s} />, plant: 'shrub', take: (e) => void takePlant(e, 'shrub') },
  { key: 'water', label: t('studio.crate.water'), art: (s) => <Sprite name="pond" size={s} />, tray: 'water', take: () => toggleTray('water') },
  { key: 'path', label: t('studio.crate.path'), art: (s) => <Stones size={s * 0.95} />, take: (e) => takeElement(e, 'path') },
  { key: 'corner', label: t('studio.crate.corner'), art: (s) => <Fire size={s * 0.95} />, tray: 'corner', take: () => toggleTray('corner') },
  { key: 'word', label: t('studio.crate.word'), art: (s) => <Slip size={s * 0.8} />, take: (e) => takeElement(e, 'note_point') },
]

const toggleTray = (tray: 'water' | 'corner') => openOnly({ compartment: studioStore.get().compartment === tray ? null : tray })

/**
 * The crate: what one can put on the land, each as a picture. A tree or a
 * bush can be dragged to its place, or taken with a click then put down with
 * another; the rest is drawn with the editor's own tools.
 */
export function Crate({ layout, width, dimmed }: { layout: HandsLayout; width: number; dimmed: boolean }) {
  const finder = useStudio((s) => s.finderOpen)
  const slot = layout === 'tight' ? 54 : Math.min(window.innerHeight < 800 ? 88 : 104, Math.max(76, Math.floor((Math.min(width, 1440) - (layout === 'row' ? 470 : 90)) / 7.4)))
  const small = layout === 'tight'
  return (
    <div className={clsx('relative transition-opacity', dimmed && 'pointer-events-none opacity-45')}>
      <div role="toolbar" aria-label={t('studio.crate.title')} className="studio-crate pointer-events-auto" data-small={small || undefined} style={{ '--slot': `${slot}px` } as React.CSSProperties}>
        {SLOTS().map((s) => <SlotButton key={s.key} slot={s} size={slot} small={small} />)}
        <PlainButton
          className="studio-slot" data-more aria-expanded={finder} title={small ? t('studio.crate.more') : undefined}
          onClick={() => openOnly({ finderOpen: !finder })}
        >
          <span className="art"><Search className="h-7 w-7" aria-hidden /></span>
          <span className={small ? 'sr-only' : 'name'}>{t('studio.crate.more')}</span>
        </PlainButton>
      </div>
      <Tray />
    </div>
  )
}

export function MiniCrate({ size = 48 }: { size?: number }) {
  return (
    <div className="relative flex gap-1.5">
      {SLOTS().map((s) => <SlotButton key={s.key} slot={s} size={size} small />)}
      <Tray />
    </div>
  )
}

function SlotButton({ slot, size, small }: { slot: Slot; size: number; small: boolean }) {
  const editor = useEditor()
  const { ghost, handlers, dragged } = useCarry(slot.plant)
  const open = useStudio((s) => slot.tray != null && s.compartment === slot.tray)
  const held = useStudio((s) => slot.plant != null && s.plant?.size === slot.plant)
  const art = small ? size * 0.82 : size * 0.78
  return (
    <>
      <PlainButton
        className={clsx('studio-slot', slot.plant && 'touch-none')} data-small={small || undefined} title={small ? slot.label : undefined}
        aria-expanded={slot.tray ? open : undefined} aria-pressed={slot.plant ? held : undefined} style={{ '--slot': `${size}px` } as React.CSSProperties}
        {...handlers}
        onClick={() => { if (!dragged()) slot.take(editor) }}
      >
        <span className="art">{slot.art(art)}</span>
        <span className={small ? 'sr-only' : 'name'}>{slot.label}</span>
      </PlainButton>
      {ghost}
    </>
  )
}

/** Carrying a plant from the crate to the land: its watercolour under the finger, at its adult size on the map. */
function useCarry(plant: PlantInHand['size'] | undefined) {
  const { instance, map } = useEditor()
  const editor = useEditor()
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const from = useRef<{ x: number; y: number; id: number } | null>(null)
  const moved = useRef(false)
  const dragged = () => { const was = moved.current; moved.current = false; return was }
  if (!plant) return { ghost: null, handlers: {}, dragged }
  const canvas = () => instance.getCanvas().getBoundingClientRect()
  const latitude = map.center?.[1] ?? instance.getCenter().lat
  const metre = (512 * 2 ** instance.getZoom()) / (40075016.7 * Math.cos((latitude * Math.PI) / 180))
  const size = Math.max(36, UNNAMED[plant].spread * metre)
  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return
      moved.current = false
      from.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      const start = from.current
      if (!start || start.id !== e.pointerId) return
      if (!moved.current && Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG) return
      if (!moved.current) emptyHands(editor)
      moved.current = true
      setAt({ x: e.clientX, y: e.clientY })
    },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      const start = from.current
      from.current = null
      setAt(null)
      if (!start || !moved.current) return
      // Let go over the crate: put back.
      if (document.elementsFromPoint(e.clientX, e.clientY).some((el) => el.closest('.studio-crate, .studio-bench, .studio-card'))) return
      const box = canvas()
      const { lng, lat } = instance.unproject([e.clientX - box.left, e.clientY - box.top])
      editor.select(null)
      studioStore.set({ plant: { size: plant, at: [lng, lat] } })
    },
    onPointerCancel: () => { from.current = null; setAt(null) },
  }
  const ghost = at && createPortal(
    <span className="studio-ghost" style={{ left: at.x, top: at.y }}><Sprite name={plant === 'tree' ? 'pommier_fruit' : 'groseillier_fruit'} size={size} /></span>,
    document.body,
  )
  return { ghost, handlers, dragged }
}

/** A tray pulled out of the crate: the waters, or the corners to make. */
function Tray() {
  const editor = useEditor()
  const open = useStudio((s) => s.compartment)
  const box = useRef<HTMLDivElement>(null)
  // The tray is the next thing one looks at: the focus goes there, then back to its slot.
  useEffect(() => {
    if (!open) return
    const from = document.activeElement as HTMLElement | null
    const tray = box.current
    tray?.querySelector('button')?.focus({ preventScroll: true })
    return () => { if (!document.activeElement || document.activeElement === document.body) from?.focus({ preventScroll: true }) }
  }, [open])
  if (!open) return null
  return (
    <div ref={box} role="group" aria-label={open === 'water' ? t('studio.crate.water') : t('studio.crate.corner')} className="studio-card studio-tray pointer-events-auto" data-tray={open}>
      {(open === 'water' ? WATER : CORNER).map((kind) => (
        <PlainButton key={kind} className="studio-pick" onClick={() => takeElement(editor, kind)}>
          <img src={elementPicture(kind)} alt="" width={64} height={64} className="h-16 w-20 rounded-lg object-cover" />
          <span>{t(`editor.kinds.${kind}`)}</span>
        </PlainButton>
      ))}
    </div>
  )
}
