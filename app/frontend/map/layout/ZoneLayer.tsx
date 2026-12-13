import clsx from 'clsx'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { useMapInstance } from '@/map/MapContext'
import { arrange, SHORT_SHARE, zoneOn, type Arrangement, type Claim, type Device, type Zone, type ZoneSpec } from '@/map/layout/zones'

/** Same breakpoint as the rail: a desktop column from md up, a phone below. */
export const DESKTOP_QUERY = '(min-width: 768px)'

/** The claims of every mounted card, and the arrangement they lead to. */
class ZoneStore {
  private claims = new Map<string, Claim>()
  private listeners = new Set<() => void>()
  private seq = 0
  private cached: Arrangement | null = null
  constructor(public device: Device) {}

  claim(id: string, zone: ZoneSpec, priority: number, active: boolean) {
    const previous = this.claims.get(id)
    if (previous && previous.priority === priority && previous.active === active && JSON.stringify(previous.zone) === JSON.stringify(zone)) return
    // A card that becomes active again joins the back of its queue.
    const seq = previous && previous.active === active ? previous.seq : ++this.seq
    this.claims.set(id, { id, zone, priority, active, seq })
    this.changed()
  }

  release(id: string) {
    if (this.claims.delete(id)) this.changed()
  }

  setDevice(device: Device) {
    if (device === this.device) return
    this.device = device
    this.changed()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  snapshot = (): Arrangement => {
    this.cached ??= arrange([...this.claims.values()], this.device)
    return this.cached
  }

  private changed() {
    this.cached = null
    this.listeners.forEach((listener) => listener())
  }
}

type Host = { store: ZoneStore; slots: Partial<Record<Zone, HTMLElement | null>>; device: Device; summary: HTMLElement | null }
const ZoneContext = createContext<Host | null>(null)

/** The current device, as the zones see it. */
export function useZoneDevice(): Device {
  return useContext(ZoneContext)?.device ?? 'desktop'
}

/** True while the zone shows at least one card. */
export function useZoneOccupied(zone: Zone): boolean {
  const host = useContext(ZoneContext)
  const arrangement = useSyncExternalStore(host?.store.subscribe ?? noop, host?.store.snapshot ?? empty, host?.store.snapshot ?? empty)
  return (arrangement.shown[zone]?.length ?? 0) > 0
}

const noop = () => () => {}
const EMPTY: Arrangement = { shown: {}, visible: new Set(), short: new Set() }
const empty = () => EMPTY

/**
 * The editor's floating cards, laid out once (see `zones.ts`): one layer over
 * the map with a slot per zone. Cards render into their slot with
 * <ZoneCard>; nothing over the map positions itself.
 */
export function ZoneLayer({ children }: { children: ReactNode }) {
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const device: Device = desktop ? 'desktop' : 'phone'
  const [store] = useState(() => new ZoneStore(device))
  useLayoutEffect(() => store.setDevice(device), [store, device])
  const arrangement = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot)
  const [slots, setSlots] = useState<Partial<Record<Zone, HTMLElement | null>>>({})
  const refs = useRef<Partial<Record<Zone, (element: HTMLElement | null) => void>>>({})
  const slot = (zone: Zone) => {
    refs.current[zone] ??= (element) => setSlots((current) => (current[zone] === element ? current : { ...current, [zone]: element }))
    return refs.current[zone]
  }
  const occupied = (zone: Zone) => (arrangement.shown[zone]?.length ?? 0) > 0
  const layer = useRef<HTMLDivElement>(null)
  useSideWidths(layer, slots.left ?? null, slots.right ?? null, slots.bottom ?? null)
  const [summary, setSummary] = useState<HTMLElement | null>(null)
  const host = useMemo(() => ({ store, slots, device, summary }), [store, slots, device, summary])

