// Working together in the 3D view, as on the map (collab/presence): the
// faces of the people there, what each selected ringed in their colour on
// the relief, « Suivre sa vue », their cursor on the ground, « Regarde ici ».
// Someone on the 2D map is on the same terrain: their selection, their
// cursor and what they point at show here, and ours show there.

import { useEffect, useRef, useState, type RefObject } from 'react'
import { MousePointer2 } from 'lucide-react'
import { toast } from '@/components/ui/toast'
import { t } from '@/lib/i18n'
import { onLookPoint } from '@/collab/presence/look'
import { PresenceAvatars } from '@/collab/presence/PresenceAvatars'
import { colorFor, follow, getPresence, onPeerMove, onTerrain, peopleOf, sendMove, setHere, toggleCursor, usePresence, wants, type Look, type Peer } from '@/collab/presence/presence'
import type { ReliefController } from './controller.ts'
import { newcomers, saysCursor, type Together } from './together.ts'
import { shareFor, type SharedView } from './sharedView.ts'

const CURSOR_STALE_MS = 30_000
const LOOK_MS = 8_000
/** How often this tab's view and cursor go to whoever asked (ms). */
const VIEW_EVERY = 150
const CURSOR_EVERY = 100
/** The share of the way to the followed view made at each frame, at 60 a second. */
const FOLLOW_SHARE = 0.18

const first = (name: string) => name.split(' ')[0]
type Spot = { x: number; y: number; altitude: number }

