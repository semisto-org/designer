import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { DETAIL_LAYER } from '@/territories/maquette/detailLayer'
import { stretchAt } from '@/territories/modelView'
import { STORM_LAYER, WaterLayer, type WaterView } from '@/territories/storm/waterLayer'
import type { BBox } from '@/types'
import type { DetailedModel, StormWater, StormWorks } from '@/types/territories'

/**
 * A storm's water on the maquette. `water`: whose hours are played; `before`:
 * the same storm on the land as it was; `view`: null while none of it is
 * shown. `layer`: to show an hour, `waiting`: whether some is still awaited.
 */
export function useWater(map: MapLibreMap | null, { detail, bbox, hours, water, before, view, moment = 0 }: {
  detail: DetailedModel; bbox: BBox; hours: number; water: StormWater & Pick<StormWorks, 'changes'>; before: StormWater; view: WaterView | null; moment?: number
}) {
  const layer = useRef<WaterLayer | null>(null)
  const [waiting, setWaiting] = useState(true)
  const now = useRef({ moment, view })
  now.current = { moment, view }
  const { sheets, place, changes } = water
  const without = before.sheets
  const shown = view != null

  useEffect(() => {
    if (!map || !detail.tiles || !sheets || !place || !shown) return
    const own = new WaterLayer({ ground: detail.tiles.replace('{kind}', 'ground'), sheets, before: without, changes, place, hours, bbox, level: detail.level ?? 0, stretch: () => stretchAt(map.getZoom()).relief })
    own.onWaiting = setWaiting
    own.show(now.current.moment, now.current.view ?? 'hour')
    // Over the houses and trees, which hide it where they stand; under the names.
    const layers = map.getStyle().layers.map(({ id }) => id)
    map.addLayer(own, layers[Math.max(layers.indexOf(DETAIL_LAYER), layers.indexOf('model-shade')) + 1])
    layer.current = own
    return () => {
      layer.current = null
      if (map.getLayer(STORM_LAYER)) map.removeLayer(STORM_LAYER)
    }
  }, [map, detail, sheets, place, changes, without, hours, bbox, shown])

  useEffect(() => { if (view) layer.current?.show(moment, view) }, [moment, view])
  return { layer, waiting }
}
