import { Link2, UserMinus, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Avatar } from '@/collab/Avatar'
import { Button } from '@/components/ui/Button'
import { confirmAction } from '@/components/ui/confirm'
import { IconButton } from '@/components/ui/IconButton'
import { toast } from '@/components/ui/toast'
import { t } from '@/lib/i18n'
import { relativeTime } from '@/lib/relativeTime'
import type { CommentData } from '@/types/collab'
import type { ClientGuest, ClientRoom, ProjectContextData } from '@/types/messages'
import { GuestForm } from './InviteClient'
import { Heading, Places } from './RoomContext'
import type { ClientGuests } from './useClientGuests'

/** Beside the conversation with a project's client: who they are, whether they came, and the spots they showed. */
export function ClientContext({ room, clients, comments, context, onOpenMessage }: {
  room: ClientRoom
  clients: ClientGuests
  comments: CommentData[]
  context: ProjectContextData | null
  onOpenMessage: (id: number) => void
}) {
  const [adding, setAdding] = useState(false)
  const guests = clients.data?.guests ?? []
  return (
    <div className="space-y-6">
      {guests.length > 0 && (
        <section className="space-y-3" aria-label={t('messages.client.people.title')}>
          <Heading>{t('messages.client.people.title')}</Heading>
          <ul className="space-y-3">
            {guests.map((guest) => <Guest key={guest.id} guest={guest} clients={clients} canEdit={room.open} />)}
          </ul>
          {room.open && (adding ? (
            <div className="rounded-2xl bg-white p-4 ring-1 ring-loam-200">
              <GuestForm mapName={room.name} clients={clients} submitLabel={t('messages.client.invite.add_submit')} onDone={() => setAdding(false)} />
            </div>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" aria-hidden />{t('messages.client.people.add')}</Button>
          ))}
        </section>
      )}
      <Places room={room} comments={comments} areaM2={context?.map.areaM2 ?? null} onOpenMessage={onOpenMessage} />
    </div>
  )
}

function Guest({ guest, clients, canEdit }: { guest: ClientGuest; clients: ClientGuests; canEdit: boolean }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(guest.path, window.location.origin).toString())
      toast(t('messages.client.people.copied', { name: guest.name }), { tone: 'success' })
    } catch {
      toast(t('collab.network_error'), { tone: 'error' })
    }
  }

  async function remove() {
    if (!(await confirmAction({ title: t('messages.client.people.remove_confirm', { name: guest.name }), body: t('messages.client.people.remove_body'), confirmLabel: t('messages.client.people.remove'), tone: 'danger' }))) return
    try {
      await clients.remove(guest.id)
    } catch (error) {
      toast((error as Error).message, { tone: 'error' })
    }
  }

  return (
    <li className="flex items-start gap-2.5 text-sm">
      <Avatar name={guest.name} />
      <div className="min-w-0 flex-1">
        <p className="text-loam-900"><span className="font-medium">{guest.name}</span> · {t('messages.client.people.client')}</p>
        <p className="truncate text-loam-600" title={guest.email}>{guest.email}</p>
        <p className="text-loam-600">{guest.lastSeenAt ? t('messages.client.people.opened', { when: relativeTime(guest.lastSeenAt) }) : t('messages.client.people.not_opened')}</p>
        {!guest.emails && <p className="text-humus-800">{t('messages.client.people.no_emails')}</p>}
      </div>
      <IconButton size="sm" label={t('messages.client.people.copy')} onClick={() => void copy()}><Link2 /></IconButton>
      {canEdit && <IconButton size="sm" tone="danger" label={t('messages.client.people.remove')} onClick={() => void remove()}><UserMinus /></IconButton>}
    </li>
  )
}
