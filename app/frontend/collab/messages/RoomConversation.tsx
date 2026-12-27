import { usePage } from '@inertiajs/react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { holdFront, signalMessages } from '@/lib/messageSignals'
import { photoUrl } from '@/map/photos/format'
import type { SharedProps } from '@/types'
import type { CommentData } from '@/types/collab'
import type { ProjectContextData, RoomSummary } from '@/types/messages'
import { Conversation } from '../chat/Conversation'
import { ChatHostProvider, type ChatHost } from '../chat/host'
import { useRoom, type Room } from '../chat/useRoom'
import { InviteClient } from './InviteClient'
import { listNames, type ClientGuests } from './useClientGuests'

const notify: ChatHost['notify'] = (message, tone) => { toast(message, tone === 'error' ? { tone: 'error' } : {}) }

/** What stands beside a project's conversation, read again on demand; null in a channel, or while it loads. */
export function useProjectContext(room: RoomSummary | null) {
  const mapId = room && room.type !== 'channel' ? room.id : null
  const [context, setContext] = useState<ProjectContextData | null>(null)
  const refresh = useCallback(() => {
    if (mapId == null) return
    void api<ProjectContextData>(`/messages/maps/${mapId}/context`).then(setContext).catch(() => undefined)
  }, [mapId])
  useEffect(refresh, [refresh])
  return { context: context && context.map.id === mapId ? context : null, refresh }
}

/** Away from its map: what a message points at opens on the map itself. */
function useRemoteHost(room: RoomSummary, context: ProjectContextData | null, over?: Partial<ChatHost>): ChatHost {
  const mapId = room.type === 'channel' ? null : room.id
  const client = room.type === 'client' ? room : null
  const people = client ? listNames(client.people) : ''
  return useMemo(() => ({
    mapId,
    canEdit: context?.map.canEdit ?? false,
    // The client does not see the design: nothing of it is cited to them.
    citables: client ? [] : context?.citables ?? [],
    withClient: !!client,
    placeholder: client ? t('messages.client.placeholder', { names: people }) : mapId == null ? t('messages.channel.placeholder', { name: room.name }) : t('messages.project.placeholder'),
    threadPlaceholder: client ? t('messages.client.thread_placeholder', { names: people }) : undefined,
    hint: t(client ? 'messages.client.hint' : mapId == null ? 'messages.channel.hint' : 'collab.chat.hint'),
    notify,
    showFeature: (id) => window.location.assign(`/maps/${mapId}?discussion=MapFeature:${id}`),
    showPlace: (location, messageId) => window.location.assign(client ? `/maps/${mapId}?at=${location.join(',')}` : placeUrl(mapId, location, messageId)),
    openPhoto: (id) => { window.open(photoUrl(mapId ?? 0, id, 'large'), '_blank', 'noopener') },
    ...over,
  }), [mapId, client, people, room.name, context, over])
}

/** The map, on the spot a message is pinned to, with its discussion open on that message. */
export const placeUrl = (mapId: number | null, [lng, lat]: [number, number], messageId: number) =>
  `/maps/${mapId}?discussion=Map:${mapId}&at=${lng},${lat}#comment-${messageId}`

/** Why nobody writes here any more. */
function closedNotice(room: RoomSummary): string {
  if (room.type === 'map') return t('messages.project.plan')
  if (room.type === 'client') return t('messages.client.plan')
  return t(room.archived ? 'messages.channel.archived' : 'messages.channel.plan')
}

/**
 * One conversation of « Messages », away from its map: a team's channel, or
 * a project's discussion, with its team or with its client. Mount it with `key={room.key}`.
 */
export function RoomConversation({ room, context, focusId, onFocused, onFieldChange, onComments, header, clients, over }: {
  room: RoomSummary
  context: ProjectContextData | null
  focusId?: number | null
  onFocused?: () => void
  /** A message became « À voir sur place ». */
  onFieldChange?: () => void
  /** The messages, as they load and change. */
  onComments?: (comments: CommentData[]) => void
  header: (live: Room) => ReactNode
  /** Who is on the other side of a client channel. */
  clients?: ClientGuests
  /** What the place it is read from does better (the map under the dock). Keep it stable. */
  over?: Partial<ChatHost>
}) {
  const me = usePage<SharedProps>().props.currentUser?.id ?? null
  const host = useRemoteHost(room, context, over)
  const live = useRoom({ type: room.type, id: room.id }, {
    open: true,
    me,
    onError: (message) => notify(message, 'error'),
    onChanged: () => signalMessages('read'),
  })
  useEffect(() => holdFront(room.key), [room.key])
  const comments = live.thread?.comments
  const tell = useRef(onComments)
  tell.current = onComments
  useEffect(() => { if (comments) tell.current?.(comments) }, [comments])
  const checks = live.thread?.comments.filter((comment) => comment.fieldCheck).length
  useEffect(() => { if (checks) onFieldChange?.() }, [checks, onFieldChange])

  // Nobody on the other side yet: words would go nowhere, so inviting comes first.
  const alone = room.type === 'client' && room.open && clients?.data?.guests.length === 0
  const invite = alone && clients ? <InviteClient mapName={room.name} clients={clients} /> : null
  const silent = live.thread?.comments.length === 0

  return (
    <ChatHostProvider host={host}>
      <Conversation
        room={live}
        header={header(live)}
        focusId={focusId}
        onFocused={onFocused}
        closedNotice={closedNotice(room)}
        box={invite ? (silent ? null : invite) : undefined}
        empty={room.type === 'client' ? invite ?? (
          <>
            {room.people.length > 0 && <p>{t('messages.client.empty', { names: listNames(room.people) })}</p>}
            <p>{t('messages.client.empty_outdoor')}</p>
          </>
        ) : room.type === 'map' ? (
          <>
            <p>{t('collab.chat.empty')}</p>
            <p className="text-loam-600">{t('collab.chat.empty_outdoor')}</p>
          </>
        ) : <p>{t('messages.channel.empty')}</p>}
      />
    </ChatHostProvider>
  )
}
