import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, api } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { FirstReliefState } from './types.ts'

const POLL_MS = 900

/**
 * The first relief of a place, asked for as soon as one arrives and followed
 * until it stands. One that failed waits for « Réessayer ».
 */
export function useFirstRelief(mapId: number, given: FirstReliefState | null, needed: boolean) {
  const [state, setState] = useState(given)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  const ask = useCallback(async (wide = false) => {
    setError(null)
    setAsking(true)
    try {
      const next = await api<FirstReliefState>(`/maps/${mapId}/first_relief`, { method: 'POST', body: wide ? { wide: true } : {} })
      if (here.current) setState(next)
    } catch (e) {
      if (here.current) setError(e instanceof ApiError && e.status < 500 ? e.message : t('relief_start.errors.unreachable'))
    } finally {
      if (here.current) setAsking(false)
    }
  }, [mapId])

  const status = state?.relief?.status
  const coming = status === 'pending' || status === 'running'
  const never = needed && !!state?.available && state.hasPlace && !state.relief
  useEffect(() => { if (never) void ask() }, [never, ask])

  useEffect(() => {
    if (!coming) return
    // One question after the other: a slow network does not pile them up.
    let timer = 0
    const next = () => { timer = window.setTimeout(look, POLL_MS) }
    const look = () => api<FirstReliefState>(`/maps/${mapId}/first_relief`).then((now) => { if (here.current) setState(now) }).catch(() => {}).finally(next)
    next()
    return () => window.clearTimeout(timer)
  }, [coming, mapId])

  return { state, coming, asking, ask, error: error ?? (status === 'failed' ? state?.relief?.error ?? t('relief_start.errors.provider') : null) }
}
export type First = ReturnType<typeof useFirstRelief>
