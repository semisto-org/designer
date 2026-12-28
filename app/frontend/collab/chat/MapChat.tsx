import { Link, usePage } from '@inertiajs/react'
import { ArrowUpRight, ChevronDown, Sparkles, Users, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, ButtonLink } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { holdFront, signalMessages } from '@/lib/messageSignals'
import { useEditor } from '@/map/editor/EditorContext'
import { ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'
import type { SharedProps } from '@/types'
import type { RoomSummary } from '@/types/messages'
import { RoomConversation, useProjectContext } from '../messages/RoomConversation'
import { RoomList, UnreadBadge } from '../messages/RoomList'
import { allRooms, projectOf, useRooms } from '../messages/rooms'
import { SideSwitch } from '../messages/SideSwitch'
import { useClientGuests } from '../messages/useClientGuests'
import { refreshThreads, useThreads } from '../threadsStore'
import { ChatNotifyMenu } from './ChatNotifyMenu'
import { ChatPins } from './ChatPins'
import { chatActions, rememberedOpen, useChat } from './chatStore'
import { Conversation } from './Conversation'
import { ChatHostProvider, useEditorChatHost, type ChatHost } from './host'
import { useRoom, type Room } from './useRoom'

/**
 * « Discussion de la carte »: the map's live discussion, for its members
 * (owner, editors, team, and the viewers the owner let in). A dock on the
 * right of the map from md up, a sheet over the map on a phone. Hiding it
 * keeps everything loaded and connected: showing it again is instant.
 *
 * Messages point at the map: elements cited with « # » (a click shows
 * them), a pinned spot (drawn on the map while the discussion shows) and a
 * photo taken on the spot.
 *
 * Whoever has « Messages » switches conversation from its title, without
 * leaving the map: the team's channels and the other projects open here too.
 */
export default function MapChat() {
  const editor = useEditor()
  const mapId = editor.map.id
  const member = editor.map.chat === true
  const chat = useChat()
  const user = usePage<SharedProps>().props.currentUser
  const { threads } = useThreads(mapId)
  const host = useEditorChatHost()
  const switches = member && user?.messages === true
  const { rooms, refresh } = useRooms(null, { enabled: switches && chat.open, scope: '?everywhere=1' })
  const [elsewhere, setElsewhere] = useState<string | null>(null)
  const [choosing, setChoosing] = useState(false)
  const mine = `map:${mapId}`
  const other = useMemo(() => (elsewhere ? allRooms(rooms).find((room) => room.key === elsewhere) ?? null : null), [rooms, elsewhere])
  // A message of this map to bring into view (a pin, a link): back to its discussion.
  useEffect(() => {
    if (chat.focusId) {
      setElsewhere(null)
      setChoosing(false)
    }
  }, [chat.focusId])

  // With this map's client, the spots are still picked and shown on it.
  const { pickSpot, showPlace, openPhoto, drawing } = host
  const spots = useRef({ pickSpot, showPlace, openPhoto })
  spots.current = { pickSpot, showPlace, openPhoto }
  const onThisMap = useMemo<Partial<ChatHost>>(() => ({
    drawing,
    pickSpot: () => spots.current.pickSpot?.() ?? Promise.resolve(null),
    showPlace: (location, messageId) => spots.current.showPlace(location, messageId),
    openPhoto: (id) => spots.current.openPhoto(id),
  }), [drawing])

  const live = useRoom({ type: 'map', id: mapId }, {
    enabled: member,
    open: chat.open && !other,
    me: user?.id ?? null,
    onError: (message) => editor.notify(message, 'error'),
    onArrived: () => chatActions.arrived(),
    onChanged: () => {
      void refreshThreads(mapId)
      signalMessages('read')
    },
  })

  useEffect(() => {
    if (member) chatActions.init(mapId, rememberedOpen(mapId))
  }, [member, mapId])

  // Unread messages from before this visit (the threads list knows).
  const mapThread = threads.find((thread) => thread.type === 'Map')
  const loaded = live.thread != null
  useEffect(() => {
    if (mapThread?.unread && !loaded) chatActions.markSomeUnread()
  }, [mapThread?.unread, loaded])

  // « D » shows or hides the discussion, outside text fields and drawings.
  useEffect(() => {
    if (!member) return
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return
      if (event.key !== 'd' && event.key !== 'D') return
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return
      if (editor.drawing || document.querySelector('[aria-modal="true"]')) return
      event.preventDefault()
      chatActions.toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [member, editor.drawing])

  const clearFocus = useCallback(() => chatActions.clearFocus(), [])
  if (!member) return null

  const shown = chat.open && !chat.picking
  const here = rooms?.projects.find((project) => project.id === mapId) ?? null
  const project = other ? projectOf(rooms, other) : here
  // Both sides of a project say for themselves what waits there.
  const waiting = allRooms(rooms).filter((room) => room.key !== (other?.key ?? mine) && (room.type === 'channel' || room.id !== project?.id))
  const show = (room: RoomSummary) => setElsewhere(room.key === mine ? null : room.key)
  const header = (room: Room) => (
    <>
      <header className={'flex items-start gap-2 border-b border-loam-100 px-4 py-3 ' + (choosing ? 'h-14' : '')}>
        <div className="min-w-0 flex-1">
          {switches ? (
            <Button
              variant="ghost"
              aria-expanded={choosing}
              aria-label={`${t('messages.switcher.label')} : ${other?.name ?? t('collab.chat.title')}`}
              className="-ml-2 max-w-full !justify-start gap-1.5 !rounded-xl !px-2 !py-0.5"
              onClick={() => setChoosing((value) => !value)}
            >
              <span className="min-w-0 truncate font-serif text-lg font-medium leading-tight text-loam-900">{other?.name ?? t('collab.chat.title')}</span>
              <ChevronDown className={'h-4 w-4 shrink-0 text-loam-600 transition-transform ' + (choosing ? 'rotate-180' : '')} aria-hidden />
              <UnreadBadge unread={waiting.reduce((sum, r) => sum + r.unread, 0)} mentions={waiting.reduce((sum, r) => sum + r.mentions, 0)} />
            </Button>
          ) : <h2 className="font-serif text-lg leading-tight text-loam-900">{t('collab.chat.title')}</h2>}
          {choosing ? null : other ? (
            <p className="mt-0.5 truncate text-sm text-loam-500">{other.type === 'channel' ? t('messages.team_section', { name: other.teamName ?? '' }) : other.address}</p>
          ) : (
            <p className="mt-0.5 flex items-center gap-1 text-sm text-loam-500" title={t('collab.chat.who')}>
              <Users className="h-4 w-4 shrink-0" />
              {t('collab.chat.members', { count: (room.thread?.members.filter((m) => !m.agent).length ?? 0) + 1 })}
            </p>
          )}
          {!other && !choosing && room.thread?.colleague && (
            <p className="mt-1 flex items-start gap-1 text-sm text-leaf-800">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                {t('agents.chat.active', { name: room.thread.colleague.name })}{' '}
                <span className="text-loam-500">{t(room.thread.colleague.canAsk ? 'agents.chat.active_hint_member' : 'agents.chat.active_hint_other', { name: room.thread.colleague.name })}</span>
              </span>
            </p>
          )}
        </div>
        {room.thread && (
          <ChatNotifyMenu level={room.thread.level ?? (room.thread.subscribed ? 'all' : 'mentions')} onChange={(level) => void room.changeLevel(level)} />
        )}
        <IconButton size="sm" label={`${t('collab.chat.hide')} (D)`} onClick={() => chatActions.setOpen(false)}>
          <X />
        </IconButton>
      </header>
      {project && !choosing && <SideSwitch project={project} side={other?.type === 'client' ? 'client' : 'map'} onSwitch={show} />}
    </>
  )

  return (
    <>
      {(chat.open || chat.picking) && !other && <ChatPins comments={live.thread?.comments ?? []} />}
      {/* Mounted once opened, then only hidden: the scroll, the draft and the photo being sent survive. */}
      {(live.thread || chat.open) && (
        // The right zone from md up, a sheet on a phone; it waits while an element's sheet is open (map/layout/zones).
        <ZoneCard id="chat" zone={{ desktop: 'right', phone: 'sheet' }} priority={PRIORITY.chat} active={shown} passThrough className="h-full justify-end">
          <aside
            aria-label={other?.name ?? t('collab.chat.title')}
            data-private
            className="pointer-events-auto relative flex h-[70%] min-h-0 flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl ring-1 ring-loam-200 md:h-full md:w-96 md:rounded-xl"
          >
            {/* This map's own discussion stays mounted under another one: its draft survives the detour. */}
            <div className={other ? 'hidden' : 'flex min-h-0 flex-1 flex-col'}>
              <ChatHostProvider host={host}>
                <Conversation
                  room={live}
                  header={header(live)}
                  shown={shown && !other}
                  focusId={shown && !other ? chat.focusId : null}
                  onFocused={clearFocus}
                  closedNotice={<ClosedNotice owner={editor.map.role === 'owner'} />}
                  empty={(
                    <>
                      <p>{t('collab.chat.empty')}</p>
                      <p className="text-loam-600">{t('collab.chat.empty_outdoor')}</p>
                    </>
                  )}
                />
              </ChatHostProvider>
            </div>
            {other && chat.open && <Elsewhere key={other.key} room={other} header={header} over={other.type === 'client' && other.id === mapId ? onThisMap : undefined} onGuests={refresh} />}
            {choosing && rooms && (
              <div className="absolute inset-x-0 bottom-0 top-14 z-10 flex flex-col bg-white">
                <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
                  {other && (
                    <Button variant="secondary" size="sm" className="mb-2 ml-2" onClick={() => { setElsewhere(null); setChoosing(false) }}>{t('messages.switcher.this_map')}</Button>
                  )}
                  <RoomList
                    rooms={rooms}
                    filter="all"
                    compact
                    selected={other?.key ?? mine}
                    onPick={(room) => {
                      show(room)
                      setChoosing(false)
                    }}
                  />
                </div>
                <Link href={other?.url ?? `/messages/maps/${mapId}`} className="flex items-center gap-1.5 border-t border-loam-100 px-5 py-3 text-sm font-medium text-prune-700 hover:bg-prune-50">
                  {t('messages.switcher.all')}<ArrowUpRight className="h-4 w-4" aria-hidden />
                </Link>
              </div>
            )}
          </aside>
        </ZoneCard>
      )}
      {shown && !other && <Front roomKey={mine} />}
    </>
  )
}

/** Another conversation, read from this map. */
function Elsewhere({ room, header, over, onGuests }: { room: RoomSummary; header: (live: Room) => ReactNode; over?: Partial<ChatHost>; onGuests: () => void }) {
  const { context } = useProjectContext(room)
  const clients = useClientGuests(room, onGuests)
  return <div className="flex min-h-0 flex-1 flex-col"><RoomConversation room={room} context={context} clients={clients} over={over} header={header} /></div>
}

/** While it shows, its messages do not toast. */
function Front({ roomKey }: { roomKey: string }) {
  useEffect(() => holdFront(roomKey), [roomKey])
  return null
}

/** The plan of this map no longer covers the live discussion: what was said stays, and its owner knows how to go on. */
function ClosedNotice({ owner }: { owner: boolean }) {
  if (!owner) return t('collab.chat.closed')
  return (
    <div className="space-y-2">
      <p>{t('collab.chat.closed_owner')}</p>
      <ButtonLink href="/billing" variant="secondary" size="sm">{t('collab.chat.see_plans')}</ButtonLink>
    </div>
  )
}
