import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { LandPage } from '@/relief/keep/land'
import type { MapFeature } from '@/types'

/** What was counted for a work as it was drawn: moved, it is asked again. */
const known = new Map<string, number>()

/**
 * The land (m²) whose water comes down to a work, as the server counts it for
 * every other screen (Relief::Catchment). Null until it is known, or when the
 * relief cannot say.
 */
export function useReach(mapId: number, land: LandPage, work: MapFeature | null): number | null {
  const key = work && work.properties.id > 0 ? `${work.properties.id}:${JSON.stringify(work.geometry)}` : null
  const [, setTold] = useState(0)
  useEffect(() => {
    if (!key || known.has(key)) return
    let over = false
    const timer = window.setTimeout(async () => {
      // A work still on its way to the map is counted where it lands.
      await land.keeper.current?.settled()
      const found = await api<{ areaM2: number }>(`/maps/${mapId}/relief/catchment?feature_id=${key.slice(0, key.indexOf(':'))}`).catch(() => null)
      if (over || !found) return
      known.set(key, found.areaM2)
      setTold((n) => n + 1)
    }, 400)
    return () => { over = true; window.clearTimeout(timer) }
  }, [mapId, land, key])
  return key ? known.get(key) ?? null : null
}
