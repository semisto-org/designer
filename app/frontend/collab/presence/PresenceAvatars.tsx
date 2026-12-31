import { router, usePage } from '@inertiajs/react'
import clsx from 'clsx'
import { Eye, EyeOff, LocateFixed, LocateOff, MousePointer2, ArrowRight, Smartphone } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Avatar } from '@/collab/Avatar'
import { IconButton } from '@/components/ui/IconButton'
import { MenuItem } from '@/components/ui/MenuItem'
import { t } from '@/lib/i18n'
import type { SharedProps } from '@/types'
import { Button } from '@/components/ui/Button'
import { ConnectionState } from './ConnectionState'
import { pageHref, pageName, useFollowAlong } from './followAlong'
import { LookButton } from './look'
import { colorFor, follow, joinPresence, onTerrain, peopleOf, toggleCursor, usePresence, type Peer } from './presence'

const SHOWN = 4

export function whereLabel(page: string, device?: 'phone' | null) {
  if (device === 'phone') return t('live.presence.here_on_phone')
  if (page === 'map') return t('live.presence.here_on_map')
  if (page === 'relief') return t('live.presence.here_in_3d')
  return t('live.presence.here_on_view', { view: pageName(page) })
}

/**
 * The faces of the people on this map right now, each ringed with their
 * colour. A click opens what one can do with them: follow their view, show
 * their cursor (from the map), or join them on the view they are on.
 * Joins the map's presence for the page (`page`: « map », « palette »…).
 * `roomy`: 44 px for each face and button, where one works with a finger.
 */
