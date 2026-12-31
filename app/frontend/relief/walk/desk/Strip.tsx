import { Link } from '@inertiajs/react'
import clsx from 'clsx'
import { Camera, Eye, Loader2, MessageCircle, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { tf as t } from '@/lib/content'
import { listNames } from '@/collab/messages/useClientGuests'
import type { WalkStep } from '@/map/editor/walkSteps'
import type { WalkDesk, WalkStop } from '../types.ts'
import { LinksSlip } from './LinksSlip.tsx'
import { Newer } from './Newer.tsx'
import { StopSlip } from './StopSlip.tsx'
import type { Sight } from './types.ts'

/** A print is at most this wide, and never narrower than a finger (px); the thread holds them all without scrolling. */
const [WIDEST, NARROWEST] = [136, 60]
const SLIP = 352
/** Farther than this, one carries a print along the thread instead of touching it (px). */
const CARRIED_PX = 8

type Props = {
  mapId: number
  desk: WalkDesk
  shown: string | null
  onShown: (id: string | null) => void
  /** There is a land today and a project: « avant » means something. */
  canCompare: boolean
  /** Another idea than the client's is on the land. */
  aside: boolean
  making: boolean
  here: () => Sight | null
  onToday: (today: boolean) => void
  onKeep: () => void
  onGo: (stop: WalkStop) => void
  onEdit: (stop: WalkStop, to: Partial<WalkStop>) => void
  onRetake: (stop: WalkStop) => void
  onDo: (step: WalkStep) => void
  onSee: () => void
  /** What is composed now goes to those who have the link. */
  onGiveAgain: () => Promise<void>
  onDesk: (desk: WalkDesk) => void
  onClose: () => void
}

/** How far down the thread hangs at a part of its length (0 to 1), in px. */
const sag = (along: number) => 7 + 22 * 4 * along * (1 - along) * 0.5

/** The stops, pegged to a thread across the top of the land, in the order one walks them. */
export function Strip({ mapId, desk, shown, onShown, canCompare, aside, making, here, onToday, onKeep, onGo, onEdit, onRetake, onDo, onSee, onGiveAgain, onDesk, onClose }: Props) {
  const { stops, max, links, shared, idea, open, elsewhere } = desk
  const line = useRef<HTMLOListElement>(null)
  const [width, setWidth] = useState(0)
  const [links_, setLinks] = useState(false)
  useLayoutEffect(() => {
    const node = line.current
    if (!node) return
    const read = () => setWidth(node.clientWidth)
    read()
    const watch = new ResizeObserver(read)
    watch.observe(node)
    return () => watch.disconnect()
  }, [])
  // What the page lays under the buttons (the faces, the AI's slip) starts where they end.
  const side = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = side.current
    const page = node?.closest<HTMLElement>('[data-relief-page]')
    if (!node || !page) return
    const watch = new ResizeObserver(() => page.style.setProperty('--walk-bottom', `${node.offsetHeight + 12}px`))
    watch.observe(node)
    return () => { watch.disconnect(); page.style.removeProperty('--walk-bottom') }
  }, [])
  const full = stops.length >= max
  const places = stops.length + (open && !full ? 1 : 0)
  const each = Math.max(NARROWEST, Math.min(WIDEST + 14, width / Math.max(1, places)))
  const small = each < 96

  // ---- A print carried along the thread takes the place where it is let go.
  const [carried, setCarried] = useState<{ id: string; from: number; by: number } | null>(null)
  const start = useRef<{ id: string; x: number; from: number; by: number } | null>(null)
  const landingOf = (from: number, by: number) => Math.max(0, Math.min(stops.length - 1, Math.round((from * each + by) / each)))
  const landing = carried ? landingOf(carried.from, carried.by) : null
  const slot = (index: number, id: string) => {
    if (!carried || landing == null || id === carried.id) return index
    if (index > carried.from && index <= landing) return index - 1
    if (index < carried.from && index >= landing) return index + 1
    return index
  }
  const move = (stop: WalkStop, from: number, to: number) => { if (to !== from && to >= 0 && to < stops.length) onDo({ is: 'moved', id: stop.id, from, to }) }

  const at = stops.findIndex((stop) => stop.id === shown)
  const slip = at >= 0 ? stops[at] : null
  const slipLeft = Math.max(0, Math.min(Math.max(0, width - SLIP), (at + 0.5) * each - SLIP / 2))
  const client = links.length === 1 ? links[0].name.split(' ')[0] : null
  const pegged = (index: number) => ({ width: each, transform: `translate3d(${index * each}px, ${sag((index + 0.5) / Math.max(places, (width || 1) / each))}px, 0)` })

  return (
    <section className="walk-strip absolute left-(--scene-left) right-(--scene-right) top-0 z-20 flex items-start gap-3 max-sm:hidden" aria-label={t('relief_walk.strip.label')}>
      <svg className="walk-twine" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden><path d="M0 7 Q 50 29 100 7" /></svg>
      <ol ref={line} className="relative h-36 min-w-0 flex-1">
        {stops.map((stop, i) => {
          const holding = carried?.id === stop.id
          return (
            <li key={stop.id} className={clsx('absolute left-0 top-0 flex justify-center', holding ? 'z-10' : 'walk-slides')} style={holding ? { width: each, transform: `translate3d(${i * each + carried.by}px, 2px, 0) rotate(2deg)` } : pegged(slot(i, stop.id))}>
              <Button
                variant="ghost" aria-label={t('relief_walk.strip.open', { number: i + 1, name: stop.name })} aria-current={shown === stop.id || undefined} title={stop.name}
                className={clsx('walk-print walk-print-stop', shown === stop.id && 'walk-print-on', i % 2 ? 'walk-lean-right' : 'walk-lean-left')} style={{ width: Math.min(WIDEST, each - 6) }}
                // Held from the first touch: a quick hand leaves the print before its first move is told.
                onPointerDown={(event) => { if (event.button || !open) return; event.currentTarget.setPointerCapture(event.pointerId); start.current = { id: stop.id, x: event.clientX, from: i, by: 0 } }}
                onPointerMove={(event) => {
                  const held = start.current
                  if (!held || held.id !== stop.id) return
                  const by = event.clientX - held.x
                  if (!held.by && Math.abs(by) < CARRIED_PX) return
                  held.by = by || 0.1
                  setCarried({ id: stop.id, from: held.from, by })
                }}
                onPointerUp={(event) => {
                  const held = start.current
                  setCarried(null)
                  if (!held?.by) return
                  move(stop, held.from, landingOf(held.from, event.clientX - held.x))
                  // A mouse still clicks where it lets go, a finger that slid does not: the click is waited for, not counted on.
                  window.setTimeout(() => { if (start.current === held) start.current = null }, 60)
                }}
                onPointerCancel={() => { start.current = null; setCarried(null) }}
                onClick={() => { const drawn = start.current?.by; start.current = null; if (drawn) return; setLinks(false); onGo(stop) }}
                onKeyDown={(event) => { if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) { event.preventDefault(); move(stop, i, i + (event.key === 'ArrowLeft' ? -1 : 1)) } }}
              >
                <span className="walk-peg" aria-hidden />
                {stop.picture ? <img src={stop.picture} alt="" draggable={false} /> : <span className="walk-print-land" aria-hidden />}
                <span className="flex h-7 w-full items-center justify-center gap-1 overflow-hidden px-1 font-hand text-lg font-semibold leading-none text-prune-900">
                  <span className="shrink-0 text-prune-500">{i + 1}</span>{!small && <span className="truncate pr-1">{stop.name}</span>}
                </span>
              </Button>
            </li>
          )
        })}
        {open && !full && (
          <li className="walk-slides absolute left-0 top-0 flex items-start" style={{ ...pegged(stops.length), width: stops.length ? each : undefined }}>
            <Button
              variant="ghost" onClick={() => { setLinks(false); onKeep() }} disabled={!here()} title={here() ? t('relief_walk.strip.keep') : t('relief_walk.strip.on_foot')}
              className="walk-print walk-print-next shrink-0" style={{ width: Math.max(NARROWEST, Math.min(WIDEST, each - 6)) }} aria-label={t('relief_walk.strip.keep')}
            >
              <span className="walk-peg" aria-hidden />
              <Camera className="h-6 w-6 text-prune-700" aria-hidden />
              {!small && <span className="px-1 text-center font-hand text-xl font-bold leading-[1.05] text-prune-800">{t('relief_walk.strip.keep')}</span>}
            </Button>
            {!stops.length && <p className="walk-first ml-3 mt-6 w-80 font-hand text-[1.45rem] leading-[1.15] text-prune-900">{t('relief_walk.strip.first')}</p>}
          </li>
        )}
      </ol>

      {/* data-private: the clients' names and links stay masked in session replays (lib/replay.ts). */}
      <div ref={side} data-private className="relative flex shrink-0 flex-col items-stretch gap-1.5 pt-3">
        <div className="flex items-center gap-1">
          {stops.length > 0 && open && (
            <Button onClick={onSee} disabled={making} className="min-h-12 flex-1 whitespace-nowrap shadow-[0_3px_10px_rgb(26_26_26/0.22)]">
              {making ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
              {making ? t('relief_walk.strip.making') : client ? t('relief_walk.strip.see_name', { name: client }) : t('relief_walk.strip.see')}
            </Button>
          )}
          <IconButton label={t('relief_walk.strip.close')} onClick={onClose} className="size-12! bg-paper! shadow-[0_3px_10px_rgb(26_26_26/0.18)]"><X /></IconButton>
        </div>
        {links.length > 0 && (
          <Button variant="ghost" onClick={() => { onShown(null); setLinks(!links_) }} aria-expanded={links_} className="walk-tag min-h-[44px] max-w-64 flex-col! items-start! gap-0! self-start rounded-none! px-0! py-1.5! pl-8! pr-4! text-left">
            <span className="max-w-full truncate pr-1 font-hand text-xl font-semibold leading-tight text-prune-900">{t('relief_walk.strip.given', { names: listNames(links.map((link) => link.name.split(' ')[0])) })}</span>
            {shared?.changed && <span className="text-sm font-normal leading-tight text-humus-800">{t('relief_walk.strip.changed')}</span>}
          </Button>
        )}
        {elsewhere && (
          <Link href={`/messages/maps/${mapId}/client`} className="walk-first flex min-h-[44px] max-w-64 items-center gap-2 self-start px-3! text-base leading-tight font-medium text-prune-800 hover:underline"><MessageCircle className="h-4 w-4 shrink-0" aria-hidden />{t('relief_walk.strip.elsewhere', { count: elsewhere.count, name: elsewhere.name.split(' ')[0] })}</Link>
        )}
        {idea && aside && <p className="walk-first max-w-64 self-start px-2! text-sm leading-snug text-loam-800">{t('relief_walk.strip.idea', { name: idea })}</p>}
        {links_ && links.length > 0 && <LinksSlip mapId={mapId} links={links} onDesk={onDesk} onClose={() => setLinks(false)} className="absolute right-0 top-full mt-2 w-88"><Newer desk={desk} making={making} onGive={onGiveAgain} onSee={onSee} /></LinksSlip>}
      </div>

      {canCompare && open && !full && !slip && !links_ && (
        <div className="walk-shows absolute top-[9.25rem]" style={{ left: Math.max(0, Math.min(width - 240, (stops.length + 0.5) * each - 120)) }}>
          <Segmented
            solid className="w-full shadow-[0_3px_10px_rgb(26_26_26/0.2)] [&_button]:min-h-[44px]" label={t('relief_walk.strip.shows')} value={here()?.today ? 'today' : 'garden'} onChange={(value) => onToday(value === 'today')}
            options={[{ value: 'today', label: t('relief_walk.strip.today') }, { value: 'garden', label: t('relief_walk.strip.garden') }]}
          />
        </div>
      )}

      {slip && !carried && (
        <StopSlip
          key={slip.id} stop={slip} number={at + 1} last={at === stops.length - 1} canCompare={canCompare} locked={!open} style={{ left: slipLeft, width: SLIP }}
          onEdit={(to) => onEdit(slip, to)} onRetake={() => onRetake(slip)} onMove={(by) => move(slip, at, at + by)}
          onRemove={() => { onShown(null); onDo({ is: 'removed', stop: slip, at }) }} onClose={() => onShown(null)}
        />
      )}
    </section>
  )
}
