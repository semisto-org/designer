import { t } from '@/lib/i18n'
import type { Editor } from '@/map/editor/EditorContext'
import { besideGeometry, duplicateInput, placesByClick } from '@/map/editor/duplicate'
import { featureName } from '@/map/earthworks/model'
import { requestMove } from '@/map/selection/move'
import type { MapFeature } from '@/types'

/**
 * Clémence's test (October 2026): thirty oaks already on the land should not
 * mean typing the same sheet thirty times. A tree is copied where each click
 * lands, until Échap; a line or a surface lands beside the original. Used by
 * the inspector and by the card of a clicked plant (Michael, December 2026:
 * a pollarded Toona to copy without opening its whole sheet).
 */
export async function duplicateFeature(editor: Editor, feature: MapFeature): Promise<void> {
  try {
    if (!placesByClick(feature)) {
      const copy = await editor.createFeature(duplicateInput(feature, besideGeometry(feature.geometry)))
      editor.select(copy.properties.id)
      // Eric (November 2026): the copy follows the hand at once, whole, not point by point.
      requestMove(new Map([[copy.properties.id, copy.geometry]]))
      editor.notify(t('selection.duplicate.beside'))
      return
    }
    editor.notify(t('selection.duplicate.placing', { name: featureName(feature) }))
    let count = 0
    for (;;) {
      const at = await editor.draw('point')
      if (!at) break
      await editor.createFeature(duplicateInput(feature, at))
      count += 1
    }
    if (count > 0) editor.notify(t('selection.duplicate.placed', { count }))
  } catch (e) {
    editor.notify((e as Error).message, 'error')
  }
}
