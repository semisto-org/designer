import clsx from 'clsx'
import { Segmented } from '@/components/ui/Segmented'
import { t } from '@/lib/i18n'
import type { ProjectRoom, RoomSummary } from '@/types/messages'
import { clientRoom } from './rooms'
import { listNames } from './useClientGuests'

/**
 * « Équipe / Avec le client »: the two sides of a project, under the header
 * of its conversation. On the client's side the strip turns amber and says
 * who reads: nobody writes to a client by mistake.
 */
export function SideSwitch({ project, side, onSwitch }: { project: ProjectRoom; side: 'map' | 'client'; onSwitch: (room: RoomSummary) => void }) {
  const client = clientRoom(project)
  if (!client) return null
  const waiting = side === 'map' ? client.unread : project.unread
  const label = (name: string, other: boolean) => (other && waiting > 0 ? `${name} · ${waiting}` : name)
  const people = client.people
  return (
    <div className={clsx('flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b px-4 py-2 transition-colors duration-300 md:px-6', side === 'client' ? 'border-humus-200 bg-humus-50' : 'border-loam-100')}>
      <Segmented
        value={side}
        label={t('messages.client.switch')}
        onChange={(value) => { if (value !== side) onSwitch(value === 'client' ? client : project) }}
        options={[
          { value: 'map', label: label(t('messages.client.team'), side === 'client') },
          { value: 'client', label: label(t('messages.client.client'), side === 'map'), tone: 'humus' },
        ]}
      />
      {side === 'client' && (
        <p className="min-w-48 flex-1 text-sm text-humus-900">
          {people.length > 0 ? t('messages.client.band', { count: people.length, names: listNames(people) }) : t('messages.client.band.nobody')}
        </p>
      )}
    </div>
  )
}
