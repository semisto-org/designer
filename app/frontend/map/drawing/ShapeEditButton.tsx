import type { MapMouseEvent } from 'maplibre-gl'
import { Move, PenLine, Scissors, Spline } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { startShapeEdit } from '@/map/drawing/store'
import { storedProperties } from '@/map/drawing/catalog'
import { saveFeature } from '@/map/drawing/save'
import { splitLine } from '@/map/drawing/split'
import { requestMove } from '@/map/selection/move'
import type { FeatureLayer, MapFeature } from '@/types'

const EDITABLE_GEOMETRIES = ['Point', 'LineString', 'Polygon']

/**
 * « Déplacer » for a point, « Modifier la forme » for a line or a surface
 * (M, see moveShortcut.ts), which also gets its own « Déplacer » to drag it
 * whole, and for a line « Continuer le tracé », which draws on from its end
 * (a fence finished too early); nothing for viewers.
 */
export default function ShapeEditButton({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  // Off the map (a plant's sheet opened from the « Palette végétale »), there is nothing to drag on.
  if (!editor.canEdit || !editor.instance || !EDITABLE_GEOMETRIES.includes(feature.geometry.type)) return null
  const point = feature.geometry.type === 'Point'
  const Icon = point ? Move : Spline
  const edit = (
    <Button variant="secondary" size="sm" className="w-full" disabled={editor.drawing} title={t(point ? 'drawing.edit.move_title' : 'drawing.edit.start_title')}
      onClick={() => startShapeEdit(feature.properties.id)}>
      <Icon className="h-4 w-4" />
      {t(point ? 'drawing.edit.move' : 'drawing.edit.start')}
      <ShortcutKey />
    </Button>
  )
  if (point) return edit
  const move = (
    <Button variant="secondary" size="sm" className="w-full" disabled={editor.drawing} title={t('drawing.edit.move_whole_title')}
      onClick={() => requestMove(new Map([[feature.properties.id, feature.geometry]]))}>
      <Move className="h-4 w-4" />
      {t('drawing.edit.move')}
    </Button>
  )
  if (feature.geometry.type !== 'LineString') {
    return (
      <div className="flex flex-col gap-2">
        {move}
        {edit}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {move}
      {edit}
      <Button variant="secondary" size="sm" className="w-full" disabled={editor.drawing} title={t('drawing.edit.extend_title')}
        onClick={() => startShapeEdit(feature.properties.id, 'inspector', 'extend')}>
        <PenLine className="h-4 w-4" />
        {t('drawing.edit.extend')}
      </Button>
      <CutLineButton feature={feature} />
    </div>
  )
}

/**
 * « Couper la ligne »: the next click on the map cuts the line in two at
 * the nearest point of it (map/drawing/split). The first part keeps the
 * element it leaves, the second the one it reaches; both keep everything
 * else. Cut twice and delete the middle to leave a gap (a swale across a
 * car park, a hedge with a gate).
 */
function CutLineButton({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const map = editor.instance
  const [cutting, setCutting] = useState(false)

  useEffect(() => {
    if (!cutting || !map) return
    const canvas = map.getCanvas()
    const cursor = canvas.style.cursor
    canvas.style.cursor = 'crosshair'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setCutting(false)
    const onClick = (event: MapMouseEvent) => {
      setCutting(false)
      void cut([event.lngLat.lng, event.lngLat.lat])
    }
    map.once('click', onClick)
    window.addEventListener('keydown', onKey)
    return () => {
      canvas.style.cursor = cursor
      map.off('click', onClick)
      window.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cutting, map])

  async function cut(at: number[]) {
    if (feature.geometry.type !== 'LineString') return
    const parts = splitLine(feature.geometry, at)
    if (!parts) {
      editor.notify(t('drawing.edit.cut_too_short'), 'error')
      return
    }
    const stored = storedProperties(feature)
    const first = { ...stored }
    const second = { ...stored }
    // The water still leaves from the first part's start and reaches the second part's end.
    if ('to_id' in stored) first.to_id = null
    if ('from_id' in stored) second.from_id = null
    const saved = await saveFeature(editor, feature.properties.id, { geometry: parts[0], properties: first })
    if (!saved) return
    try {
      await editor.createFeature({
        layer: feature.properties.layer as FeatureLayer, kind: feature.properties.kind, geometry: parts[1],
        name: feature.properties.name ?? null, notes: feature.properties.notes ?? null,
        properties: second, style: feature.properties.style ?? undefined,
        status: feature.properties.status === 'draft' ? 'draft' : 'active',
        variant_id: feature.properties.variant_id ?? null,
      })
      editor.notify(t('drawing.edit.cut_done'))
    } catch (error) {
      editor.notify((error as Error).message, 'error')
    }
  }

  return (
    <>
      <Button variant={cutting ? 'primary' : 'secondary'} size="sm" className="w-full" disabled={editor.drawing}
        aria-pressed={cutting} title={t('drawing.edit.cut_title')} onClick={() => setCutting((on) => !on)}>
        <Scissors className="h-4 w-4" />
        {t('drawing.edit.cut')}
      </Button>
      {cutting && <p className="text-sm text-loam-500">{t('drawing.edit.cut_hint')}</p>}
    </>
  )
}

/** The key that does the same, for keyboards only (hidden on touch screens). */
export function ShortcutKey() {
  return (
    <kbd aria-hidden className="hidden rounded-md border border-current/20 px-1.5 font-sans text-sm leading-5 opacity-70 [@media(pointer:fine)]:inline">M</kbd>
  )
}
