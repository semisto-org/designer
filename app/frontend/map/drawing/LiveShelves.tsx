import { usePage } from '@inertiajs/react'
import { t } from '@/lib/i18n'
import { addedCount, useMapActivity } from '@/lib/mapActivity'
import { useEditor } from '@/map/editor/EditorContext'
import { sketchLayers } from '@/map/ink/sketchLayers'
import { photoActions } from '@/map/photos/store'
import { scheduleReload } from '@/map/plants/store'
import type { SharedProps } from '@/types'

/**
 * In the map editor, the shelves around the map follow what the others do:
 * a photo taken on the land shows on the map and in the « Photos » panel,
 * a species added to the palette in its panel, without reloading.
 */
export default function LiveShelves() {
  const editor = useEditor()
  const mapId = editor.map.id
  const userId = usePage<SharedProps>().props.currentUser?.id
  useMapActivity(mapId, 'photos', userId, (batch) => {
    void photoActions.refresh(mapId)
    const added = addedCount(batch, 'map_photo')
    if (added > 0) editor.notify(t('live.shelves.photos_added', { count: added }))
  })
  useMapActivity(mapId, 'palette', userId, () => scheduleReload(mapId, 0))
  // A sheet of ink named, faded or taken away by someone else.
  useMapActivity(mapId, 'sketches', userId, () => void sketchLayers.load(mapId))
  return null
}
