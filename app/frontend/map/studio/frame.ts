import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { useEditor } from '@/map/editor/EditorContext'
import { framing } from './interface'

type Box = [number, number, number, number]
/** Under this width the sky takes a line of its own (map/studio/Studio). */
const SKY_BELOW = 900
/** The parcel is as the page framed it: nobody moved the map since. */
let framed = false

/** Frames the parcel in what the sky, the hands and an open sheet leave free. */
export function frameParcel(map: MapLibreMap, bbox: Box, duration: number) {
  const container = map.getContainer()
  const { clientWidth: width, clientHeight: height } = container
  const px = (element: Element, name: string) => parseFloat(getComputedStyle(element).getPropertyValue(name)) || 0
  const foot = px(document.documentElement, '--studio-foot') || 170
  const padding = framing({ width, height, left: px(container, '--zone-left'), right: 0, foot, skyBelow: width < SKY_BELOW })
  framed = true
  map.fitBounds(bbox, { padding, maxZoom: 19, duration })
}

/**
 * The parcel framed on arrival, then again when the page changes around it
 * (a sheet on the left, a turned tablet, the other level), as long as nobody
 * moved the map. Not for a card on the right: it answers a click on the land,
 * which must not slip away from under the hand.
 */
export function useFraming(page: { left: number; width: number; level: string; keep: boolean }) {
  const { instance, map, drawing } = useEditor()
  const bbox = map.bbox as Box | null
  const first = useRef(true)
  useEffect(() => {
    if (page.keep) framed = false
    const moved = (event: { originalEvent?: unknown }) => { if (event.originalEvent) framed = false }
    instance.on('movestart', moved)
    return () => void instance.off('movestart', moved)
  }, [instance]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!bbox || !page.width || drawing) return
    if (first.current ? page.keep : !framed) return void (first.current = false)
    const duration = first.current ? 0 : 450
    // The foot of the page is measured first.
    const timer = window.setTimeout(() => { first.current = false; frameParcel(instance, bbox, duration) }, first.current ? 0 : 60)
    return () => window.clearTimeout(timer)
  }, [instance, page.left, page.width, page.level]) // eslint-disable-line react-hooks/exhaustive-deps
}
