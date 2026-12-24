import { ArrowUpRight, Footprints, Navigation } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from '@inertiajs/react'
import { Avatar } from '@/collab/Avatar'
import { ButtonLink } from '@/components/ui/Button'
import { RowButton } from '@/components/ui/RowButton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { formatArea, t } from '@/lib/i18n'
import { directionsUrl } from '@/territories/tour'
import type { CommentData } from '@/types/collab'
import type { ChannelRoom, ClientRoom, ContextTask, ProjectContextData, ProjectRoom, TeamRooms } from '@/types/messages'
import { PlacesSketch, type SpokenPlace } from './Outline'
import { shortDay } from './when'

const MAX_PLACES = 9

/** The last spots pinned in the conversation, numbered in the order they were said. */
function spokenPlaces(comments: CommentData[]): SpokenPlace[] {
  return comments.filter((comment) => comment.location).slice(-MAX_PLACES).map((comment, i) => ({
    messageId: comment.id,
    location: comment.location as [number, number],
    number: i + 1,
    label: comment.body ? `${comment.author.name} : ${comment.body}` : comment.author.name,
  }))
}

/** The place itself, with the spots the messages are pinned to, and the way there. */
export function Places({ room, comments, areaM2, onOpenMessage }: {
  room: ProjectRoom | ClientRoom
  comments: CommentData[]
  areaM2: number | null
  onOpenMessage: (id: number) => void
}) {
  const places = spokenPlaces(comments)
  if (!room.boundary && places.length === 0) return null
  const center: [number, number] | null = room.bbox ? [(room.bbox[0] + room.bbox[2]) / 2, (room.bbox[1] + room.bbox[3]) / 2] : places[0]?.location ?? null
  return (
    <section className="space-y-3" aria-label={t('messages.project.places')}>
      {places.length > 0 && <Heading>{t('messages.project.places')}</Heading>}
      <PlacesSketch name={room.name} boundary={room.boundary} places={places} onOpen={(place) => onOpenMessage(place.messageId)} />
      <div className="flex items-center justify-between gap-2 text-sm text-loam-600">
        <span>{areaM2 ? formatArea(areaM2) : ''}</span>
        {center && (
          <a href={directionsUrl(center)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 font-medium text-prune-700 hover:underline">
            <Navigation className="h-4 w-4" aria-hidden />{t('messages.project.go')}
          </a>
        )}
      </div>
    </section>
  )
}

/**
 * Beside a project's conversation, what it is about: the place itself with
 * the spots spoken of, what to go and see there, and what comes next.
 */
export function ProjectContext({ room, comments, context, onOpenMessage, onChanged }: {
  room: ProjectRoom
  comments: CommentData[]
  context: ProjectContextData | null
  onOpenMessage: (id: number) => void
  onChanged: () => void
}) {
  return (
    <div className="space-y-6">
      <Places room={room} comments={comments} areaM2={context?.map.areaM2 ?? null} onOpenMessage={onOpenMessage} />

      {context && (
        <section className="space-y-2" aria-label={t('messages.field.title')}>
          <Heading><Footprints className="h-5 w-5 text-humus-600" aria-hidden />{t('messages.field.title')}</Heading>
          {context.fieldChecks.length === 0 ? (
            <p className="text-sm text-loam-600">{t('messages.field.empty')}</p>
          ) : (
            <>
              <ul className="space-y-1">
                {context.fieldChecks.map((task) => (
                  <FieldCheck key={task.id} mapId={room.id} task={task} canEdit={context.map.canEdit} onOpenMessage={onOpenMessage} onSeen={onChanged} />
                ))}
              </ul>
              <p className="text-sm text-loam-500">{t('messages.field.footnote')}</p>
            </>
          )}
        </section>
      )}

      {context && context.nextTasks.length > 0 && (
        <section className="space-y-2" aria-label={t('messages.project.next')}>
          <Heading>{t('messages.project.next')}</Heading>
          <ul className="space-y-1.5 text-sm">
            {context.nextTasks.map((task) => (
              <li key={task.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-loam-800">{task.title}</span>
                {task.dueOn && <span className="shrink-0 text-loam-500">{shortDay(task.dueOn)}</span>}
              </li>
            ))}
          </ul>
          <Link href={`/maps/${room.id}/tasks`} className="inline-flex items-center gap-1 text-sm font-medium text-prune-700 hover:underline">
            {t('messages.project.all_tasks')}<ArrowUpRight className="h-4 w-4" aria-hidden />
          </Link>
        </section>
      )}
    </div>
  )
}

function FieldCheck({ mapId, task, canEdit, onOpenMessage, onSeen }: {
  mapId: number
  task: ContextTask & { commentId: number | null }
  canEdit: boolean
  onOpenMessage: (id: number) => void
  onSeen: () => void
}) {
  const [seen, setSeen] = useState(false)
  async function markSeen() {
    setSeen(true)
    try {
      await api(`/maps/${mapId}/tasks/${task.id}`, { method: 'PATCH', body: { task: { completed: true } } })
      onSeen()
    } catch (error) {
      setSeen(false)
      toast((error as Error).message, { tone: 'error' })
    }
  }
  return (
    <li className="flex items-start gap-2.5">
      <input
        type="checkbox"
        className="mt-1 h-5 w-5 shrink-0 rounded border-loam-300 text-leaf-600"
        checked={seen}
        disabled={!canEdit || seen}
        aria-label={t('messages.field.check', { title: task.title })}
        onChange={() => void markSeen()}
      />
      {task.commentId ? (
        <RowButton className="px-1 py-0.5 text-sm text-loam-800" onClick={() => onOpenMessage(task.commentId as number)}>{task.title}</RowButton>
      ) : <span className="px-1 py-0.5 text-sm text-loam-800">{task.title}</span>}
    </li>
  )
}

/** Beside a team's channel: who reads it. */
export function ChannelContext({ room, team }: { room: ChannelRoom; team: TeamRooms | undefined }) {
  const members = team?.members.filter((member) => !room.restricted || room.memberIds?.includes(member.id)) ?? []
  return (
    <div className="space-y-4">
      {room.general && <p className="text-sm text-loam-600">{t('messages.channel.general_intro')}</p>}
      <section className="space-y-2" aria-label={t('messages.channel.members')}>
        <Heading>{t('messages.channel.members')}</Heading>
        <ul className="space-y-2">
          {members.map((member) => (
            <li key={member.id} className="flex items-center gap-2.5 text-sm text-loam-800">
              <Avatar name={member.name} url={member.avatarUrl} />{member.name}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

export const Heading = ({ children }: { children: ReactNode }) => (
  <h3 className="flex items-center gap-2 font-serif text-lg font-semibold text-loam-900">{children}</h3>
)

export const OpenMapLink = ({ mapId }: { mapId: number }) => (
  <ButtonLink href={`/maps/${mapId}`} variant="secondary" size="sm">{t('messages.project.open_map')}</ButtonLink>
)
