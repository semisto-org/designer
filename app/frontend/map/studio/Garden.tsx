import { useEffect, useMemo, useRef, useState } from 'react'
import { useDrawingState } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { stackFeatureLayers } from '@/map/layers/stack'
import { usePlanting } from '@/map/plants/store'
import { usePresentation } from '@/map/presentation/store'
import { type Atlases, loadAtlases, paintGarden, removeGarden } from '@/public_maps/gardenLayer'
import { dress, paintedGarden, UNNAMED } from './dress'
import { useStudio } from './store'

const IDS = { source: 'studio-garden', layer: 'studio-garden-crowns', dots: false }

/** The plants of the map painted as watercolours, and the map dressed for the studio (map/studio/dress). */
export function Garden() {
  const editor = useEditor()
  const { instance: map, features, moment, timeline, mode } = editor
  const { data } = usePlanting(editor.map.id)
  const simple = useStudio((s) => s.level === 'simple')
  const winter = useStudio((s) => s.sun?.season === 'december')
  const plant = useStudio((s) => s.plant)
  const hidden = useDrawingState((s) => s.hiddenLayers)
  const hiddenStrata = useDrawingState((s) => s.hiddenStrata)
  const crownsHidden = useDrawingState((s) => s.crownsHidden)
  // « Présenter » dresses the map itself.
  const presenting = usePresentation((s) => s.presenting)
  const [atlases, setAtlases] = useState<Atlases | null>(null)

  useEffect(() => {
    let live = true
    loadAtlases().then((loaded) => live && setAtlases(loaded)).catch(() => undefined)
    return () => { live = false }
  }, [])

  useEffect(() => (presenting || !atlases ? undefined : dress(map, simple)), [map, simple, presenting, atlases])

  const painted = useMemo(() => {
    if (crownsHidden || presenting) return []
    const garden = paintedGarden({ features, moment, timeline, mode }, data, winter, hidden, hiddenStrata)
    // The one just put down, waiting for its name.
    if (plant?.at) garden.push({ lng: plant.at[0], lat: plant.at[1], sprite: plant.size === 'tree' ? 'pommier_fruit' : 'groseillier_fruit', diameter: UNNAMED[plant.size].spread, height: 99, rotation: 0 })
    return garden
  }, [features, moment, timeline, mode, data, winter, hidden, hiddenStrata, crownsHidden, presenting, plant])

  const latest = useRef(painted)
  latest.current = painted
  const latitude = editor.map.center?.[1] ?? map.getCenter().lat
  useEffect(() => {
    if (!atlases) return
    const paint = () => {
      try {
        paintGarden(map, atlases, latest.current, latitude, IDS)
        stackFeatureLayers(map)
      } catch {
        // A style being swapped refuses sources until it loaded: its `styledata` brings us back.
      }
    }
    const onStyle = () => { if (!map.getLayer(IDS.layer)) paint() }
    paint()
    map.on('styledata', onStyle)
    return () => {
      map.off('styledata', onStyle)
      try {
        removeGarden(map, IDS)
      } catch {
        // The map is already gone.
      }
    }
  }, [map, atlases, latitude])
  useEffect(() => {
    if (!atlases || !map.getSource(IDS.source)) return
    paintGarden(map, atlases, painted, latitude, IDS)
  }, [map, atlases, painted, latitude])

  return null
}
