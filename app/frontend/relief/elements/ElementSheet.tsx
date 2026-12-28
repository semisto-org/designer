// The editor's own sheet of an element (Inspector and its sections), beside
// the 3D view: every property, its photos, its tasks, its water, exactly as
// on the map. What it changes shows in 3D at once.

import { Copy, Layers2, Map as MapIcon, Move, Spline } from 'lucide-react'
import { router } from '@inertiajs/react'
import { useEffect, useMemo } from 'react'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { t } from '@/lib/i18n'
import { elementFor } from '@/map/drawing/catalog'
import { useEditor } from '@/map/editor/EditorContext'
import { Inspector } from '@/map/editor/Inspector'
import { PhotoHostContext, type PhotoHost } from '@/map/photos/host'
import { PhotoLightbox } from '@/map/photos/PhotoLightbox'
import { photoActions } from '@/map/photos/store'
import type { BuildingPick } from '@/relief/controller'
import { MeasuredRoof } from '@/relief/RoofCard'
import { shapeOf } from '@/relief/shapeTool'
import type { MapFeature } from '@/types'

export function ElementSheet({ feature, now, building, onGround, onMove, onReshape, onAnother }: {
  feature: MapFeature
  /** The size of the plant clicked, at the year shown. */
  now?: string
  /** A building as the 3D shows it: its roof may be the one its region measured. */
  building: BuildingPick | null
  /** What the ground is like under a surface, null elsewhere. */
  onGround: (() => void) | null
  onMove: () => void
  onReshape: () => void
  /** Place one more of the same, null when it is not a library element one can place. */
  onAnother: (() => void) | null
}) {
  const { map, canEdit } = useEditor()
  useEffect(() => { void photoActions.load(map.id) }, [map.id])
  const host: PhotoHost = useMemo(() => ({
    mapId: map.id, canEdit,
    notify: (message, tone) => toast(message, { tone }),
    locate: (photo) => router.visit(`/maps/${map.id}?photo=${photo.id}`),
    place: (photo) => router.visit(`/maps/${map.id}?place=${photo.id}`),
  }), [map.id, canEdit])
  const shape = shapeOf(feature.geometry)
  return (
    <PhotoHostContext.Provider value={host}>
      <Inspector
        feature={feature}
        frame="page"
        lead={(
          <div className="space-y-3">
          {now && <p className="text-sm text-loam-700">{now}</p>}
          <div className="flex flex-wrap gap-2">
            {canEdit && shape && (
              <Button size="sm" variant="secondary" onClick={onMove}><Move className="h-4 w-4" aria-hidden />{t('relief.elements.move')}</Button>
            )}
            {canEdit && shape && shape !== 'point' && (
              <Button size="sm" variant="secondary" onClick={onReshape}><Spline className="h-4 w-4" aria-hidden />{t('relief.elements.reshape')}</Button>
            )}
            {canEdit && onAnother && elementFor(feature.properties.kind)?.pickable && (
              <Button size="sm" variant="secondary" onClick={onAnother}><Copy className="h-4 w-4" aria-hidden />{t('relief.elements.another')}</Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => router.visit(`/maps/${map.id}?feature=${feature.properties.id}`)}>
              <MapIcon className="h-4 w-4" aria-hidden />{t('relief.elements.on_map')}
            </Button>
            {onGround && (
              <Button size="sm" variant="ghost" onClick={onGround}><Layers2 className="h-4 w-4" aria-hidden />{t('relief.elements.ground')}</Button>
            )}
          </div>
          {building && <MeasuredRoof feature={feature} pick={building} />}
          </div>
        )}
      />
      <PhotoLightbox />
    </PhotoHostContext.Provider>
  )
}
