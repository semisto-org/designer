import type { Feature, FeatureCollection, Geometry, Position } from 'geojson'
import type { GeoJSONSource, MapMouseEvent, MapTouchEvent, Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { saveFeature } from '@/map/drawing/save'
import { useEditor } from '@/map/editor/EditorContext'
import { onMoveRequest, selectionMove, translateGeometry } from '@/map/selection/move'
import { turnShape, type Pixel, type TwoFingers } from '@/map/editor/touchGestures'
import { ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'

const SOURCE = 'selection-move'
const LAYERS = ['selection-move-fill', 'selection-move-line', 'selection-move-point'] as const
// The orange of a shape being edited (editor/draw.ts), so moving reads the same.
const COLOR = '#c97b3d'
const GRAB_PX = 8

/**
 * Several elements picked with Shift+click (or « Sélectionner plusieurs »):
 * a bar says how many, and « Déplacer ensemble » lets the person drag them
 * all at once. Each keeps its place relative to the others; nothing is
 * saved until « Enregistrer la position ».
 */
export default function SelectionOverlay() {
  const editor = useEditor()
  const { instance, selection, multiSelect, features } = editor
  const [moved, setMoved] = useState<Map<number, Geometry> | null>(null)
  const [saving, setSaving] = useState(false)
  const latest = useRef(editor)
  latest.current = editor
  // A move asked for one element (« Déplacer », a copy just made): done, the selection goes too.
  const solo = useRef(false)
  const pointer = useMediaQuery('(pointer: fine)')
  const active = selection.length > 0 || multiSelect
  const moving = moved != null

  // Escape cancels a move, or else lets go of the selection.
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || latest.current.drawing) return
      if (selectionMove.active) return setMoved(null)
      latest.current.setSelection([])
      latest.current.setMultiSelect(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  // « Déplacer » on a line or a surface: it becomes the selection, ready to drag.
  useEffect(() => onMoveRequest((geometries) => {
    solo.current = true
    latest.current.setSelection([...geometries.keys()])
    setMoved(new Map(geometries))
  }), [])

  // An element that left the selection (deleted, taken out) leaves the move too.
  useEffect(() => {
    if (!selection.length) setMoved(null)
  }, [selection.length])

  // Dragging: the orange copies follow the cursor; the map pans everywhere else.
  useEffect(() => {
    if (!moved) return
    selectionMove.active = true
    installPreview(instance, moved)
    let current = moved
    let drag: { from: Position; base: Map<number, Geometry> } | null = null
    let frame = 0
    const onMove = (e: MapMouseEvent | MapTouchEvent) => {
      if (!drag) return
      const { from, base } = drag
      const to = [e.lngLat.lng, e.lngLat.lat]
      current = new Map([...base].map(([id, g]) => [id, translateGeometry(g, from, to)]))
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => installPreview(instance, current))
    }
    const onUp = () => {
      if (!drag) return
      drag = null
      instance.getCanvas().style.cursor = ''
      setMoved(current)
    }
    const onDown = (e: MapMouseEvent | MapTouchEvent) => {
      if ('points' in e && e.points.length > 1) return
      const { x, y } = e.point
      const grabbed = instance.queryRenderedFeatures([[x - GRAB_PX, y - GRAB_PX], [x + GRAB_PX, y + GRAB_PX]], { layers: [...LAYERS] })
      if (!grabbed.length) return
      // Stops the map from panning for this gesture.
      e.preventDefault()
      drag = { from: [e.lngLat.lng, e.lngLat.lat], base: current }
      instance.getCanvas().style.cursor = 'grabbing'
    }
    // Two fingers on the orange copies turn them (and carry them), like a sheet
    // of paper, instead of turning the map (Chris on his iPad). Ours from the
    // second finger until the last one lifts: MapLibre sees none of it.
    const container = instance.getCanvasContainer()
    let twist: { ids: [number, number]; from: TwoFingers['from']; base: Map<number, Geometry> } | null = null
    let swallowing = false
    const at = (t: Touch): Pixel => {
      const box = container.getBoundingClientRect()
      return { x: t.clientX - box.left, y: t.clientY - box.top }
    }
    const onCopies = (p: Pixel) => instance.queryRenderedFeatures([[p.x - GRAB_PX * 3, p.y - GRAB_PX * 3], [p.x + GRAB_PX * 3, p.y + GRAB_PX * 3]], { layers: [...LAYERS] }).length > 0
    const swallow = (e: TouchEvent) => {
      e.stopPropagation()
      if (e.cancelable) e.preventDefault()
    }
    const onTouchStart = (e: TouchEvent) => {
      // A new gesture: whatever the last one left behind is over.
      if (e.touches.length === 1) { twist = null; swallowing = false }
      if (swallowing) return swallow(e)
      const fingers = Array.from(e.touches)
      if (fingers.length !== 2 || fingers.some((t) => (t as Touch & { touchType?: string }).touchType === 'stylus')) return
      const from = fingers.map(at) as [Pixel, Pixel]
      // Two fingers beside the copies still zoom and turn the map.
      if (!from.some(onCopies)) return
      drag = null
      twist = { ids: [fingers[0].identifier, fingers[1].identifier], from, base: current }
      swallowing = true
      swallow(e)
    }
    const onTouchMove = (e: TouchEvent) => {
      if (!swallowing) return
      swallow(e)
      if (!twist) return
      const ids = twist.ids
      const touches = ids.map((id) => Array.from(e.touches).find((t) => t.identifier === id))
      if (!touches[0] || !touches[1]) return
      const fingers = { from: twist.from, to: touches.map((t) => at(t as Touch)) as [Pixel, Pixel] }
      const project = (p: Position) => instance.project(p as [number, number])
      const unproject = (p: Pixel) => instance.unproject([p.x, p.y]).toArray()
      current = new Map([...twist.base].map(([id, g]) => [id, turnShape(g, fingers, project, unproject) as Geometry]))
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => installPreview(instance, current))
    }
    const onTouchEnd = (e: TouchEvent) => {
      if (!swallowing) return
      swallow(e)
      // A finger lifted: the turn stops there. Kept once both are off the glass
      // (nothing is saved before « Enregistrer la position »).
      twist = null
      if (e.touches.length > 0) return
      swallowing = false
      if (current !== moved) setMoved(current)
    }
    container.addEventListener('touchstart', onTouchStart, { capture: true, passive: false })
    container.addEventListener('touchmove', onTouchMove, { capture: true, passive: false })
    container.addEventListener('touchend', onTouchEnd, { capture: true, passive: false })
    container.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: false })

    instance.on('mousedown', onDown)
    instance.on('touchstart', onDown)
    instance.on('mousemove', onMove)
    instance.on('touchmove', onMove)
    instance.on('mouseup', onUp)
    instance.on('touchend', onUp)
    return () => {
      cancelAnimationFrame(frame)
      container.removeEventListener('touchstart', onTouchStart, { capture: true })
      container.removeEventListener('touchmove', onTouchMove, { capture: true })
      container.removeEventListener('touchend', onTouchEnd, { capture: true })
      container.removeEventListener('touchcancel', onTouchEnd, { capture: true })
      instance.off('mousedown', onDown)
      instance.off('touchstart', onDown)
      instance.off('mousemove', onMove)
      instance.off('touchmove', onMove)
      instance.off('mouseup', onUp)
      instance.off('touchend', onUp)
    }
  }, [instance, moved])

  // Leaving the move (saved, cancelled, editor closed) clears the copies.
  useEffect(() => {
    if (moving) return
    selectionMove.active = false
    removePreview(instance)
    if (solo.current) {
      solo.current = false
      latest.current.setSelection([])
    }
  }, [instance, moving])
  useEffect(() => () => {
    selectionMove.active = false
    removePreview(instance)
  }, [instance])

  if (!active || !editor.canEdit) return null

  const picked = features.filter((f) => selection.includes(f.properties.id))

  function startMove() {
    setMoved(new Map(picked.map((f) => [f.properties.id, f.geometry])))
  }

  async function save() {
    if (!moved) return
    const changed = picked.filter((f) => {
      const geometry = moved.get(f.properties.id)
      return geometry && JSON.stringify(geometry) !== JSON.stringify(f.geometry)
    })
    if (!changed.length) {
      setMoved(null)
      return editor.notify(t('selection.unmoved'))
    }
    setSaving(true)
    // One after the other: each save touches the map, whose version two saves at once would fight over.
    // One ⌘Z puts them all back.
    const count = await latest.current.undoGroup(t('undo.labels.move_all', { count: changed.length }), async () => {
      let saved = 0
      for (const f of changed) {
        if (await saveFeature(latest.current, f.properties.id, { geometry: moved.get(f.properties.id) })) saved += 1
      }
      return saved
    })
    setSaving(false)
    setMoved(null)
    // saveFeature already said why an element could not be saved.
    if (count) latest.current.notify(t('selection.moved', { count }))
  }

  function clear() {
    editor.setSelection([])
    editor.setMultiSelect(false)
  }

  const text = moving
    ? t(moved.size === 1 ? 'selection.move_hint_one' : 'selection.move_hint')
    : [
        selection.length ? t('selection.count', { count: selection.length }) : t('selection.empty'),
        t(multiSelect ? 'selection.tap_hint' : pointer ? 'selection.shift_hint' : 'selection.tap_hint'),
      ].join(' ')

  return (
    <ZoneCard id="selection" zone="top" priority={PRIORITY.activeTool} passThrough className="w-full md:w-[32rem]">
      <div className="editor-hint pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-loam-900/90 px-3 py-2 text-sm text-white shadow-lg" role="status">
        <span className="min-w-[14rem] flex-1">{text}</span>
        <div className="flex shrink-0 gap-2">
          {moving ? (
            <>
              <Button size="sm" variant="secondary" disabled={saving} onClick={() => void save()}>{t('selection.save')}</Button>
              <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" disabled={saving} onClick={() => setMoved(null)}>{t('selection.cancel')}</Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="secondary" disabled={!picked.length || editor.drawing} onClick={startMove}>{t('selection.move')}</Button>
              <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={clear}>{t('selection.clear')}</Button>
            </>
          )}
        </div>
      </div>
    </ZoneCard>
  )
}

