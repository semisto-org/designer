import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useEditor } from '@/map/editor/EditorContext'
import { chooseReliefOverlay, reliefOverlayGrid, useReliefOverlay } from '@/relief/overlayStore'
import type { ReliefOverview } from '@/types/relief'

export type Rain = 'dry' | 'preparing' | 'raining' | 'no_outline' | 'unavailable'
const POLL_MS = 3000

/**
 * « Faire pleuvoir »: the paths the water takes on the relief of the place,
 * laid on the map. The first time, the relief is fetched on the way (an
 * editor asks for it), then the rain falls by itself.
 */
export function useRain(): { rain: Rain; toggle: () => void } {
  const { map, instance, canEdit } = useEditor()
  const overlay = useReliefOverlay(map.id)
  const [waiting, setWaiting] = useState(false)
  const [refused, setRefused] = useState<'no_outline' | 'unavailable' | null>(null)
  const raining = overlay.mode === 'flow'

  const pour = useCallback(async (askFor: boolean): Promise<boolean> => {
    const url = `/maps/${map.id}/terrain`
    const overview = await api<ReliefOverview>(url)
    if (!overview.hasBoundary) throw new Error('no_outline')
    if (!overview.available) throw new Error('unavailable')
    if (overview.terrain?.status === 'ready' && overview.terrainGrid) {
      await chooseReliefOverlay(instance, map.id, overview.terrainGrid, 'flow')
      return true
    }
    const underway = overview.terrain?.status === 'pending' || overview.terrain?.status === 'running'
    if (underway) return false
    if (!askFor || !canEdit) throw new Error('unavailable')
    await api(url, { method: 'POST' })
    return false
  }, [map.id, instance, canEdit])

  const refuse = (error: unknown) => {
    setWaiting(false)
    setRefused((error as Error).message === 'no_outline' ? 'no_outline' : 'unavailable')
  }

  useEffect(() => {
    if (!waiting) return
    const timer = window.setInterval(() => {
      pour(false).then((done) => done && setWaiting(false)).catch(refuse)
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [waiting, pour])

  const toggle = () => {
    setRefused(null)
    if (raining || waiting) {
      setWaiting(false)
      const grid = reliefOverlayGrid(map.id)
      if (grid) void chooseReliefOverlay(instance, map.id, grid, 'none')
      return
    }
    setWaiting(true)
    pour(true).then((done) => done && setWaiting(false)).catch(refuse)
  }
  const rain: Rain = overlay.failed && !waiting ? 'unavailable' : refused ?? (waiting || overlay.computing ? 'preparing' : raining ? 'raining' : 'dry')
  return { rain, toggle }
}
