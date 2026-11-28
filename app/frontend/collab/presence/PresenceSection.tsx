import clsx from 'clsx'
import type { ReactNode } from 'react'
import { Avatar } from '@/collab/Avatar'
import { t } from '@/lib/i18n'
import { colorFor, peopleOf, setHere, usePresence } from './presence'

/**
 * A part of a page that several people may work on at once (a card of the
 * offer, a section of a sheet): touching it tells the others « I am here »,
 * and whoever else is in it shows as a ring of their colour with their face
 * on its corner. The page must have joined the map's presence (its header's
 * faces do). `id` is unique within the page.
 */
export function PresenceSection({ page, id, children, className }: { page: string; id: string; children: ReactNode; className?: string }) {
  const focus = `section:${id}`
  const { peers } = usePresence()
  const here = peopleOf(peers, page).filter((p) => p.page === page && p.focus === focus)
  const mark = () => setHere({ focus })
  const color = here[0] && colorFor(here[0].user.id)

  return (
    <div
      data-presence={focus}
      onFocusCapture={mark}
      onPointerDownCapture={mark}
      className={clsx('relative rounded-2xl transition-shadow duration-200', className)}
      style={color ? { boxShadow: `0 0 0 2px ${color}` } : undefined}
    >
      {children}
      {here.length > 0 && (
        <span className="pointer-events-none absolute -top-3 right-4 z-10 flex items-center gap-1.5 print:hidden">
          <span className="hidden rounded-full px-2 py-0.5 text-sm font-semibold text-white shadow sm:inline" style={{ backgroundColor: color }}>
            {t('live.presence.working_here', { name: here.map((p) => p.user.name.split(' ')[0]).join(', ') })}
          </span>
          <span className="flex -space-x-1.5">
            {here.map((p) => (
              <span key={p.client} title={p.user.name} className="block rounded-full p-0.5 shadow-sm" style={{ backgroundColor: colorFor(p.user.id) }}>
                <Avatar name={p.user.name} url={p.user.avatarUrl} className="h-6 w-6 ring-1 ring-white" />
              </span>
            ))}
          </span>
        </span>
      )}
    </div>
  )
}