function collection(geometries: Map<number, Geometry>): FeatureCollection {
  const features: Feature[] = [...geometries].map(([id, geometry]) => ({ type: 'Feature', id, geometry, properties: {} }))
  return { type: 'FeatureCollection', features }
}

// Installed idempotently: the first call adds the source and its layers, later ones only move the shapes.
function installPreview(map: MapLibreMap, geometries: Map<number, Geometry>) {
  const data = collection(geometries)
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined
  if (source) return source.setData(data)
  map.addSource(SOURCE, { type: 'geojson', data })
  map.addLayer({ id: 'selection-move-fill', type: 'fill', source: SOURCE, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': COLOR, 'fill-opacity': 0.25 } })
  map.addLayer({ id: 'selection-move-line', type: 'line', source: SOURCE, filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': COLOR, 'line-width': 3 } })
  map.addLayer({
    id: 'selection-move-point', type: 'circle', source: SOURCE, filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-color': COLOR, 'circle-radius': 7, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 },
  })
}

function removePreview(map: MapLibreMap) {
  // The map may already be gone when the editor closes.
  try {
    LAYERS.forEach((id) => map.getLayer(id) && map.removeLayer(id))
    if (map.getSource(SOURCE)) map.removeSource(SOURCE)
  } catch {}
}