export function PresenceAvatars({ mapId, page, selectedName, menuAlign = 'right', roomy }: { mapId: number; page: string; selectedName?: (peer: Peer) => string | null; menuAlign?: 'left' | 'right'; roomy?: boolean }) {
  const userId = usePage<SharedProps>().props.currentUser?.id
  useEffect(() => (userId == null ? undefined : joinPresence(mapId, page, userId)), [mapId, page, userId])
  const { peers, following, cursors } = usePresence()
  const people = peopleOf(peers, page)
  useFollowAlong(mapId, page)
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

  if (people.length === 0) return <ConnectionState />
  const shown = people.slice(0, SHOWN)
  const hidden = people.length - shown.length
  const peer = people.find((p) => p.client === open) ?? null
  const followed = following ? peers.find((p) => p.client === following) ?? null : null

  return (
    <div ref={box} className={clsx('relative flex items-center print:hidden', roomy ? 'gap-1 [&_[role=menuitem]]:min-h-[44px]' : 'gap-2')} role="group" aria-label={t('live.presence.label')}>
      <ConnectionState />
      <LookButton mapId={mapId} page={page} roomy={roomy} />
      <div className={clsx('flex items-center', !roomy && '-space-x-1.5')}>
        {shown.map((p) => (
          <IconButton
            key={p.client}
            size="sm"
            label={`${p.user.name}, ${whereLabel(p.page, p.device)}`}
            aria-haspopup="menu"
            aria-expanded={open === p.client}
            onClick={() => setOpen((c) => (c === p.client ? null : p.client))}
            className={clsx('p-0.5', roomy ? 'size-[44px]!' : 'relative bg-white hover:bg-white', p.page !== page && 'opacity-70')}
          >
            <span className={roomy ? 'relative' : 'contents'}>
              <span className="block rounded-full p-0.5" style={{ backgroundColor: colorFor(p.user.id) }}>
                <Avatar name={p.user.name} url={p.user.avatarUrl} className="h-6 w-6 ring-1 ring-white" />
              </span>
              {p.device === 'phone' && following !== p.client && <span aria-hidden className="absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-leaf-700 text-white ring-2 ring-white"><Smartphone className="!h-2.5 !w-2.5" /></span>}
              {following === p.client && <span aria-hidden className="absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-prune-600 text-white ring-2 ring-white"><Eye className="!h-2.5 !w-2.5" /></span>}
            </span>
          </IconButton>
        ))}
      </div>
      {hidden > 0 && <span className="ml-1.5 text-sm text-loam-500">{t('live.presence.more', { count: hidden })}</span>}

      {peer && (
        <div role="menu" className={clsx('absolute top-full z-50 mt-2 w-64', menuAlign === 'left' ? 'left-0' : 'right-0', 'rounded-xl bg-white p-1.5 text-sm shadow-lg ring-1 ring-loam-900/10')}>
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            <span className="block rounded-full p-0.5" style={{ backgroundColor: colorFor(peer.user.id) }}>
              <Avatar name={peer.user.name} url={peer.user.avatarUrl} className="h-8 w-8 ring-1 ring-white" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold text-loam-900">{peer.user.name}</p>
              <p className="truncate text-loam-500">
                {(selectedName && (peer.page === page || (onTerrain(page) && onTerrain(peer.page))) && selectedName(peer)) || whereLabel(peer.page, peer.device)}
              </p>
            </div>
          </div>
          {onTerrain(page) && onTerrain(peer.page) && peer.device !== 'phone' && (
            <MenuItem onClick={() => { toggleCursor(peer.client); setOpen(null) }}>
              {cursors.includes(peer.client) ? <EyeOff /> : <MousePointer2 />}
              {t(cursors.includes(peer.client) ? 'live.presence.cursor_hide' : 'live.presence.cursor_show')}
            </MenuItem>
          )}
          {onTerrain(page) && peer.page === page ? (
            <MenuItem onClick={() => { follow(following === peer.client ? null : peer.client); setOpen(null) }}>
              {following === peer.client ? <LocateOff /> : <LocateFixed />}
              {t(following === peer.client ? 'live.presence.unfollow' : 'live.presence.follow')}
            </MenuItem>
          ) : (
            <>
              <MenuItem onClick={() => { follow(following === peer.client ? null : peer.client); setOpen(null) }}>
                {following === peer.client ? <LocateOff /> : <LocateFixed />}
                {t(following === peer.client ? 'live.presence.unfollow' : 'live.presence.follow_along')}
              </MenuItem>
              {peer.page !== page && pageHref(mapId, peer.page) && (
                <MenuItem onClick={() => { setOpen(null); router.visit(pageHref(mapId, peer.page) ?? '') }}>
                  <ArrowRight />
                  {t('live.presence.join', { view: pageName(peer.page) })}
                </MenuItem>
              )}
              {following !== peer.client && <p className="px-2.5 pb-1.5 text-loam-500">{t('live.presence.follow_hint', { name: peer.user.name.split(' ')[0] })}</p>}
            </>
          )}
        </div>
      )}
      {page !== 'map' && followed && (
        // On the map, the map's own banner says it (PresenceOverlay). In 3D it stays above the years.
        <div className={clsx('pointer-events-none fixed inset-x-0 z-40', page === 'relief' ? 'bottom-44' : 'bottom-20', 'flex justify-center px-4')}>
          <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-white py-1 pl-3 pr-1 text-sm text-loam-800 shadow-lg ring-2" style={{ ['--tw-ring-color' as string]: colorFor(followed.user.id) }}>
            <Eye className="h-4 w-4 text-loam-500" aria-hidden />
            <span>{t('live.presence.following_along', { name: followed.user.name })}</span>
            <Button size="sm" variant="ghost" className={roomy ? 'min-h-[44px]' : undefined} onClick={() => follow(null)}>{t('live.presence.stop')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Tiny faces of the people who have that thing open right now (a species
 * in the palette, a section of the project sheet). By default on a phone
 * only, where wider screens show them in the margin (PresenceGutter);
 * `always`: on every screen.
 */
export function FocusFaces({ page, focus, always = false }: { page: string; focus: string; always?: boolean }) {
  const { peers } = usePresence()
  const here = peopleOf(peers, page).filter((p) => p.page === page && p.focus === focus)
  if (here.length === 0) return null
  return (
    <span className={clsx('inline-flex shrink-0 items-center -space-x-1 print:hidden', !always && 'sm:hidden')}>
      {here.map((p) => (
        <span key={p.client} title={p.user.name} className="block rounded-full p-0.5" style={{ backgroundColor: colorFor(p.user.id) }}>
          <Avatar name={p.user.name} url={p.user.avatarUrl} className="h-5 w-5 ring-1 ring-white" />
        </span>
      ))}
    </span>
  )
}

/**
 * Like Notion: in the margin left of a table, the faces of the people who
 * have a line open right now, level with that line, so the table itself is
 * left untouched. The lines carry `data-presence="row:…"`; the gutter
 * follows the frame as it scrolls. On a phone, where there is no margin,
 * FocusFaces shows them in the line instead.
 */
export function PresenceGutter({ frame, page }: { frame: RefObject<HTMLElement | null>; page: string }) {
  const { peers } = usePresence()
  const here = peopleOf(peers, page).filter((p) => p.page === page && p.focus)
  const [spots, setSpots] = useState<{ peer: Peer; top: number }[]>([])
  const key = here.map((p) => `${p.client}:${p.focus}`).join('|')

  useEffect(() => {
    const box = frame.current
    if (!box || here.length === 0) {
      setSpots([])
      return
    }
    const place = () => {
      const outer = box.parentElement?.getBoundingClientRect()
      const view = box.getBoundingClientRect()
      if (!outer) return
      const next: { peer: Peer; top: number }[] = []
      for (const peer of here) {
        const row = box.querySelector<HTMLElement>(`[data-presence="${CSS.escape(peer.focus!)}"]`)
        if (!row) continue
        const r = row.getBoundingClientRect()
        const middle = r.top + r.height / 2
        if (middle < view.top + 8 || middle > view.bottom - 8) continue
        next.push({ peer, top: middle - outer.top })
      }
      setSpots(next)
    }
    place()
    let frameId = 0
    const later = () => {
      cancelAnimationFrame(frameId)
      frameId = requestAnimationFrame(place)
    }
    box.addEventListener('scroll', later, { passive: true })
    window.addEventListener('resize', later)
    const observer = new ResizeObserver(later)
    observer.observe(box)
    return () => {
      cancelAnimationFrame(frameId)
      box.removeEventListener('scroll', later)
      window.removeEventListener('resize', later)
      observer.disconnect()
    }
  }, [frame, key])

  if (spots.length === 0) return null
  // Several people on one line: side by side, the margin grows leftwards.
  const byTop = new Map<number, Peer[]>()
  spots.forEach(({ peer, top }) => byTop.set(top, [...(byTop.get(top) ?? []), peer]))
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0 right-full mr-2 hidden w-0 sm:block print:hidden">
      {[...byTop.entries()].map(([top, people]) => (
        <span key={top} className="absolute right-0 flex -translate-y-1/2 items-center -space-x-1.5 transition-[top] duration-200" style={{ top }}>
          {people.map((p) => (
            <span key={p.client} title={p.user.name} className="block rounded-full p-0.5 shadow-sm" style={{ backgroundColor: colorFor(p.user.id) }}>
              <Avatar name={p.user.name} url={p.user.avatarUrl} className="h-6 w-6 ring-1 ring-white" />
            </span>
          ))}
        </span>
      ))}
    </div>
  )
}