export function ReliefPresence({ mapId, controller, scene, selectedId, nameOf, version, hidden, together, menuAlign = 'left', className }: {
  mapId: number
  controller: RefObject<ReliefController | null>
  /** The element the 3D is drawn in: its pointer is ours. */
  scene: RefObject<HTMLDivElement | null>
  /** The element whose sheet is open. */
  selectedId: number | null
  nameOf: (id: number) => string | null
  /** Changes with what the 3D shows. */
  version: unknown
  /** While presenting, the scene is the client's. */
  hidden: boolean
  /** With the hand that draws: what one holds, the year and the season travel too, and cursors show by themselves. */
  together?: Together | null
  /** The side the menus open from. */
  menuAlign?: 'left' | 'right'
  className?: string
}) {
  const { peers, following, cursors, watchers } = usePresence()
  const shared = useRef(together)
  shared.current = together
  useEffect(() => { setHere({ selectedId }) }, [selectedId])

  // What the others selected, on the map or here.
  const others = peopleOf(peers, 'relief').filter((p) => onTerrain(p.page) && p.selectedId != null)
  const selectedKey = others.map((p) => `${p.client}:${p.selectedId}`).join('|')
  useEffect(() => {
    controller.current?.setSelected(others.flatMap((p) => (p.selectedId == null ? [] : [{ client: p.client, id: p.selectedId, color: colorFor(p.user.id) }])))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, selectedKey])
  useEffect(() => () => controller.current?.setSelected([]), [controller])

  // Two people on the same relief see each other's cursor, unless one puts it away.
  const greeted = useRef(new Set<string>())
  const here = together ? peopleOf(peers, 'relief').filter((p) => p.page === 'relief' && p.device !== 'phone').map((p) => p.client).join('|') : ''
  useEffect(() => {
    for (const client of newcomers(here ? here.split('|') : [], greeted.current, getPresence().cursors)) toggleCursor(client)
  }, [here])

  // The spots they point at pulse for a moment.
  const [looks, setLooks] = useState<Array<Look & { key: number }>>([])
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), [])
  useEffect(() => onLookPoint((look) => {
    if (!look.point) return
    const point = look.point
    const key = Date.now() + Math.random()
    setLooks((current) => [...current, { ...look, key }])
    timers.current.push(window.setTimeout(() => setLooks((current) => current.filter((l) => l.key !== key)), LOOK_MS))
    const c = controller.current
    const spot = c?.spotOf(point)
    const at = spot && c?.nameOnScreen(spot)
    const seen = at && at.x > 0 && at.y > 0 && at.x < window.innerWidth && at.y < window.innerHeight
    toast(t('live.look.here', { name: first(look.user.name) }), seen || !spot ? (shared.current && spot && getPresence().following !== look.client ? { action: { label: t('live.presence.follow'), run: () => follow(look.client) } } : {}) : { action: { label: t('live.look.go'), run: () => controller.current?.showSpot(point) } })
  }), [controller])

  // « Suivre sa vue »: this camera goes where theirs is, until one moves it by hand.
  useEffect(() => {
    if (!following) return
    let frame = 0
    let goal: SharedView | null = null
    let last = 0
    const go = (now: number) => {
      frame = 0
      const elapsed = last ? now - last : 1000 / 60
      last = now
      const c = controller.current
      if (!goal || !c) return
      if (!c.followView(goal, shareFor(elapsed, FOLLOW_SHARE))) frame = requestAnimationFrame(go)
      else last = 0
    }
    const toward = (peer: Peer) => {
      if (peer.client !== getPresence().following || peer.page !== 'relief') return
      if (peer.moment) shared.current?.goTo(peer.moment)
      if (!peer.view) return
      goal = peer.view
      if (!frame) frame = requestAnimationFrame(go)
    }
    const known = getPresence().peers.find((p) => p.client === following)
    if (known) toward(known)
    const off = onPeerMove(toward)
    const element = scene.current
    let from: [number, number] | null = null
    const down = (event: PointerEvent) => { from = [event.clientX, event.clientY] }
    const move = (event: PointerEvent) => {
      if (from && event.buttons && Math.hypot(event.clientX - from[0], event.clientY - from[1]) > 5) follow(null)
    }
    const byHand = () => follow(null)
    const keys = (event: KeyboardEvent) => {
      if (event.key.startsWith('Arrow') && !(event.target as HTMLElement | null)?.closest?.('input, textarea, select, [role="tablist"], [contenteditable]')) follow(null)
    }
    element?.addEventListener('pointerdown', down, true)
    element?.addEventListener('pointermove', move, true)
    element?.addEventListener('wheel', byHand, { capture: true, passive: true })
    window.addEventListener('keydown', keys)
    return () => {
      off()
      cancelAnimationFrame(frame)
      element?.removeEventListener('pointerdown', down, true)
      element?.removeEventListener('pointermove', move, true)
      element?.removeEventListener('wheel', byHand, true)
      window.removeEventListener('keydown', keys)
    }
  }, [controller, scene, following])

  // This tab's view and cursor, only for whoever asked.
  const wantsView = Object.values(watchers).some((w) => w.view)
  const wantsCursor = Object.values(watchers).some((w) => w.cursor)
  useEffect(() => {
    if (!wantsView) return
    let said = ''
    const say = () => {
      const view = controller.current?.sharedView()
      const words = view && JSON.stringify([view.center.map((v) => v.toFixed(7)), view.zoom.toFixed(3), view.bearing.toFixed(1), view.pitch.toFixed(1)])
      if (!view || !words || words === said) return
      said = words
      sendMove({ view, moment: shared.current?.moment })
    }
    say()
    const timer = window.setInterval(say, VIEW_EVERY)
    return () => window.clearInterval(timer)
  }, [controller, wantsView])
  const year = together?.moment.year
  const season = together?.moment.season
  useEffect(() => { if (wantsView && year != null && season) sendMove({ moment: { year, season } }) }, [wantsView, year, season])
  const drawing = !!together
  useEffect(() => {
    const element = scene.current
    if (!wantsCursor || !element) return
    let last = 0
    const onMove = (event: PointerEvent) => {
      const now = performance.now()
      if (!saysCursor(event, drawing) || (event.type === 'pointermove' && now - last < CURSOR_EVERY) || !wants('cursor')) return
      last = now
      const point = controller.current?.groundPoint(event)
      if (point) sendMove({ cursor: [point.lng, point.lat] })
    }
    element.addEventListener('pointermove', onMove)
    // A finger has no cursor: where it lands is where it points.
    if (drawing) element.addEventListener('pointerdown', onMove, true)
    return () => { element.removeEventListener('pointermove', onMove); element.removeEventListener('pointerdown', onMove, true) }
  }, [controller, scene, wantsCursor, drawing])

  // ---- Laid over the scene, each at its place as the view turns.
  const pointed = peers.filter((p) => cursors.includes(p.client) && !looks.some((l) => l.client === p.client) && p.cursor && Date.now() - p.cursorAt < CURSOR_STALE_MS)
  const spots = useRef(new Map<string, () => Spot | null>())
  const items = useRef(new Map<string, HTMLElement>())
  spots.current = new Map([
    ...others.map((p) => [`selected:${p.client}`, () => controller.current?.selectedSpot(p.selectedId ?? 0) ?? null] as const),
    ...pointed.map((p) => [`cursor:${p.client}`, () => (p.cursor && controller.current?.spotOf(p.cursor)) ?? null] as const),
    ...looks.map((l) => [`look:${l.key}`, () => (l.point && controller.current?.spotOf(l.point)) ?? null] as const),
  ])
  const placing = others.length + pointed.length + looks.length > 0
  useEffect(() => {
    if (!placing) return
    let frame = 0
    // The ground under a spot is looked up when it changes, not at each frame.
    const known = new Map<() => Spot | null, Spot | null>()
    const tick = () => {
      frame = requestAnimationFrame(tick)
      for (const [key, find] of spots.current) {
        const item = items.current.get(key)
        if (!item) continue
        let spot = known.get(find)
        if (spot === undefined) known.set(find, spot = find())
        const at = spot && controller.current?.nameOnScreen(spot)
        item.style.visibility = at ? 'visible' : 'hidden'
        if (at) item.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`
      }
      if (known.size > 200) known.clear()
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [controller, placing, version])
  // One knows who looks through one's eyes: one turns the view for them too.
  const followers = together ? [...new Set(Object.entries(watchers).flatMap(([client, w]) => (w.view ? peers.filter((p) => p.client === client).map((p) => first(p.user.name)) : [])))] : []
  const at = (key: string) => (item: HTMLElement | null) => { if (item) items.current.set(key, item); else items.current.delete(key) }

  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-[6] overflow-hidden" aria-hidden>
        {others.map((p) => (
          <div key={p.client} ref={at(`selected:${p.client}`)} style={{ visibility: 'hidden' }} className="absolute left-0 top-0">
            <span className="block -translate-x-1/2 -translate-y-full rounded-full px-2 py-0.5 text-sm font-semibold text-white shadow ring-2 ring-white" style={{ backgroundColor: colorFor(p.user.id) }}>{first(p.user.name)}</span>
          </div>
        ))}
        {pointed.map((p) => (
          <div key={p.client} ref={at(`cursor:${p.client}`)} style={{ visibility: 'hidden' }} className="absolute left-0 top-0 flex items-start gap-1">
            <MousePointer2 className="h-5 w-5 stroke-white" style={{ fill: colorFor(p.user.id) }} />
            <span className="mt-3 rounded-full px-1.5 text-sm font-semibold text-white shadow" style={{ backgroundColor: colorFor(p.user.id) }}>{first(p.user.name)}</span>
          </div>
        ))}
        {looks.map((l) => (
          <div key={l.key} ref={at(`look:${l.key}`)} style={{ visibility: 'hidden' }} className="absolute left-0 top-0">
            <div className="presence-look-point -ml-[11px] -mt-[11px]" style={{ ['--look-color' as string]: colorFor(l.user.id) }}><span>{first(l.user.name)}</span></div>
          </div>
        ))}
      </div>
      <div hidden={hidden} className={className}>
        <PresenceAvatars
          mapId={mapId} page="relief" menuAlign={menuAlign} roomy
          selectedName={(peer) => {
            const name = peer.selectedId == null ? null : nameOf(peer.selectedId)
            return name && t('live.presence.editing', { name })
          }}
        />
        {followers.length > 0 && <p role="status" className="px-1.5 pb-0.5 font-hand text-xl leading-tight text-prune-800">{t('relief_together.follows', { count: followers.length, names: followers.join(', ') })}</p>}
      </div>
    </>
  )
}