  return (
    <ZoneContext.Provider value={host}>
      <div ref={layer} data-zone-layer className="pointer-events-none absolute inset-0 z-20 flex">
        {desktop && <div ref={slot('left')} data-zone="left" className={clsx('order-1 flex min-h-0 flex-col p-2', !occupied('left') && 'hidden')} />}
        {desktop && <div
            ref={slot('right')}
            data-zone="right"
            className={clsx('order-3 flex min-h-0 flex-col p-2', !occupied('right') && 'hidden')}
            style={arrangement.short.has('right') ? { height: `${SHORT_SHARE * 100}%` } : undefined}
          />}
        {/* Last in the page so what unfolds from the middle (a picker, the time card) shows over the side cards. */}
        <div className="relative order-2 flex min-w-0 flex-1 flex-col">
          <div ref={slot('toolbar')} data-zone="toolbar" className="flex flex-wrap items-start justify-center gap-2 px-2 pt-2 md:pt-3.5" />
          {/* Clear of the map's zoom controls on the right (and centred from md up). */}
          <div ref={slot('top')} data-zone="top" className="flex flex-col items-stretch gap-2 pl-2 pr-14 pt-2 md:items-center md:px-14" />
          <div className="min-h-0 flex-1" />
          {/* Above the map's own line along the foot (scale, sources, weather). On a phone the row moves into the drawer. */}
          {desktop && (
            <div
              ref={slot('bottom')}
              data-zone="bottom"
              className={clsx('flex flex-nowrap items-end gap-2 px-2 pb-10 pl-4', !occupied('bottom') && 'hidden')}
            />
          )}
          {!desktop && (
            <>
              <div
                ref={slot('fab')}
                data-zone="fab"
                className={clsx('absolute right-3 flex flex-col items-end gap-3', !occupied('fab') && 'hidden')}
                style={{ bottom: 'calc(var(--zone-foot, 4.5rem) + 0.75rem)' }}
              />
              <PhoneDrawer layer={layer} bottomRef={slot('bottom')} summaryRef={setSummary} hidden={occupied('sheet')} empty={!occupied('bottom')} />
              <div ref={slot('sheet')} data-zone="sheet" className={clsx('absolute inset-x-2 top-0 flex flex-col justify-end', !occupied('sheet') && 'hidden')} style={{ bottom: `calc(${PHONE_BAR} + 0.5rem)` }} />
            </>
          )}
        </div>
      </div>
      {children}
    </ZoneContext.Provider>
  )
}

/** The height of the phone's tool bar (map/editor/Rail, EditorBar), safe area included. */
export const PHONE_BAR = 'calc(4.5rem + env(safe-area-inset-bottom, 0px))'

/**
 * On a phone, the bottom row (variant, time, legend, « Ce que le lieu dit »…)
 * in one drawer above the tool bar. Folded by default to a single line the
 * cards sum up (DrawerSummary), so the map keeps the screen; a touch on that
 * line unfolds it, a touch on the map folds it again. The cards stay mounted
 * while folded. Publishes the drawer's top as --zone-foot on the map, for its
 * own controls (scale, weather, sources) and the round buttons.
 */
