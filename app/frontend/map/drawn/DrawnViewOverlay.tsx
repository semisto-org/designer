import { useEffect, useState } from 'react'
import { useEditor } from '@/map/editor/EditorContext'
import { usePresentation } from '@/map/presentation/store'
import { applyDrawnView } from './apply'
import { loadContours, type Contours } from './contourLayer'
import { useStudioLevel } from '@/map/studio/store'
import { drawnViewOn } from './rules'
import { initDrawnView, useDrawnViewChoice } from './store'

/** Whether the editor shows the drawn view right now. */
export function useDrawnView(): boolean {
  const { mode, map, features } = useEditor()
  const presenting = usePresentation((s) => s.presenting)
  // Until this map's own choice is read, nothing: a viewer who turned the
  // paper off never sees it flash. An empty map has nothing to draw yet.
  const simple = useStudioLevel() === 'simple'
  const enabled = useDrawnViewChoice((s) => s.mapId === map.id && s.enabled)
  // The simple studio keeps the land in its own colours: the plan is painted on it (map/studio/Garden).
  if (simple && !presenting) return false
  return features.length > 0 && drawnViewOn(mode, enabled, presenting)
}

/**
 * Always mounted in the editor. While one designs (« Projet »), the land
 * becomes a designer's base plan: paper over the photo at the share the
 * person chose, what is there in ink and grey washes, the project solid.
 * Applied again after any change of style or of an overlay's layers.
 */
export default function DrawnViewOverlay() {
  const editor = useEditor()
  useEffect(() => initDrawnView(editor.map.id), [editor.map.id])
  const paper = useDrawnView()
  const presenting = usePresentation((s) => s.presenting)
  // In the simple studio the plan takes its paints (water, paths, buildings), the land keeps its photo.
  const painted = useStudioLevel() === 'simple' && !presenting
  const on = paper || painted
  const photo = useDrawnViewChoice((s) => s.photo)
  // The contour lines of the map's own relief, once the drawn view is first shown.
  const [contours, setContours] = useState<Contours | null>(null)
  useEffect(() => {
    setContours(null)
    if (!paper) return
    let live = true
    void loadContours(editor.map.id).then((data) => { if (live) setContours(data) })
    return () => { live = false }
  }, [paper, editor.map.id])

  useEffect(() => {
    const map = editor.instance
    const apply = () => {
      try {
        applyDrawnView(map, on, photo, contours, paper)
        return true
      } catch {
        return false // style not ready yet: its `styledata` brings us back
      }
    }
    const listener = on ? apply : () => { if (apply()) map.off('styledata', listener) }
    if (apply() && !on) return
    map.on('styledata', listener)
    return () => {
      map.off('styledata', listener)
    }
  }, [editor.instance, on, paper, photo, contours])

  return null
}
