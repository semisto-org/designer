import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { useEditor } from '@/map/editor/EditorContext'
import { useLayerState } from '@/map/data/store'
import { COVERING_OPACITY, pastPhotoLimit, photoMaxZoom, sharperFloorAt } from '@/map/data/photoLimit'
import { usePlanImages } from '@/map/plan_images/store'
import { useAerialState } from '@/drone/store'
import { t } from '@/lib/i18n'
import { ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'

const DISMISSED = 'designer.editor.photo-limit-dismissed'

/**
 * Zoomed in past what the aerial photo holds, the map turns blurry and it
 * looks like a fault (Clémence's test, October 2026). Say why, and point
 * to what sees further: the place itself, or a drone view. Silent where a
 * drone view or a « Fond de plan » already shows the place sharper.
 */
export default function PhotoLimitOverlay() {
  const { instance, regionLayers, canEdit, openPanel } = useEditor()
  const { base } = useLayerState()
  const maxZoom = photoMaxZoom(regionLayers, base)
  const { images } = usePlanImages()
  const aerial = useAerialState()
  const [view, setView] = useState(() => ({ zoom: instance.getZoom(), center: instance.getCenter().toArray() as [number, number] }))
  const [dismissed, setDismissed] = useState(() => {
    try { return window.sessionStorage.getItem(DISMISSED) === '1' } catch { return false }
  })

  useEffect(() => {
    const onMove = () => setView({ zoom: instance.getZoom(), center: instance.getCenter().toArray() as [number, number] })
    instance.on('moveend', onMove)
    return () => { instance.off('moveend', onMove) }
  }, [instance])

  if (dismissed || !pastPhotoLimit(view.zoom, maxZoom)) return null
  if (sharperFloorAt(view.center, aerial.viewId != null && aerial.opacity >= COVERING_OPACITY, images)) return null

  const dismiss = () => {
    setDismissed(true)
    try { window.sessionStorage.setItem(DISMISSED, '1') } catch { /* private mode: only for this view */ }
  }

  return (
    <ZoneCard id="photo-limit" zone="top" priority={PRIORITY.notice} passThrough className="w-full md:w-[28rem]">
      <div role="status" className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-loam-900/10 bg-white/95 p-3.5 shadow-lg backdrop-blur">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="font-serif text-lg leading-snug text-loam-900">{t('map_data.photo_limit.title')}</p>
          <p className="text-sm text-loam-600">{t(canEdit ? 'map_data.photo_limit.body' : 'map_data.photo_limit.body_reader')}</p>
          {canEdit && (
            <Button variant="ghost" size="sm" className="-ml-2" onClick={() => openPanel('layers')}>
              {t('map_data.photo_limit.drone')}
            </Button>
          )}
        </div>
        <IconButton label={t('map_data.photo_limit.dismiss')} size="sm" onClick={dismiss}>
          <X className="h-4 w-4" aria-hidden />
        </IconButton>
      </div>
    </ZoneCard>
  )
}
