import { Head, router, usePage } from '@inertiajs/react'
import clsx from 'clsx'
import { ArrowLeft, ExternalLink, Hash, Lock, PanelRight, Settings2 } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { ChatNotifyMenu } from '@/collab/chat/ChatNotifyMenu'
import type { Room } from '@/collab/chat/useRoom'
import { ChannelDialog } from '@/collab/messages/ChannelDialog'
import { ClientContext } from '@/collab/messages/ClientContext'
import { RoomOutline } from '@/collab/messages/Outline'
import { RoomConversation, useProjectContext } from '@/collab/messages/RoomConversation'
import { ChannelContext, OpenMapLink, ProjectContext } from '@/collab/messages/RoomContext'
import { RoomList, type RoomFilter } from '@/collab/messages/RoomList'
import { allRooms, projectOf, useRooms } from '@/collab/messages/rooms'
import { SideSwitch } from '@/collab/messages/SideSwitch'
import { useClientGuests } from '@/collab/messages/useClientGuests'
import { HelpButton } from '@/components/help/HelpButton'
import { MyBar } from '@/components/MyBar'
import { ButtonLink } from '@/components/ui/Button'
import { CompanionEmpty } from '@/components/ui/Companion'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { Sheet } from '@/components/ui/Sheet'
import { t } from '@/lib/i18n'
import type { SharedProps } from '@/types'
import type { CommentData } from '@/types/collab'
import type { ChannelRoom, RoomsData, RoomSummary, TeamRooms } from '@/types/messages'

type Props = {
  available: boolean
  rooms: RoomsData | null
  /** « map:12 », « client:12 » or « channel:3 »: the conversation of this address. */
  selected: string | null
  /** A message to bring into view (an e-mail's link). */
  focus: number | null
}

/**
 * « Messages »: every discussion of the person on one page (Eric's feedback
 * n° 31, Michael, 2026-12-24). The list, the conversation, and what it is
 * about; on a phone, one after the other. AppLayout gives this page the
 * whole height of the window.
 */
export default function Messages({ available, rooms: initial, selected, focus }: Props) {
  if (!available) return <Locked />
  return <MessagesPage initial={initial} selected={selected} focus={focus} />
}

/** The team whose discussions I follow in My Semisto: where they went. */
function HubNote({ hub }: { hub: NonNullable<RoomsData['hub']> }) {
  return (
    <a href={hub.url} target="_blank" rel="noopener" className="mb-4 mt-px flex items-center gap-3 rounded-xl bg-leaf-50 px-3 py-2.5 text-sm text-loam-800 ring-1 ring-leaf-200 hover:bg-leaf-100">
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-loam-950">{t('messages.hub.title')}</span>
        {t('messages.hub.body', { teams: hub.teams.join(', ') })}
      </span>
      <ExternalLink className="h-4 w-4 shrink-0 text-leaf-700" aria-hidden />
    </a>
  )
}

function Locked() {
  return (
    <>
      <Head title={t('messages.page_title')} />
      <CompanionEmpty
        title={t('messages.locked.title')}
        why={t('messages.locked.body')}
        action={<ButtonLink href="/billing?plan=atelier&return_to=/messages">{t('messages.locked.action')}</ButtonLink>}
      />
    </>
  )
}

