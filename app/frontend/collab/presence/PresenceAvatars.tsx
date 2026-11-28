import { router, usePage } from '@inertiajs/react'
import clsx from 'clsx'
import { Eye, EyeOff, LocateFixed, LocateOff, MousePointer2, ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Avatar } from '@/collab/Avatar'
import { mapViewHref, type MapViewKey } from '@/components/map_views/MapViews'
import { IconButton } from '@/components/ui/IconButton'
import { MenuItem } from '@/components/ui/MenuItem'
import { t } from '@/lib/i18n'
import type { SharedProps } from '@/types'
import { colorFor, follow, joinPresence, peopleOf, toggleCursor, usePresence, type Peer } from './presence'

const SHOWN = 4
const VIEW_KEYS: MapViewKey[] = ['map', 'project', 'palette', 'implementation', 'tasks', 'photos', 'documents', 'finances', 'offer', 'time', 'forms', 'ai_journal']

export function whereLabel(page: string) {
  if (page === 'map') return t('live.presence.here_on_map')
  const key = VIEW_KEYS.includes(page as MapViewKey) ? page : 'map'
  return t('live.presence.here_on_view', { view: t(`map_views.views.${key}`) })
}

/**
 * The faces of the people on this map right now, each ringed with their
 * colour. A click opens what one can do with them: follow their view, show
 * their cursor (from the map), or join them on the view they are on.
 * Joins the map's presence for the page (`page`: « map », « palette »…).
 */
export function PresenceAvatars({ mapId, page, selectedName }: { mapId: number; page: string; selectedName?: (peer: Peer) => string | null }) {
  const userId = usePage<SharedProps>().props.currentUser?.id
  useEffect(() => (userId == null ? undefined : joinPresence(mapId, page, userId)), [mapId, page, userId])
  const { peers, following, cursors } = usePresence()
  const people = peopleOf(peers, page)
  const [open, setOpen] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node)) setOpen(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  if (people.length === 0) return null
  const shown = people.slice(0, SHOWN)
  const hidden = people.length - shown.length
  const peer = people.find((p) => p.client === open) ?? null

  return (
    <div ref={box} className="relative flex items-center print:hidden" role="group" aria-label={t('live.presence.label')}>
      <div className="flex items-center -space-x-1.5">
        {shown.map((p) => (
          <IconButton
            key={p.client}
            size="sm"
            label={`${p.user.name}, ${whereLabel(p.page)}`}
            aria-haspopup="menu"
            aria-expanded={open === p.client}
            onClick={() => setOpen((c) => (c === p.client ? null : p.client))}
            className={clsx('relative bg-white p-0.5 hover:bg-white', p.page !== page && 'opacity-70')}
          >
            <span className="block rounded-full p-0.5" style={{ backgroundColor: colorFor(p.user.id) }}>
              <Avatar name={p.user.name} url={p.user.avatarUrl} className="h-6 w-6 ring-1 ring-white" />
            </span>
            {following === p.client && <span aria-hidden className="absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-prune-600 text-white ring-2 ring-white"><Eye className="!h-2.5 !w-2.5" /></span>}
          </IconButton>
        ))}
      </div>
      {hidden > 0 && <span className="ml-1.5 text-sm text-loam-500">{t('live.presence.more', { count: hidden })}</span>}

      {peer && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl bg-white p-1.5 text-sm shadow-lg ring-1 ring-loam-900/10">
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            <span className="block rounded-full p-0.5" style={{ backgroundColor: colorFor(peer.user.id) }}>
              <Avatar name={peer.user.name} url={peer.user.avatarUrl} className="h-8 w-8 ring-1 ring-white" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold text-loam-900">{peer.user.name}</p>
              <p className="truncate text-loam-500">
                {(selectedName && peer.page === page && selectedName(peer)) || whereLabel(peer.page)}
              </p>
            </div>
          </div>
          {page === 'map' && peer.page === 'map' ? (
            <>
              <MenuItem onClick={() => { follow(following === peer.client ? null : peer.client); setOpen(null) }}>
                {following === peer.client ? <LocateOff /> : <LocateFixed />}
                {t(following === peer.client ? 'live.presence.unfollow' : 'live.presence.follow')}
              </MenuItem>
              <MenuItem onClick={() => { toggleCursor(peer.client); setOpen(null) }}>
                {cursors.includes(peer.client) ? <EyeOff /> : <MousePointer2 />}
                {t(cursors.includes(peer.client) ? 'live.presence.cursor_hide' : 'live.presence.cursor_show')}
              </MenuItem>
            </>
          ) : peer.page !== page ? (
            <MenuItem onClick={() => { setOpen(null); router.visit(mapViewHref(mapId, (VIEW_KEYS.includes(peer.page as MapViewKey) ? peer.page : 'map') as MapViewKey)) }}>
              <ArrowRight />
              {t('live.presence.join', { view: t(`map_views.views.${VIEW_KEYS.includes(peer.page as MapViewKey) ? peer.page : 'map'}`) })}
            </MenuItem>
          ) : null}
          {page !== 'map' && peer.page === page && <p className="px-2.5 pb-1.5 text-loam-500">{t('live.presence.follow_hint')}</p>}
        </div>
      )}
    </div>
  )
}

/**
 * Tiny faces next to a line (a species in the palette) that someone else
 * has open right now on the same page: « Chris regarde le noyer ».
 */
export function FocusFaces({ page, focus }: { page: string; focus: string }) {
  const { peers } = usePresence()
  const here = peopleOf(peers, page).filter((p) => p.page === page && p.focus === focus)
  if (here.length === 0) return null
  return (
    <span className="inline-flex shrink-0 items-center -space-x-1 print:hidden">
      {here.map((p) => (
        <span key={p.client} title={p.user.name} className="block rounded-full p-0.5" style={{ backgroundColor: colorFor(p.user.id) }}>
          <Avatar name={p.user.name} url={p.user.avatarUrl} className="h-5 w-5 ring-1 ring-white" />
        </span>
      ))}
    </span>
  )
}
