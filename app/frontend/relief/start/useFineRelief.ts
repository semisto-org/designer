import { router } from '@inertiajs/react'
import { useEffect, useRef, useState } from 'react'
import { ApiError, api } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { ReliefOverview } from '@/types/relief'

const POLL_MS = 1500
/** What the page is made of once the finer relief is there. */
const FRESH = ['terrain', 'overview', 'growingPlants', 'buildingsUrl', 'roadsUrl', 'location', 'soilModel']

export type Fine = {
  /** `laying`: it came, the page puts it under one's feet. */
  is: 'none' | 'asking' | 'coming' | 'laying' | 'there' | 'failed'
  /** Of the import, as the server counts it (%). */
  progress: number
  error: string | null
}
const NONE: Fine = { is: 'none', progress: 0, error: null }

const underWay = (status: string | undefined) => status === 'pending' || status === 'running'

/**
 * The fine relief of the land, asked for once its outline is there, while one
 * goes on working on what one has. `landed`: the relief standing in the view.
 */
export function useFineRelief(mapId: number, overview: ReliefOverview, landed: string, troubled: boolean): Fine & { ask: () => Promise<void> } {
  const { terrain } = overview
  const [fine, setFine] = useState<Fine>(() => (underWay(terrain?.status) ? { is: 'coming', progress: terrain?.progress ?? 0, error: null } : NONE))
  const before = useRef(landed)
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  async function ask() {
    before.current = landed
    setFine({ is: 'asking', progress: 0, error: null })
    try {
      await api(`/maps/${mapId}/terrain`, { method: 'POST' })
    } catch (error) {
      // 409: it is on its way already.
      if (!(error instanceof ApiError && error.status === 409)) {
        if (here.current) setFine({ is: 'failed', progress: 0, error: error instanceof ApiError && error.status < 500 ? error.message : t('relief_start.errors.unreachable') })
        return
      }
    }
    if (here.current) setFine({ is: 'coming', progress: 0, error: null })
  }

  const coming = fine.is === 'coming'
  useEffect(() => {
    if (!coming) return
    let timer = 0
    const look = async () => {
      try {
        const now = (await api<ReliefOverview>(`/maps/${mapId}/terrain`)).terrain
        if (!here.current) return
        if (now?.status === 'ready') {
          setFine({ is: 'laying', progress: 100, error: null })
          return router.reload({ only: FRESH })
        }
        if (now?.status === 'failed') return setFine({ is: 'failed', progress: 0, error: now.error ?? null })
        setFine({ is: 'coming', progress: now?.progress ?? 0, error: null })
      } catch { /* the network went away: asked again */ }
      timer = window.setTimeout(look, POLL_MS)
    }
    timer = window.setTimeout(look, POLL_MS / 2)
    return () => window.clearTimeout(timer)
  }, [coming, mapId])

  const laying = fine.is === 'laying'
  useEffect(() => {
    if (!laying) return
    if (troubled) setFine({ is: 'failed', progress: 0, error: null })
    else if (landed !== before.current) setFine({ is: 'there', progress: 100, error: null })
  }, [laying, landed, troubled])

  return { ...fine, ask }
}
