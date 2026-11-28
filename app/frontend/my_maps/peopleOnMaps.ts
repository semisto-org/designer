import { useEffect, useSyncExternalStore } from 'react'
import { api } from '@/lib/api'

/** Someone on one of my maps right now, and the view they are on. */
export interface PersonOnMap { id: number; name: string; avatarUrl?: string | null; page: string }

const EVERY_MS = 30_000

let byMap: Record<string, PersonOnMap[]> = {}
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Who is on that map now (empty when nobody, or not asked yet). */
export function usePeopleOn(mapId: number): PersonOnMap[] {
  return useSyncExternalStore(subscribe, () => byMap[mapId] ?? NOBODY)
}
const NOBODY: PersonOnMap[] = []

/**
 * « Mes cartes » asks who is on which map when it opens, then every
 * half-minute while the page is in sight (never in a hidden tab), and at
 * once when one comes back to it.
 */
export function usePeopleOnMaps() {
  useEffect(() => {
    let timer: number | undefined
    let stopped = false
    const ask = async () => {
      window.clearTimeout(timer)
      if (document.hidden || stopped) return
      try {
        const data = await api<{ maps: Record<string, PersonOnMap[]> }>('/maps/presence')
        byMap = data.maps
        listeners.forEach((listener) => listener())
      } catch {
        // A missed answer: the next one will do.
      }
      if (!stopped) timer = window.setTimeout(ask, EVERY_MS)
    }
    const onVisible = () => { if (!document.hidden) void ask() }
    void ask()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
}
