import { Link } from '@inertiajs/react'
import clsx from 'clsx'
import { Hash, Inbox, Lock, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import type { ChannelRoom, LastMessage, RoomsData, RoomSummary, TeamRooms } from '@/types/messages'
import { RoomOutline } from './Outline'
import { projectLine, sideToOpen, splitQuiet } from './rooms'
import { shortWhen } from './when'

export type RoomFilter = 'all' | 'unread' | 'mine'

/**
 * Every conversation of the person: the channels of their teams, one per
 * project, the requests that are not a map yet. Shared by « Messages » and
 * the switcher of a map's discussion (`compact`).
 */
export function RoomList({ rooms, filter, selected, onPick, onNewChannel, compact = false }: {
  rooms: RoomsData
  filter: RoomFilter
  selected: string | null
  onPick: (room: RoomSummary) => void
  onNewChannel?: (team: TeamRooms) => void
  compact?: boolean
}) {
  const [quietOpen, setQuietOpen] = useState(false)
  const keep = (room: RoomSummary) => filter === 'all' || room.key === selected || (filter === 'unread' ? room.unread > 0 : room.mentions > 0)
  const teams = rooms.teams.map((team) => ({ team, channels: team.channels.filter(keep) }))
    .filter(({ team, channels }) => channels.length > 0 || (filter === 'all' && team.channelsAllowed))
  // One line per project, for both its sides (« Équipe », « Avec le client »).
  const current = selected?.replace(/^client:/, 'map:') ?? null
  const projects = rooms.projects.map(projectLine).filter((room) => keep(room) || room.key === current)
  const { lively, quiet } = filter === 'all' ? splitQuiet(projects, current) : { lively: projects, quiet: [] }
  const requests = filter === 'all' && !compact ? rooms.requests : []
  const nothing = filter !== 'all' && !teams.some(({ channels }) => channels.some((c) => c.key !== selected)) && !projects.some((p) => p.key !== current)

  return (
    <div className="space-y-5">
      {nothing && <p className="px-2 pt-2 text-sm text-loam-600">{t(filter === 'unread' ? 'messages.all_read' : 'messages.nothing_for_you')}</p>}
      {teams.map(({ team, channels }) => (
        <TeamSection key={team.id} team={team} channels={channels} selected={selected} onPick={onPick} onNew={onNewChannel && team.channelsAllowed ? () => onNewChannel(team) : undefined} />
      ))}
      {projects.length > 0 && (
        <section aria-label={t('messages.projects')}>
          <SectionTitle>{t('messages.projects')}</SectionTitle>
          <ul>
            {[...lively, ...(quietOpen ? quiet : [])].map((room) => (
              <li key={room.key}>
                <Row
                  room={room}
                  selected={room.key === current}
                  onPick={() => onPick(sideToOpen(rooms.projects.find((project) => project.key === room.key) ?? room))}
                  icon={<RoomOutline boundary={room.boundary} lively={room.unread > 0} />}
                />
              </li>
            ))}
          </ul>
          {quiet.length > 0 && (
            <Button variant="ghost" size="sm" className="mt-1 !font-medium !text-loam-600" aria-expanded={quietOpen} onClick={() => setQuietOpen((open) => !open)}>
              {quietOpen ? t('messages.quiet_hide') : t('messages.quiet', { count: quiet.length })}
            </Button>
          )}
        </section>
      )}
      {requests.length > 0 && (
        <section aria-label={t('messages.requests')}>
          <SectionTitle>{t('messages.requests')}</SectionTitle>
          <ul>
            {requests.map((request) => (
              <li key={request.id}>
                <Link href={request.url} className="flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-loam-100">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-humus-50 text-humus-800"><Inbox className="h-5 w-5" aria-hidden /></span>
                  <RowText name={request.name} last={request.last} fallback={request.address ?? request.teamName} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function TeamSection({ team, channels, selected, onPick, onNew }: {
  team: TeamRooms
  channels: ChannelRoom[]
  selected: string | null
  onPick: (room: RoomSummary) => void
  onNew?: () => void
}) {
  const [archivedOpen, setArchivedOpen] = useState(false)
  const archived = channels.filter((channel) => channel.archived && channel.key !== selected)
  const shown = channels.filter((channel) => !archived.includes(channel))
  return (
    <section aria-label={t('messages.team_section', { name: team.name })}>
      <div className="flex items-center justify-between gap-2">
        <SectionTitle>{t('messages.team_section', { name: team.name })}</SectionTitle>
        {onNew && <IconButton size="sm" label={t('messages.form.new')} onClick={onNew}><Plus /></IconButton>}
      </div>
      <ul>
        {[...shown, ...(archivedOpen ? archived : [])].map((channel) => (
          <li key={channel.key}>
            <Row
              room={channel}
              selected={channel.key === selected}
              onPick={() => onPick(channel)}
              icon={channel.restricted
                ? <Lock className="mx-2.5 h-5 w-5 shrink-0 text-prune-500" aria-label={t('messages.private')} />
                : <Hash className="mx-2.5 h-5 w-5 shrink-0 text-prune-500" aria-hidden />}
            />
          </li>
        ))}
      </ul>
      {archived.length > 0 && (
        <Button variant="ghost" size="sm" className="mt-1 !font-medium !text-loam-600" aria-expanded={archivedOpen} onClick={() => setArchivedOpen((open) => !open)}>
          {archivedOpen ? t('messages.archived_hide') : t('messages.archived', { count: archived.length })}
        </Button>
      )}
    </section>
  )
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="min-w-0 truncate px-2.5 py-1 font-sans text-sm font-semibold text-loam-600">{children}</h2>
}

function Row({ room, icon, selected, onPick }: { room: RoomSummary; icon: ReactNode; selected: boolean; onPick: () => void }) {
  return (
    <RowButton aria-current={selected ? 'true' : undefined} onClick={onPick} className={clsx('!items-center px-2.5 py-2', selected ? '!bg-prune-100' : 'hover:!bg-loam-100')}>
      {icon}
      <RowText name={room.name} last={room.last} unread={room.unread} mentions={room.mentions} />
    </RowButton>
  )
}

function RowText({ name, last, unread = 0, mentions = 0, fallback }: { name: string; last: LastMessage | null; unread?: number; mentions?: number; fallback?: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-baseline gap-2">
        <span className={clsx('min-w-0 flex-1 truncate text-loam-900', unread > 0 && 'font-semibold')}>{name}</span>
        {last && <span className="shrink-0 text-sm text-loam-500">{shortWhen(last.at)}</span>}
      </span>
      <span className="flex items-center gap-2 text-sm text-loam-600">
        <span className="min-w-0 flex-1 truncate">
          {last ? `${last.mine ? t('messages.you') : last.author ?? '…'} : ${last.body}` : fallback ?? t('messages.no_message')}
        </span>
        <UnreadBadge unread={unread} mentions={mentions} />
      </span>
    </span>
  )
}

export function UnreadBadge({ unread, mentions }: { unread: number; mentions: number }) {
  if (unread === 0) return null
  return (
    <span
      className={clsx('shrink-0 rounded-full px-2 text-center text-sm font-semibold', mentions > 0 ? 'bg-humus-300 text-loam-950' : 'bg-prune-600 text-white')}
      aria-label={t('collab.chat.unread', { count: unread })}
    >
      {mentions > 0 ? `@ ${unread}` : unread}
    </span>
  )
}
