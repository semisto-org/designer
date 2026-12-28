import clsx from 'clsx'
import { Check, ChevronDown, Drone, Image, Layers, Map as MapIcon, PencilLine, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { RowButton } from '@/components/ui/RowButton'
import { useAerialViews } from '@/drone/AerialViewsOverlay'
import { formatCaptureDate } from '@/drone/format'
import { aerialStore, useAerialState } from '@/drone/store'
import { t } from '@/lib/i18n'
import { defaultPhoto, isPhoto } from '@/map/data/photoArchive'
import { layerStore, useLayerState } from '@/map/data/store'
import { useEditor } from '@/map/editor/EditorContext'
import { backdropOf, PHOTO_MAX } from './rules'
import { setDrawnViewEnabled, setDrawnViewPhoto, useDrawnViewChoice } from './store'

/** Under this opacity a drone view picked here would hardly show: it comes back whole. */
const FAINT = 0.3

/**
 * Beside « Existant | Projet », only in « Projet »: what lies under the
 * plan. The drawn paper (with how much of the photo shows through it), one
 * of the map's drone views, or the aerial photo, each by its name; the
 * button says which one is there. The same choice as « Couches », within
 * reach while designing.
 */
export function DrawnViewControl({ className, popoverUp = false }: { className?: string; popoverUp?: boolean }) {
  const { mode, features, regionLayers, openPanel } = useEditor()
  const views = useAerialViews()
  const aerial = useAerialState()
  const { base: baseKey } = useLayerState()
  const enabled = useDrawnViewChoice((s) => s.enabled)
  const photo = useDrawnViewChoice((s) => s.photo)
  const [open, setOpen] = useState(false)
  const sliderId = useId()
  const box = useRef<HTMLDivElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  // The pop-over is laid on the page itself, above every card of the map's
  // foot (the margin, the legend), right under or over the button.
  const [place, setPlace] = useState<{ right: number; top?: number; bottom?: number } | null>(null)
  useLayoutEffect(() => {
    const anchor = box.current
    if (!open || !anchor) return setPlace(null)
    const measure = () => {
      const rect = anchor.getBoundingClientRect()
      if (rect.width === 0) return setOpen(false) // the strip folded the button away
      const right = Math.max(8, window.innerWidth - rect.right)
      setPlace(popoverUp ? { right, bottom: window.innerHeight - rect.top + 8 } : { right, top: rect.bottom + 8 })
    }
    measure()
    // A rotated phone, a strip that grows or shrinks: the pop-over follows its button.
    window.addEventListener('resize', measure)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(document.body)
    observer?.observe(anchor)
    return () => {
      window.removeEventListener('resize', measure)
      observer?.disconnect()
    }
  }, [open, popoverUp])

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent | KeyboardEvent) => {
      const target = event.target as Node
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(target) && !pop.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  if (mode !== 'project') return null

  // An empty map has nothing to draw yet: no paper there (useDrawnView).
  const drawable = features.length > 0
  const backdrop = backdropOf(enabled && drawable, views.some((v) => v.id === aerial.viewId) ? aerial.viewId : null)
  const base = regionLayers.find((l) => l.key === baseKey) ?? null
  // The base map offered here is a photo when the region has one; a street plan chosen in « Couches » keeps its name.
  const onPhoto = base != null && isPhoto(base)
  const photoLayer = onPhoto ? base : defaultPhoto(regionLayers)
  const baseName = onPhoto ? t('map_data.photos.button') : base?.name ?? t('map_data.photos.button')
  const CurrentIcon = backdrop.kind === 'paper' ? PencilLine : backdrop.kind === 'drone' ? Drone : onPhoto ? Image : MapIcon
  const currentName = backdrop.kind === 'paper' ? t('drawn_view.paper_short') : backdrop.kind === 'drone' ? t('drawn_view.drone_short') : baseName

  const showDrone = (viewId: number) => {
    if (aerialStore.get().opacity < FAINT) aerialStore.setOpacity(1)
    aerialStore.select(viewId)
    setDrawnViewEnabled(false)
  }
  const showBase = (key: string | null) => {
    if (key && key !== baseKey) layerStore.setBase(key)
    aerialStore.select(null)
    setDrawnViewEnabled(false)
  }

  return (
    <div ref={box} className={clsx('shrink-0', className)}>
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t('drawn_view.button', { name: currentName })}
        title={t('drawn_view.button', { name: currentName })}
        onClick={() => setOpen(!open)}
        className="min-h-9 bg-loam-50 px-2.5! ring-1 ring-loam-200"
      >
        <CurrentIcon className="h-4 w-4 shrink-0" aria-hidden />
        <span className={clsx('max-w-32 truncate', !popoverUp && 'hidden xl:inline')}>{currentName}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
      </Button>
      {open && place && createPortal(
        <div ref={pop} style={place} role="dialog" aria-label={t('drawn_view.title')} className="fixed z-50 w-72 max-w-[calc(100vw-16px)] rounded-2xl bg-white p-2 shadow-lg ring-1 ring-loam-900/10">
          <p className="px-2 pb-1 pt-1.5 text-sm font-medium text-loam-600">{t('drawn_view.title')}</p>
          <div role="radiogroup" aria-label={t('drawn_view.title')} className="max-h-[50vh] overflow-y-auto">
            {drawable && <Option icon={PencilLine} checked={backdrop.kind === 'paper'} onSelect={() => setDrawnViewEnabled(true)} label={t('drawn_view.paper')} />}
            {backdrop.kind === 'paper' && (
              <div className="mb-1 ml-9 mr-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor={sliderId} className="text-sm text-loam-700">{t('drawn_view.photo')}</label>
                  <span className="text-sm tabular-nums text-loam-600">{Math.round(photo * 100)} %</span>
                </div>
                <input
                  id={sliderId}
                  type="range"
                  min={0}
                  max={PHOTO_MAX}
                  step={0.05}
                  value={photo}
                  aria-valuetext={t('drawn_view.photo_value', { percent: Math.round(photo * 100) })}
                  onChange={(event) => setDrawnViewPhoto(Number(event.target.value))}
                  className="mt-1 w-full accent-prune-600"
                />
              </div>
            )}
            {views.map((view) => (
              <Option
                key={view.id}
                icon={Drone}
                checked={backdrop.kind === 'drone' && backdrop.viewId === view.id}
                onSelect={() => showDrone(view.id)}
                label={view.name}
                detail={formatCaptureDate(view.capturedOn)}
              />
            ))}
            {photoLayer && (
              <Option icon={Image} checked={backdrop.kind === 'base' && onPhoto} onSelect={() => showBase(photoLayer.key)} label={t('map_data.photos.button')} />
            )}
            {base && !onPhoto && (
              <Option icon={MapIcon} checked={backdrop.kind === 'base'} onSelect={() => showBase(null)} label={base.name} />
            )}
          </div>
          <Button variant="ghost" size="sm" className="mt-1 w-full justify-start! px-2!" onClick={() => { setOpen(false); openPanel('layers') }}>
            <Layers className="h-4 w-4" aria-hidden />
            {t('drawn_view.all_layers')}
          </Button>
        </div>,
        document.body,
      )}
    </div>
  )
}

function Option({ icon: Icon, checked, onSelect, label, detail }: { icon: LucideIcon; checked: boolean; onSelect: () => void; label: string; detail?: string }) {
  return (
    <RowButton role="radio" aria-checked={checked} onClick={onSelect} className={clsx('min-h-11 items-center! px-2 py-1.5 text-sm', checked ? 'font-medium text-prune-800' : 'text-loam-800')}>
      <Icon className={clsx('h-4 w-4 shrink-0', checked ? 'text-prune-600' : 'text-loam-500')} aria-hidden />
      <span className="min-w-0 flex-1 leading-tight">
        {label}
        {detail && <span className="block font-normal text-loam-600">{detail}</span>}
      </span>
      {checked && <Check className="h-4 w-4 shrink-0 text-prune-600" aria-hidden />}
    </RowButton>
  )
}
