import { bbox as turfBbox } from '@turf/turf'
import type { FeatureCollection } from 'geojson'
import { Focus as FocusIcon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { syncGlobalState } from '@/map/layers/globalState'
import { ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'
import { DIM_OPACITY, FOCUS_DIM_STATE, FOCUS_IDS_STATE, ISOLATE_OPACITY, wrapFocusLayers } from '@/map/focus/paint'
import { idsInside } from '@/map/focus/isolate'
import { focusStore, useFocus } from '@/map/focus/store'

/**
 * Puts a few elements forward on the map (map/focus): the rest fades to
 * half (« Les montrer sur la carte ») or to a ghost (« Isoler »), the map
 * frames what is kept, and a bar says what is shown with « Tout
 * réafficher » (or Escape). Leaving the map lets the focus go.
 */
export default function FocusOverlay() {
  const editor = useEditor()
  const map = editor.instance
  const focus = useFocus()
  const latest = useRef(editor)
  latest.current = editor

  useEffect(() => () => focusStore.clear(), [editor.map.id])

  // The paint learns the factor only while something is put forward: nothing changes on a map where no one uses it.
  useEffect(() => {
    if (!focus) return
    const wrap = () => { wrapFocusLayers(map) }
    wrap()
    map.on('styledata', wrap)
    return () => { map.off('styledata', wrap) }
  }, [map, focus != null]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const cancelIds = syncGlobalState(map, FOCUS_IDS_STATE, focus ? focus.ids : null)
    const cancelDim = syncGlobalState(map, FOCUS_DIM_STATE, focus?.strength === 'isolate' ? ISOLATE_OPACITY : DIM_OPACITY)
    return () => { cancelIds(); cancelDim() }
  }, [map, focus])

  // A new focus frames what it keeps.
  useEffect(() => {
    if (!focus || focus.reframe === false) return
    const kept = new Set(focus.ids)
    const features = latest.current.features.filter((f) => kept.has(f.properties.id))
    if (!features.length) return
    const [minX, minY, maxX, maxY] = turfBbox({ type: 'FeatureCollection', features } as FeatureCollection)
    map.fitBounds([[minX, minY], [maxX, maxY]], { padding: 96, maxZoom: 20, duration: 700 })
    if (focus.anchorId != null) latest.current.select(focus.anchorId)
  }, [map, focus])

  // An element deleted meanwhile leaves the focus; the last one gone ends it.
  // An isolated bed keeps what one plants in it, and lets go of what one moves out.
  useEffect(() => {
    if (!focus) return
    const anchor = focus.strength === 'isolate' && focus.anchorId != null ? editor.features.find((f) => f.properties.id === focus.anchorId) : null
    if (focus.strength === 'isolate' && focus.anchorId != null && !anchor) return focusStore.set(null)
    const present = new Set(editor.features.map((f) => f.properties.id))
    const ids = anchor ? idsInside(editor.features, anchor) : focus.ids.filter((id) => present.has(id))
    if (ids.length !== focus.ids.length || ids.some((id, i) => id !== focus.ids[i])) focusStore.set(ids.length ? { ...focus, ids, reframe: false } : null)
  }, [editor.features, focus])

  useEffect(() => {
    if (!focus) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || latest.current.drawing) return
      // Escape lets go of a selection first, then of the focus.
      if (latest.current.selectedId != null || latest.current.selection.length) return
      focusStore.clear()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focus])

  if (!focus) return null
  return (
    <ZoneCard id="focus" zone="top" priority={PRIORITY.notice} passThrough className="w-full md:w-[30rem]">
      <div className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-white px-3 py-2 text-sm text-loam-800 shadow-lg ring-1 ring-loam-900/10" role="status">
        <FocusIcon className="h-4 w-4 shrink-0 text-humus-600" aria-hidden />
        <span className="min-w-[12rem] flex-1">
          <span className="font-medium text-loam-900">{focus.label}</span>
          {' · '}
          {focus.strength === 'dim'
            ? t('focus.dimmed', { count: focus.ids.length })
            : focus.ids.length > 1 ? t('focus.isolated', { count: focus.ids.length - 1 }) : t('focus.isolated_alone')}
        </span>
        <Button size="sm" variant="secondary" onClick={() => focusStore.clear()}>{t('focus.clear')}</Button>
      </div>
    </ZoneCard>
  )
}
