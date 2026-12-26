import { useEffect, useMemo, useState } from 'react'
import { useEditor } from '@/map/editor/EditorContext'
import { inVariant } from '@/map/variants/variants'
import { useShownVariant } from '@/map/variants/store'
import { applyDesigns } from '@/relief/design'
import type { GridMeta } from '@/relief/grid'
import { terrainGrid } from '@/relief/mapGrid'
import { loadHeights } from '@/relief/mapOverlay'
import { withoutSteps } from '@/relief/steps'
import { waterDesigns } from '@/relief/waterDesigns'

export type MapGround = { meta: GridMeta; ground: Float32Array; project: Float32Array | null }

/**
 * The map's relief, for reading heights in the browser: the ground as it is
 * and, in « Projet » mode, dug with the works of the variant shown (the same
 * ones as the 3D view and the flow axes). A relief published in steps is
 * levelled first, so that a slope reads as a slope. `none` without an imported relief.
 */
export function useMapGround(): { status: 'loading' | 'none' | 'failed' | 'ready'; ground: MapGround | null } {
  const editor = useEditor()
  const mapId = editor.map.id
  const variant = useShownVariant()
  const [status, setStatus] = useState<'loading' | 'none' | 'failed' | 'ready'>('loading')
  const [relief, setRelief] = useState<{ meta: GridMeta; heights: Float32Array } | null>(null)

  useEffect(() => {
    let current = true
    setStatus('loading')
    setRelief(null)
    void (async () => {
      const grid = await terrainGrid(mapId)
      if (!current) return
      if (!grid?.files.grid) return setStatus('none')
      try {
        const heights = withoutSteps(await loadHeights(grid), grid.cols, grid.rows)
        if (!current) return
        setRelief({ meta: { west: grid.west, north: grid.north, step: grid.step, cols: grid.cols, rows: grid.rows, cellSizeM: grid.cellSizeM }, heights })
        setStatus('ready')
      } catch {
        if (current) setStatus('failed')
      }
    })()
    return () => {
      current = false
    }
  }, [mapId])

  const designing = editor.mode === 'project'
  const ground = useMemo<MapGround | null>(() => {
    if (!relief) return null
    const { meta, heights } = relief
    const works = designing ? waterDesigns(meta, editor.features.filter((f) => inVariant(f.properties, variant?.id ?? null)) as never).designs : []
    return { meta, ground: heights, project: works.length ? applyDesigns(heights, meta.cols, meta.rows, meta.cellSizeM, works).heights : null }
  }, [relief, designing, editor.features, variant?.id])

  return { status, ground }
}
