import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { onMessages } from '@/lib/messageSignals'
import type { ClientRoom, ProjectRoom, RoomsData, RoomSummary } from '@/types/messages'

/** A project's conversation with its client, null where there is none. */
export function clientRoom(project: ProjectRoom): ClientRoom | null {
  if (!project.client) return null
  const { client, ...place } = project
  return { ...place, ...client, type: 'client' }
}

export const allRooms = (rooms: RoomsData | null): RoomSummary[] =>
  rooms ? [...rooms.teams.flatMap((team) => team.channels), ...rooms.projects, ...rooms.projects.flatMap((project) => clientRoom(project) ?? [])] : []

/** The project a conversation belongs to, whichever of its two sides it is. */
export const projectOf = (rooms: RoomsData | null, room: RoomSummary | null): ProjectRoom | null =>
  room && room.type !== 'channel' ? rooms?.projects.find((project) => project.id === room.id) ?? null : null

/** A project's line in the list: what waits on both sides, and the last word of either. */
export function projectLine(project: ProjectRoom): ProjectRoom {
  const { client } = project
  if (!client) return project
  const last = !client.last || (project.last && project.last.at >= client.last.at) ? project.last : client.last
  return { ...project, unread: project.unread + client.unread, mentions: project.mentions + client.mentions, last }
}

/** The side a click on that line opens: the client's when only they are waiting. */
export function sideToOpen(project: ProjectRoom): RoomSummary {
  const client = clientRoom(project)
  return client && client.unread > 0 && project.unread === 0 ? client : project
}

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
 * at once make one request. `scope`: what the list holds for someone who
 * follows a team's discussions in My Semisto (Collab::Rooms).
 */
export function useRooms(initial: RoomsData | null, { enabled = true, scope = '' }: { enabled?: boolean; scope?: string } = {}) {
  const [rooms, setRooms] = useState<RoomsData | null>(initial)
  const timer = useRef<number | undefined>(undefined)

  const refresh = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      void api<RoomsData>(`/messages/rooms${scope}`).then(setRooms).catch(() => undefined)
    }, 250)
  }, [scope])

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
