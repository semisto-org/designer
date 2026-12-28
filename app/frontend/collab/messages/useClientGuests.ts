import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { localeTag } from '@/lib/i18n'
import type { ClientGuestsData, RoomSummary } from '@/types/messages'

/** « Claire, Luc et Anne ». */
export const listNames = (names: string[]) => new Intl.ListFormat(localeTag(), { type: 'conjunction' }).format(names)

/**
 * The people on the other side of a project's client channel; `data` is null
 * in any other conversation, and while it loads. `onChanged` hears of an
 * invitation or a departure, for the lists that name them.
 */
export function useClientGuests(room: RoomSummary | null, onChanged?: () => void) {
  const mapId = room?.type === 'client' ? room.id : null
  const [loaded, setLoaded] = useState<{ mapId: number; data: ClientGuestsData } | null>(null)

  useEffect(() => {
    if (mapId == null) return
    let gone = false
    void api<ClientGuestsData>(`/maps/${mapId}/client_guests`).then((data) => { if (!gone) setLoaded({ mapId, data }) }).catch(() => undefined)
    return () => { gone = true }
  }, [mapId])

  const change = useCallback(async (path: string, options: { method: string; body?: unknown }) => {
    if (mapId == null) return
    const data = await api<ClientGuestsData>(`/maps/${mapId}/client_guests${path}`, options)
    setLoaded({ mapId, data })
    onChanged?.()
  }, [mapId, onChanged])

  return {
    data: loaded && loaded.mapId === mapId ? loaded.data : null,
    /** Throws what the server refused (ApiError). */
    invite: (guest: { name: string; email: string; message: string }) => change('', { method: 'POST', body: { guest } }),
    remove: (id: number) => change(`/${id}`, { method: 'DELETE' }),
  }
}

export type ClientGuests = ReturnType<typeof useClientGuests>
