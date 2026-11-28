import { Avatar } from '@/collab/Avatar'
import { colorFor } from '@/collab/presence/presence'
import { whereLabel } from '@/collab/presence/PresenceAvatars'
import { t } from '@/lib/i18n'
import { usePeopleOn } from './peopleOnMaps'

/**
 * On a map's card in « Mes cartes »: the faces of the people working on it
 * right now, ringed in their colour (the same as on the map), with where
 * they are on hover.
 */
export function PeopleOnMap({ mapId }: { mapId: number }) {
  const people = usePeopleOn(mapId)
  if (people.length === 0) return null
  const names = people.map((p) => p.name.split(' ')[0]).join(', ')
  const label = t('live.presence.on_this_map', { names })
  return (
    <span role="img" aria-label={label} title={label} className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5 rounded-full bg-white/90 py-0.5 pr-2.5 pl-0.5 shadow-sm print:hidden">
      <span className="flex -space-x-1.5">
        {people.slice(0, 4).map((p) => (
          <span key={p.id} title={`${p.name}, ${whereLabel(p.page)}`} className="block rounded-full p-0.5" style={{ backgroundColor: colorFor(p.id) }}>
            <Avatar name={p.name} url={p.avatarUrl} className="h-6 w-6 ring-1 ring-white" />
          </span>
        ))}
      </span>
      <span className="flex items-center gap-1 text-sm font-medium text-loam-700">
        <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-leaf-500 motion-reduce:animate-none" />
        {t('live.presence.now', { names })}
      </span>
    </span>
  )
}
