import { useEffect, useState } from 'react'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'

const POLL_MS = 20_000
const WORKING = ['queued', 'waiting', 'running']
const whole = <T,>(state: T) => state

/**
 * Something the server makes in the background for a territory (its detailed
 * model, a storm): where it stands, read again while it works, and the
 * asking of it. `part`: what of the answer is being made, when it is not the whole.
 */
export function useBuild<T extends { status: string }>(path: string, initial: T, part: (state: T) => { status: string } | undefined = whole) {
  const [state, setState] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const status = part(state)?.status ?? 'none'
  const working = WORKING.includes(status)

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
  return { state, error, sending, working, stopped: status === 'failed' || status === 'interrupted', build }
}
