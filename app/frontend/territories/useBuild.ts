import { useEffect, useState } from 'react'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'

const POLL_MS = 20_000
const WORKING = ['queued', 'waiting', 'running']

/**
 * Something the server makes in the background for a territory (its detailed
 * model, a storm): where it stands, read again while it works, and the
 * asking of it.
 */
export function useBuild<T extends { status: string }>(path: string, initial: T) {
  const [state, setState] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const working = WORKING.includes(state.status)

  useEffect(() => {
    if (!working) return
    const timer = window.setInterval(() => {
      api<T>(path).then(setState).catch(() => { /* the next one will say */ })
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [working, path])

  const build = async () => {
    setSending(true)
    setError(null)
    try {
      setState(await api<T>(path, { method: 'POST' }))
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : t('territories.detailed.failed'))
    } finally {
      setSending(false)
    }
  }
  return { state, error, sending, working, stopped: state.status === 'failed' || state.status === 'interrupted', build }
}