function PhoneDrawer({ layer, bottomRef, summaryRef, hidden, empty }: {
  layer: React.RefObject<HTMLDivElement | null>
  bottomRef: (element: HTMLElement | null) => void
  summaryRef: (element: HTMLElement | null) => void
  hidden: boolean
  empty: boolean
}) {
  const [open, setOpen] = useState(false)
  const drawer = useRef<HTMLDivElement>(null)
  const instance = useMapInstance()

  // A touch on the map folds the drawer: the map is what the person came for.
  useEffect(() => {
    if (!instance || !open) return
    // MapLibre also reports taps on what floats over the map (the drawer itself): only the map folds it.
    const fold = (event: { originalEvent?: Event }) => {
      const target = event.originalEvent?.target
      if (target instanceof Node && drawer.current?.contains(target)) return
      setOpen(false)
    }
    instance.on('click', fold)
    instance.on('dragstart', fold)
    return () => {
      instance.off('click', fold)
      instance.off('dragstart', fold)
    }
  }, [instance, open])

  // Unfolded, the drawer is the subject: the round buttons step aside (CSS on .editor-map).
  useEffect(() => {
    const map = layer.current?.parentElement
    if (!map) return
    map.toggleAttribute('data-phone-drawer-open', open && !hidden && !empty)
    return () => map.removeAttribute('data-phone-drawer-open')
  }, [layer, open, hidden, empty])

  useEffect(() => {
    const element = drawer.current
    const map = layer.current?.parentElement
    if (!element || !map || typeof ResizeObserver === 'undefined') return
    const update = () => {
      const box = map.getBoundingClientRect()
      const top = element.offsetHeight > 0 ? element.getBoundingClientRect().top : box.bottom - 72
      map.style.setProperty('--zone-foot', `${Math.max(0, Math.round(box.bottom - top))}px`)
      document.documentElement.style.setProperty('--editor-toast-bottom', `${Math.max(16, Math.round(window.innerHeight - top + 8))}px`)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    observer.observe(map)
    return () => {
      observer.disconnect()
      map.style.removeProperty('--zone-foot')
    }
  }, [layer, hidden, empty])

  return (
    <div
      ref={drawer}
      data-phone-drawer={open ? 'open' : 'folded'}
      className={clsx('pointer-events-auto absolute inset-x-0 flex max-h-[65dvh] flex-col rounded-t-2xl bg-loam-50 shadow-[0_-6px_18px_rgb(26_26_26/0.14)] ring-1 ring-loam-900/10', (hidden || empty) && 'hidden')}
      style={{ bottom: PHONE_BAR }}
    >
      <Button
        variant="ghost"
        aria-expanded={open}
        title={open ? t('editor.phone.drawer.close') : t('editor.phone.drawer.open')}
        onClick={() => setOpen(!open)}
        className="min-h-12 w-full shrink-0 !flex-col !items-stretch !justify-start !gap-1 !rounded-b-none !rounded-t-2xl !px-3 !pb-1.5 !pt-1.5 text-left !font-normal !text-loam-800 focus-visible:!outline-offset-[-2px]"
      >
        <span aria-hidden className="h-1 w-10 self-center rounded-full bg-loam-300" />
        <span className="flex min-w-0 items-center gap-2">
          {open && <span className="flex-1 font-serif text-xl leading-tight text-prune-800">{t('editor.phone.drawer.title')}</span>}
          {/* Portaled from the cards, so a tap there would travel their React tree, not this button's: let it fall through to the button. */}
          <span ref={summaryRef} className={clsx('peer pointer-events-none flex min-w-0 flex-1 items-center gap-2 overflow-hidden', open && 'hidden')} />
          {!open && <span className="hidden flex-1 text-sm text-loam-600 peer-empty:inline">{t('editor.phone.drawer.title')}</span>}
          {open ? <ChevronDown className="h-5 w-5 shrink-0 text-loam-600" aria-hidden /> : <ChevronUp className="h-5 w-5 shrink-0 text-loam-600" aria-hidden />}
        </span>
      </Button>
      <div
        ref={bottomRef}
        data-zone="bottom"
        className={clsx('flex min-h-0 flex-col items-stretch gap-2 overflow-y-auto overscroll-contain px-2 pb-2', !open && 'hidden')}
      />
    </div>
  )
}

/**
 * A card's one-line summary in the folded phone drawer (« Projet 1 ★ »,
 * « Aujourd'hui · 13 déc. », the notes of the place): words and icons only,
 * since the whole line is the button that unfolds the drawer. Nothing on a
 * computer, where the cards show in full.
 */
export function DrawerSummary({ order, className, children }: { order: number; className?: string; children: ReactNode }) {
  const host = useContext(ZoneContext)
  if (!host || host.device !== 'phone' || !host.summary) return null
  return createPortal(<span className={clsx('flex shrink-0 items-center gap-1', className)} style={{ order }}>{children}</span>, host.summary)
}

/**
 * Publishes how much of the map the side cards take, for the map's own
 * controls (CSS on `.editor-map`), for `visiblePadding` and for the toast:
 * --zone-left / --zone-right on the map, --editor-toast-bottom /
 * --editor-toast-center on the page.
 */
function useSideWidths(layer: React.RefObject<HTMLDivElement | null>, left: HTMLElement | null, right: HTMLElement | null, bottom: HTMLElement | null) {
  useEffect(() => {
    const element = layer.current
    const map = element?.parentElement
    if (!element || !map || typeof ResizeObserver === 'undefined') return
    const root = document.documentElement
    const update = () => {
      const l = left?.offsetWidth ?? 0
      const r = right?.offsetWidth ?? 0
      map.style.setProperty('--zone-left', `${l}px`)
      map.style.setProperty('--zone-right', `${r}px`)
      const box = map.getBoundingClientRect()
      // On a phone the bottom row is in the drawer, which publishes its own top (--zone-foot).
      const phoneFoot = parseFloat(map.style.getPropertyValue('--zone-foot'))
      const foot = Number.isFinite(phoneFoot) ? box.bottom - phoneFoot
        : bottom && bottom.offsetHeight > 0 ? bottom.getBoundingClientRect().top : box.bottom - 40
      root.style.setProperty('--editor-toast-bottom', `${Math.max(16, Math.round(window.innerHeight - foot + 8))}px`)
      root.style.setProperty('--editor-toast-center', `${Math.round(box.left + l + (box.width - l - r) / 2)}px`)
    }
    update()
    const observer = new ResizeObserver(update)
    ;[element, left, right, bottom].forEach((e) => e && observer.observe(e))
    return () => {
      observer.disconnect()
      root.style.removeProperty('--editor-toast-bottom')
      root.style.removeProperty('--editor-toast-center')
    }
  }, [layer, left, right, bottom])
}

type CardProps = {
  /** Unique among the editor's cards. */
  id: string
  zone: ZoneSpec
  /** Who wins a zone two cards want (PRIORITY in zones.ts). */
  priority?: number
  /** False: the card keeps its state but asks for no room (a closed discussion). */
  active?: boolean
  /** Place in a row zone (the bottom): lower first. */
  order?: number
  /** The card's box lets clicks through to the map (its children opt back in with pointer-events-auto). */
  passThrough?: boolean
  className?: string
  children: ReactNode
}

/**
 * A floating card of the editor, in its zone. It stays mounted while it
 * waits behind a more important card, only hidden.
 */
export function ZoneCard({ id, zone, priority = 0, active = true, order, passThrough = false, className, children }: CardProps) {
  const host = useContext(ZoneContext)
  const store = host?.store
  const key = typeof zone === 'string' ? zone : `${zone.desktop}|${zone.phone}`
  useLayoutEffect(() => {
    store?.claim(id, typeof zone === 'string' ? zone : { desktop: zone.desktop, phone: zone.phone }, priority, active)
  }, [store, id, key, priority, active]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => () => store?.release(id), [store, id])
  const arrangement = useSyncExternalStore(store?.subscribe ?? noop, store?.snapshot ?? empty, store?.snapshot ?? empty)
  if (!host) return null
  const target = host.slots[zoneOn(zone, host.device)]
  if (!target) return null
  const shown = arrangement.visible.has(id)
  return createPortal(
    <div data-zone-card={id} className={clsx('flex min-h-0 max-w-full flex-col', passThrough ? 'pointer-events-none' : 'pointer-events-auto', !shown && 'hidden', className)} style={order != null ? { order } : undefined}>
      {children}
    </div>,
    target,
  )
}
