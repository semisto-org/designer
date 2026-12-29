import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { hitsIn } from '@/map/featurePick'
import { plantPeek } from '@/map/plants/peek'
import { farEnough, lassoBox, lassoPolygon, type Pixel } from '@/map/selection/lasso'
import { idsWithin, selectionMove } from '@/map/selection/move'

/**
 * « Lasso » (Eric, December 2026: a clump of trees to move): drawn freely
 * around elements with the mouse, a finger or the pencil, it adds every
 * element lying entirely inside to the selection, ready for « Déplacer
 * ensemble ». The map does not pan meanwhile; two fingers still zoom. The
 * tool stays on for another loop until « Terminer » or Escape.
 */
export function LassoTool({ onClose }: { onClose: () => void }) {
  const editor = useEditor()
  const map = editor.instance
  const latest = useRef(editor)
  latest.current = editor
  const [path, setPath] = useState<Pixel[]>([])

  useEffect(() => {
    const container = map.getCanvasContainer()
    const panWas = map.dragPan.isEnabled()
    map.dragPan.disable()
    map.getCanvas().style.cursor = 'crosshair'
    let points: Pixel[] | null = null
    let pointerId: number | null = null
    let touches = 0
    const at = (e: PointerEvent): Pixel => {
      const rect = map.getCanvas().getBoundingClientRect()
      return { x: e.clientX - rect.left, y: e.clientY - rect.top }
    }
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'touch') touches++
      // A second finger: the person zooms, the lasso lets go.
      if (touches > 1) { points = null; pointerId = null; setPath([]); return }
      if (e.button !== 0 || selectionMove.active) return
      pointerId = e.pointerId
      points = [at(e)]
      setPath(points)
    }
    const move = (e: PointerEvent) => {
      if (!points || e.pointerId !== pointerId) return
      const next = at(e)
      if (!farEnough(points, next)) return
      points = [...points, next]
      setPath(points)
    }
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'touch') touches = Math.max(0, touches - 1)
      if (!points || e.pointerId !== pointerId) return
      const drawn = points
      points = null
      pointerId = null
      setPath([])
      const shape = lassoPolygon(drawn, (p) => map.unproject([p.x, p.y]).toArray())
      if (!shape) return
      const [from, to] = lassoBox(drawn)
      const editor = latest.current
      const ids = idsWithin(editor.features, hitsIn(map, from, to), shape)
      if (!ids.length) return editor.notify(t('selection.lasso.none'))
      plantPeek.close()
      const already = editor.selectedId
      const base = editor.selection.length || already == null ? editor.selection : [already]
      editor.setSelection([...new Set([...base, ...ids])])
      editor.setMultiSelect(true)
      editor.select(null)
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    container.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('keydown', key)
    return () => {
      container.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('keydown', key)
      map.getCanvas().style.cursor = ''
      if (panWas) map.dragPan.enable()
    }
  }, [map, onClose])

  return (
    <>
      <div className="editor-hint pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-loam-900/90 px-3 py-2 text-sm text-white shadow-lg" role="status">
        <span className="min-w-[14rem] flex-1">{t('selection.lasso.hint')}</span>
        <Button size="sm" variant="secondary" onClick={onClose}>{t('selection.lasso.done')}</Button>
      </div>
      {path.length > 1 && createPortal(
        <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full" aria-hidden>
          <polygon
            points={path.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="rgb(201 123 61 / 0.12)"
            stroke="rgb(201 123 61)"
            strokeWidth={2}
            strokeDasharray="6 4"
            strokeLinejoin="round"
          />
        </svg>,
        map.getContainer(),
      )}
    </>
  )
}
