import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { onMessages } from '@/lib/messageSignals'
import type { RoomsData, RoomSummary } from '@/types/messages'

export const allRooms = (rooms: RoomsData | null): RoomSummary[] =>
  rooms ? [...rooms.teams.flatMap((team) => team.channels), ...rooms.projects] : []

/** A project nobody spoke in for a month steps back behind « projets tranquilles ». */
const QUIET_DAYS = 30
/** A short list is not worth folding. */
const KEEP_OPEN = 6

export function isQuiet(room: RoomSummary, now = Date.now()): boolean {
  if (room.unread > 0) return false
  return !room.last || now - new Date(room.last.at).getTime() > QUIET_DAYS * 86_400_000
}

export function splitQuiet<T extends RoomSummary>(rooms: T[], selected: string | null): { lively: T[]; quiet: T[] } {
  if (rooms.length <= KEEP_OPEN) return { lively: rooms, quiet: [] }
  const lively = rooms.filter((room) => room.key === selected || !isQuiet(room))
  return { lively, quiet: rooms.filter((room) => !lively.includes(room)) }
}

/**
 * The list of conversations, kept fresh: read again when a message reaches
 * me, when I read or write one, and when the tab shows again. Several moves
 * at once make one request.
 */
export function useRooms(initial: RoomsData | null, enabled = true) {
  const [rooms, setRooms] = useState<RoomsData | null>(initial)
  const timer = useRef<number | undefined>(undefined)

  const refresh = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      void api<RoomsData>('/messages/rooms').then(setRooms).catch(() => undefined)
    }, 250)
  }, [])

  useEffect(() => {
    if (!enabled) return
    if (!initial) refresh()
    const off = onMessages(refresh)
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      off()
      document.removeEventListener('visibilitychange', onVisible)
      window.clearTimeout(timer.current)
    }
    // `initial` only seeds the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, refresh])

  return { rooms, refresh }
}
