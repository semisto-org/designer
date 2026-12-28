import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { DETAIL_LAYER, DetailLayer } from '@/territories/maquette/detailLayer'
import { stretchAt } from '@/territories/modelView'
import { ASKED_LAYERS, brighten, layPlan, workOf, type Look } from '@/territories/plan/layers'
import { tagOf } from '@/territories/plan/words'
import type { BBox } from '@/types'
import type { DetailedModel, PlanKind, PlanSpot, StormWorks } from '@/types/territories'
import { fetchDrawing, type PlanDrawing } from './drawing'
import { labelOnly, layLabels } from './labels'

const PLANTS = 'plan-plants'
const NOWHERE: { lng: number; lat: number }[] = []

/**
 * The works of a plan on the maquette, the same for the plan, its story and
 * the rain on it: the washes, the dams in relief, the ponds, the tags.
 * `only`: the kinds that stand out (none: the land alone); `pinned`: the places that carry a pin of their own;
 * `valley`: the small valley whose works alone are named.
 */
export function useWorks(map: MapLibreMap | null, plan: StormWorks | undefined, { detail, look, only = null, pinned = NOWHERE, valley = null }: { detail: DetailedModel; look: Look; only?: PlanKind[] | null; pinned?: { lng: number; lat: number }[]; valley?: number | null }) {
  const [drawing, setDrawing] = useState<PlanDrawing | null>(null)
  const address = plan?.drawing
  const attribution = plan?.attribution
  const level = detail.level ?? 0

  useEffect(() => {
    if (!address) return
    let gone = false
    fetchDrawing(address).then((read) => { if (!gone) setDrawing(read) }).catch((error: unknown) => console.warn('Plan', error))
    return () => { gone = true; setDrawing(null) }
  }, [address])

  useEffect(() => (map && drawing ? layPlan(map, drawing, { attribution, look, level }) : undefined), [map, drawing, attribution, look, level])
  useEffect(() => (map && drawing?.spots.length ? layLabels(map, drawing.spots, { look, words: tagOf, pinned }) : undefined), [map, drawing, look, pinned])
  useEffect(() => {
    if (!map || !drawing) return
    brighten(map, only, look)
    labelOnly(map, only, drawing.valleys.find(({ properties }) => properties.valley === valley))
  }, [map, drawing, only, look, pinned, valley])
  return drawing
}

/** The trees of a landscape, where the maquette's own stand (not on a phone). */
export function usePlants(map: MapLibreMap | null, tiles: string | undefined, detail: DetailedModel, bbox: BBox) {
  const [plants, setPlants] = useState<DetailLayer | null>(null)
  useEffect(() => {
    if (!map || !tiles || !map.getLayer(DETAIL_LAYER)) return
    const own = new DetailLayer({ id: PLANTS, tiles, bbox, level: detail.level ?? 0, stretch: () => stretchAt(map.getZoom()) })
    map.addLayer(own, DETAIL_LAYER)
    setPlants(own)
    return () => {
      setPlants(null)
      if (map.getLayer(PLANTS)) map.removeLayer(PLANTS)
    }
  }, [map, tiles, detail, bbox])
  return plants
}

/** A click on a work asks about it; `only`: the kinds that are shown (null: all); `onElse`: a click beside them, where it fell. */
export function useAsked(map: MapLibreMap | null, only: PlanKind[] | null, onAsk: (spot: PlanSpot & { lng: number; lat: number }) => void, onElse?: (place: { lng: number; lat: number }) => void) {
  const told = useRef({ only, onAsk, onElse })
  told.current = { only, onAsk, onElse }
  useEffect(() => {
    if (!map) return
    const under = (event: MapMouseEvent) => {
      const layers = ASKED_LAYERS.filter((id) => map.getLayer(id))
      const { only: shown } = told.current
      const hits = layers.length ? map.queryRenderedFeatures(event.point, { layers }).filter((hit) => !shown || shown.includes(workOf((hit.properties as PlanSpot).kind))) : []
      return hits.sort((a, b) => layers.indexOf(a.layer.id) - layers.indexOf(b.layer.id))[0]
    }
    const click = (event: MapMouseEvent) => {
      const hit = under(event)
      const { lng, lat } = event.lngLat
      if (!hit) { told.current.onElse?.({ lng, lat }); return }
      const { kind, ...figures } = hit.properties as PlanSpot
      told.current.onAsk({ ...figures, kind: workOf(kind), lng, lat })
    }
    const move = (event: MapMouseEvent) => { map.getCanvas().style.cursor = under(event) ? 'pointer' : '' }
    map.on('click', click)
    map.on('mousemove', move)
    return () => {
      map.off('click', click)
      map.off('mousemove', move)
      map.getCanvas().style.cursor = ''
    }
  }, [map])
}