function MessagesPage({ initial, selected, focus }: { initial: RoomsData | null; selected: string | null; focus: number | null }) {
  const user = usePage<SharedProps>().props.currentUser
  const { rooms, refresh } = useRooms(initial, { scope: selected?.startsWith('client:') ? `?with=${selected.slice(7)}` : '' })
  const [filter, setFilter] = useState<RoomFilter>('all')
  const [focusId, setFocusId] = useState<number | null>(focus)
  const [dialog, setDialog] = useState<{ team: TeamRooms; channel?: ChannelRoom } | null>(null)
  const [aside, setAside] = useState(false)
  // What the conversation holds, for the places drawn beside it.
  const [comments, setComments] = useState<{ key: string; list: CommentData[] }>({ key: '', list: [] })
  const room = useMemo(() => allRooms(rooms).find((r) => r.key === selected) ?? null, [rooms, selected])
  const team = rooms?.teams.find((entry) => entry.id === room?.teamId)
  const { context, refresh: refreshContext } = useProjectContext(room)
  const clients = useClientGuests(room, refresh)
  const project = projectOf(rooms, room)

  // The address follows without asking the server again: the list is here,
  // and the conversation loads itself.
  const open = useCallback((url: string, key: string | null) => {
    setFocusId(null)
    setAside(false)
    router.push({ url, props: (props) => ({ ...props, selected: key, focus: null }), preserveState: true, preserveScroll: true })
  }, [])

  function openMessage(id: number) {
    setAside(false)
    setFocusId(id)
  }

  const beside = room && (room.type === 'map'
    ? <ProjectContext room={room} comments={comments.key === room.key ? comments.list : []} context={context} onOpenMessage={openMessage} onChanged={() => { refreshContext(); refresh() }} />
    : room.type === 'client'
    ? <ClientContext room={room} clients={clients} comments={comments.key === room.key ? comments.list : []} context={context} onOpenMessage={openMessage} />
    : <ChannelContext room={room} team={team} />)
  const empty = rooms && allRooms(rooms).length === 0 && rooms.requests.length === 0

  return (
    <div className="flex h-full min-h-0" data-private>
      <Head title={room ? `${room.name} · ${t('messages.page_title')}` : t('messages.page_title')} />

      <section aria-label={t('messages.title')} className={clsx('min-h-0 w-full flex-col border-loam-200 bg-loam-50 md:flex md:w-80 md:shrink-0 md:border-r', selected ? 'hidden' : 'flex')}>
        <div className="space-y-3 px-5 pb-3 pt-5">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-serif text-3xl font-semibold text-loam-950">{t('messages.title')}</h1>
            <HelpButton slug="messages-et-canaux" iconOnly />
          </div>
          <Segmented
            value={filter}
            onChange={setFilter}
            label={t('messages.filters.label')}
            className="!grid w-full"
            options={[{ value: 'all', label: t('messages.filters.all') }, { value: 'unread', label: t('messages.filters.unread') }, { value: 'mine', label: t('messages.filters.mine') }]}
          />
        </div>
        <nav aria-label={t('messages.title')} className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-4">
          {rooms?.hub && <HubNote hub={rooms.hub} />}
          {rooms && <RoomList rooms={rooms} filter={filter} selected={selected} onPick={(r) => open(r.url, r.key)} onNewChannel={(entry) => setDialog({ team: entry })} />}
        </nav>
        {user && <MyBar user={user} docked />}
      </section>

      <main className={clsx('min-h-0 min-w-0 flex-1 flex-col bg-white md:flex', selected ? 'flex' : 'hidden')}>
        {room ? (
          <RoomConversation
            key={room.key}
            room={room}
            context={context}
            clients={clients}
            focusId={focusId}
            onFocused={() => setFocusId(null)}
            onFieldChange={refreshContext}
            onComments={(list) => setComments({ key: room.key, list })}
            header={(live) => (
              <>
                <Header
                  room={room}
                  team={team}
                  live={live}
                  onBack={() => open('/messages', null)}
                  onMore={() => setAside(true)}
                  onSettings={room.type === 'channel' && room.manageable && team ? () => setDialog({ team, channel: room }) : undefined}
                />
                {project && room.type !== 'channel' && <SideSwitch project={project} side={room.type} onSwitch={(side) => open(side.url, side.key)} />}
              </>
            )}
          />
        ) : (
          <div className="m-auto max-w-lg px-6">
            {empty ? (
              <CompanionEmpty title={t('messages.empty.title')} why={t('messages.empty.body')} action={<ButtonLink href="/maps">{t('messages.empty.action')}</ButtonLink>} />
            ) : (
              <CompanionEmpty title={t('messages.choose.title')} why={t('messages.choose.body')} />
            )}
          </div>
        )}
      </main>

      {room && <aside className="hidden min-h-0 w-80 shrink-0 overflow-y-auto border-l border-loam-200 bg-loam-50 p-5 xl:block">{beside}</aside>}
      {room && <Sheet open={aside} onClose={() => setAside(false)} title={room.name}>{beside}</Sheet>}

      {dialog && (
        <ChannelDialog
          key={dialog.channel?.key ?? `new-${dialog.team.id}`}
          team={dialog.team}
          channel={dialog.channel}
          me={user?.id ?? null}
          onClose={() => setDialog(null)}
          onSaved={(created) => {
            setDialog(null)
            // A new channel is not in the list yet: the server's page brings both.
            if (created) router.visit(created.url)
            else router.reload()
          }}
        />
      )}
    </div>
  )
}

function Header({ room, team, live, onBack, onMore, onSettings }: {
  room: RoomSummary
  team: TeamRooms | undefined
  live: Room
  onBack: () => void
  onMore: () => void
  onSettings?: () => void
}) {
  const people = room.type === 'channel' && room.memberIds ? room.memberIds.length : team?.members.length ?? 0
  const sub = room.type === 'client'
    ? room.address
    : room.type === 'map'
    ? [room.address, t('collab.chat.members', { count: (live.thread?.members.filter((m) => !m.agent).length ?? 0) + 1 })].filter(Boolean).join(' · ')
    : [room.restricted ? t('messages.private') : t('messages.channel.whole_team', { name: room.teamName ?? '' }), t('messages.channel.people', { count: people })].join(' · ')
  return (
    <header className="flex items-center gap-2 border-b border-loam-100 px-3 py-3 md:gap-3 md:px-6">
      <IconButton label={t('messages.back')} className="md:!hidden" onClick={onBack}><ArrowLeft /></IconButton>
      {room.type !== 'channel'
        ? <RoomOutline boundary={room.boundary} className="h-9 w-9" />
        : room.restricted ? <Lock className="h-6 w-6 shrink-0 text-prune-500" aria-hidden /> : <Hash className="h-6 w-6 shrink-0 text-prune-500" aria-hidden />}
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-serif text-xl font-semibold leading-tight text-loam-950 md:text-2xl">{room.name}</h2>
        <p className="truncate text-sm text-loam-600">{sub}</p>
      </div>
      {live.thread && <ChatNotifyMenu level={live.thread.level ?? (live.thread.subscribed ? 'all' : 'mentions')} onChange={(level) => void live.changeLevel(level)} />}
      {onSettings && <IconButton label={t('messages.channel.settings')} onClick={onSettings}><Settings2 /></IconButton>}
      {room.type !== 'channel' && <span className="hidden sm:block"><OpenMapLink mapId={room.id} /></span>}
      <IconButton label={room.type !== 'channel' ? t('messages.more') : t('messages.channel.members')} className="xl:!hidden" onClick={onMore}><PanelRight /></IconButton>
    </header>
  )
}
