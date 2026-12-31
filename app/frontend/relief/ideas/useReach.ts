import { useEffect, useState } from 'react'
import { api, ApiError } from '@/lib/api'
import type { LandPage } from '@/relief/keep/land'
import type { MapFeature } from '@/types'

/** What was counted for a work as it was drawn: moved, it is asked again. */
const known = new Map<string, number | null>()
const AGAIN_MS = 5000

/**
 * The land (m²) whose water comes down to a work, as the server counts it for
 * every other screen (Relief::Catchment). Undefined until it is known, null
 * without a work or when the relief cannot say.
 */
export function useReach(mapId: number, land: LandPage, work: MapFeature | null): number | null | undefined {
  const key = work && work.properties.id > 0 ? `${work.properties.id}:${JSON.stringify(work.geometry)}` : null
  const [told, setTold] = useState(0)
  useEffect(() => {
    if (!key || known.has(key)) return
    let over = false
    let timer = window.setTimeout(async () => {
      // A work still on its way to the map is counted where it lands.
      await land.keeper.current?.settled()
      // Refused, the relief has no answer; not reached, it is asked again.
      const found = await api<{ areaM2: number }>(`/maps/${mapId}/relief/catchment?feature_id=${key.slice(0, key.indexOf(':'))}`)
        .then(({ areaM2 }) => areaM2, (error: unknown) => (error instanceof ApiError && error.status < 500 ? null : undefined))
      if (over) return
      if (found !== undefined) known.set(key, found)
      timer = window.setTimeout(() => setTold((n) => n + 1), found === undefined ? AGAIN_MS : 0)
    }, 400)
    return () => { over = true; window.clearTimeout(timer) }
  }, [mapId, land, key, told])
  if (work && !key) return undefined
  return key ? known.get(key) : null
}
