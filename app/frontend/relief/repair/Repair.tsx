import clsx from 'clsx'
import { ArrowLeftRight, CopyPlus, FileText, Hourglass, Layers2, Sprout, Stamp, Trash2, X } from 'lucide-react'
import { useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { Decide } from '@/relief/proposals/Decide'
import { grownIn, isProposal } from '@/relief/proposals/proposals.ts'
import type { WhoseAi } from '@/relief/proposals/whose.ts'
import type { Keeper } from '@/relief/keep/keeper'
import type { LandPage } from '@/relief/keep/land'
import { isComposed } from '@/relief/keep/compositions'
import { capital } from '@/relief/keep/names'
import { clearOf } from '@/relief/stroke/clear'
import { askedAt } from '@/relief/stroke/Pinned'
import type { StrokeHand } from '@/relief/stroke/hand'
import type { Px } from '@/relief/stroke/recognise'
import { Warned } from '@/relief/stroke/Warned'
import type { MapFeature } from '@/types'
import { BUTTON, seatsOf, type Seats } from './arc'
import { Choices } from './Choices'
import { Composition } from './Composition'
import { kindsLike } from './edits'
import { RepairHand, type HeldState, type RepairPage } from './RepairHand'

export type RepairHandle = {
  take: (ids: readonly number[]) => void
  letGo: () => void
  /** The next stroke goes round several things. */
  circle: (on: boolean) => void
}

type Props = {
  ref?: Ref<RepairHandle>
  mapId: number
  hand: StrokeHand
  keeper: Keeper
  /** The other idea, when two are seen side by side (relief/ideas). */
  across: LandPage['across']
  today: number
  touch: boolean
  /** No ink in hand, no other tool: what one touches one takes. */
  active: boolean
  nameOf: (feature: MapFeature | undefined) => string
  whose: WhoseAi
  /** Something is in hand: the page's own cards close. */
  onHeld: () => void
  onSheet: (id: number) => void
  /** The palette, to choose a plant that is not in it yet. */
  onPlants: () => void
  onSaid: (text: string) => void
  /** What an AI proposes is accepted or refused (relief/proposals). */
  onDecide: (proposal: MapFeature, accept: boolean) => void
  /** Under way: the page steps back. Circling: the next stroke goes round. `ids`: what is in hand. */
  onState: (state: Pick<HeldState, 'moving' | 'circles' | 'ids'>) => void
}

/** What one holds, on the land: the ring around it, what it says there, and what can take its place. */
export default function Repair({ ref, hand, ...props }: Props) {
  const page = useRef<RepairPage>(null!)
  const { keeper, nameOf, today, onHeld, onSaid } = props
  page.current = {
    nameOf, today, held: onHeld, said: onSaid, refuse: (proposal) => props.onDecide(proposal, false),
    do: (label, changes, { says, ...options }) => {
      const token = keeper.do(label, changes, options)
      if (says && token) void keeper.outbox.came(token).then((came) => { if (came === 'done' || came === 'waits') onSaid(says) })
    },
    idOf: (id) => keeper.idOf(id), fresh: () => keeper.fresh(),
  }
  const [repair, setRepair] = useState<RepairHand | null>(null)
  const { active } = props
  useEffect(() => {
    if (!active) return
    const made: { hand?: RepairHand } = {}
    hand.lend((host) => (made.hand = new RepairHand(host, () => page.current)))
    if (import.meta.env.MODE === 'development') Object.assign(window, { __repair: made.hand })
    setRepair(made.hand ?? null)
    return () => {
      made.hand?.letGo()
      hand.lend(null)
      setRepair(null)
    }
  }, [hand, active])

  // Asked for by the tag of what was just drawn, before this hand is there: taken as soon as it is.
  const wanted = useRef<readonly number[] | null>(null)
  useImperativeHandle(ref, () => ({
    take: (ids) => { if (repair) repair.take(ids); else wanted.current = ids },
    letGo: () => repair?.letGo(),
    circle: (on) => repair?.circle(on),
  }), [repair])
  useEffect(() => {
    if (repair && wanted.current) repair.take(wanted.current)
    wanted.current = null
  }, [repair])

  return repair && <Held {...props} hand={hand} repair={repair} />
}

function Held({ mapId, hand, repair, keeper, across, touch, nameOf, whose, onSheet, onPlants, onDecide, onState }: Omit<Props, 'ref'> & { repair: RepairHand }) {
  const state = useSyncExternalStore(repair.subscribe, repair.get)
  const { ids, alone, moving, circles, circling } = state
  const [choosing, setChoosing] = useState<'swap' | 'plants' | null>(null)
  // The number the server gives to what was just drawn changes nothing to what one holds.
  const key = ids.map((id) => keeper.drawnAs(id) ?? id).join()
  useEffect(() => { setChoosing(null) }, [key])
  useEffect(() => { onState({ moving, circles, ids }) }, [moving, circles, ids.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onState({ moving: false, circles: false, ids: [] }), []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { repair.refresh() }, [repair, nameOf])

  const features = useMemo(() => (key ? hand.land.features().filter((one) => ids.includes(one.properties.id)) : []), [hand, key, state]) // eslint-disable-line react-hooks/exhaustive-deps
  const plants = features.length > 0 && features.every((one) => one.properties.species_id != null)
  const kinds = useMemo(() => (alone && !plants ? kindsLike(alone) : []), [alone, plants])

  if (circles || circling) return <Around count={circling?.count ?? null} stays={circling?.stays ?? false} touch={touch} onClose={() => repair.circle(false)} />
  if (!ids.length) return null
  const saved = alone ? keeper.idOf(alone.properties.id) : 0
  const swaps = plants || kinds.length > 0
  const composed = alone && isComposed(alone.properties.kind)
  const open = (one: typeof choosing) => setChoosing((was) => (was === one ? null : one))
  // Not in the plan yet: one moves it, accepts it or refuses it; the rest comes once it is there.
  if (alone && isProposal(alone)) {
    const plant = hand.land.standing(alone.properties.id)?.plant
    return (
      <Beside key={key} hand={hand} repair={repair} follows={moving} className={clsx('proposal-card', moving ? 'w-max max-w-80' : 'w-84')}>
        {moving ? <Said state={state} touch={touch} onBeneath={() => {}} onClose={() => {}} /> : (
          <Decide state={state} reason={alone.properties.rationale ?? null} whose={whose.of(alone.properties.id)} grown={(plant && grownIn(plant)?.height) ?? null} touch={touch} onDecide={(accept) => onDecide(alone, accept)} onBeneath={() => repair.beneath()} onClose={() => repair.letGo()} />
        )}
      </Beside>
    )
  }
  return (
    <>
      <Ring hand={hand} repair={repair} hidden={moving}>
        {alone && <RingButton icon={saved > 0 ? <FileText /> : <Hourglass />} label={t('relief_repair.ring.sheet')} title={saved > 0 ? undefined : t('relief_stroke.made.saving')} disabled={saved <= 0} onClick={() => { repair.letGo(); onSheet(saved) }} />}
        {composed && <RingButton icon={<Sprout />} label={t('relief_guild.compose.ring')} pressed={choosing === 'plants'} onClick={() => open('plants')} />}
        {swaps && <RingButton icon={<ArrowLeftRight />} label={t('relief_repair.ring.swap')} pressed={choosing === 'swap'} onClick={() => open('swap')} />}
        <RingButton icon={<CopyPlus />} label={t('relief_repair.ring.copy')} onClick={() => repair.duplicate()} />
        {across.current && <RingButton icon={<Stamp />} label={t('relief_ideas.across.ring')} title={t('relief_ideas.across.ring_title', { name: across.current.name })} onClick={() => across.current?.trace(ids.map((id) => keeper.idOf(id)))} />}
        <RingButton icon={<Trash2 />} label={t('relief_repair.ring.remove')} danger onClick={() => repair.remove()} />
      </Ring>
      <Beside key={key} hand={hand} repair={repair} follows={moving} className={choosing === 'plants' ? 'w-94 max-w-[calc(100vw-1.5rem)]' : choosing ? 'w-84' : 'w-max max-w-80'}>
        {choosing === 'plants' && alone && !moving ? <Composition mapId={mapId} hand={hand} keeper={keeper} feature={alone} repair={repair} name={nameOf(alone)} onClose={() => setChoosing(null)} />
          : choosing && !moving ? <Choices mapId={mapId} hand={hand} features={features} kinds={kinds} repair={repair} nameOf={nameOf} onPlants={onPlants} onClose={() => setChoosing(null)} />
          : <Said state={state} touch={touch} onBeneath={() => repair.beneath()} onClose={() => repair.letGo()} />}
      </Beside>
    </>
  )
}

/** Its buttons, on an arc outside the ring: under the thumb, off the thing itself and its handles. */
function Ring({ hand, repair, hidden, children }: { hand: StrokeHand; repair: RepairHand; hidden: boolean; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = el.current
    if (!node || hidden) return
    let seats: Seats | null = null
    return hand.pin(node, () => {
      const ring = repair.at
      node.style.visibility = ring ? 'visible' : 'hidden'
      if (!ring) return
      const buttons = [...node.children] as HTMLElement[]
      const { knobs, grips } = ring
      const keep = [...grips.map((one) => one.px), knobs.turn, knobs.spread, ...askedAt(node)].filter((p) => p != null)
      seats = seatsOf(ring, buttons.length, hand.room(), keep, seats?.side)
      repair.seats = seats.spots
      buttons.forEach((button, i) => { button.style.transform = `translate3d(${Math.round(seats!.spots[i].x)}px, ${Math.round(seats!.spots[i].y)}px, 0) translate(-50%, -${BUTTON.up}px)` })
    })
  }, [hand, repair, hidden])
  return <div ref={el} role="group" aria-label={t('relief_repair.ring.label')} className={clsx('stroke-keeps repair-ring absolute left-0 top-0 z-20', hidden && 'invisible')}>{children}</div>
}

function RingButton({ icon, label, title, danger, pressed, disabled, onClick }: { icon: ReactNode; label: string; title?: string; danger?: boolean; pressed?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <span className="absolute left-0 top-0 flex w-19 flex-col items-center">
      <IconButton
        label={title ?? label} onClick={onClick} aria-expanded={pressed} disabled={disabled} tone={danger ? 'danger' : 'neutral'}
        className={clsx('size-12! bg-paper! text-loam-900! shadow-[0_3px_10px_rgb(26_26_26/0.28)] ring-1 hover:ring-prune-600', pressed ? 'ring-2! ring-prune-600' : 'ring-loam-300', danger && 'text-clay-700! hover:ring-clay-600!')}
      >{icon}</IconButton>
      <span aria-hidden className="mt-0.5 rounded-full bg-paper/90 px-1.5 text-sm font-medium leading-5 text-loam-900">{label}</span>
    </span>
  )
}

/** A slip of paper beside what one holds: never on it, on its ring or under the hand. */
function Beside({ hand, repair, follows, className, children }: { hand: StrokeHand; repair: RepairHand; follows: boolean; className?: string; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = el.current
    if (!node) return
    let was: Px | null = null
    const resized = new ResizeObserver(() => hand.redraw())
    resized.observe(node)
    const unpin = hand.pin(node, (sight) => {
      const near = repair.near(sight)
      node.style.visibility = near ? 'visible' : 'hidden'
      if (!near) return
      const { offsetWidth: w, offsetHeight: h } = node
      const free = hand.clearRoom()
      const at = clearOf({ w, h }, free, near, [...repair.clear(sight), ...askedAt(node)], follows ? null : was)
      // Under way it glides after the hand; its first place is taken at once.
      node.style.transition = was && !hand.calm ? 'transform 170ms cubic-bezier(0.2, 0.8, 0.3, 1)' : ''
      was = at
      node.style.transform = `translate3d(${Math.round(at.x)}px, ${Math.round(at.y)}px, 0)`
    })
    return () => { resized.disconnect(); unpin() }
  }, [hand, repair, follows])
  return (
    <div ref={el} className={clsx('stroke-keeps absolute left-0 top-0 z-20 rounded-2xl shadow-[0_6px_20px_rgb(26_26_26/0.2)] ring-1 ring-loam-200', follows ? 'bg-paper/95' : 'bg-paper', follows ? 'pointer-events-none' : 'pointer-events-none [&_button]:pointer-events-auto', className)}>
      {children}
    </div>
  )
}

/** What it is, what it does there, what stands too close. While the hand moves it, only what changes, in handwriting. */
function Said({ state: { lines, warnings, beneath, moving, pulls, ids }, touch, onBeneath, onClose }: { state: HeldState; touch: boolean; onBeneath: () => void; onClose: () => void }) {
  if (!lines) return null
  if (moving) {
    return (
      <div className="px-3.5 py-2 font-hand text-loam-900">
        <p className="text-[1.75rem] font-bold leading-7">{lines.title}</p>
        {lines.more.map((line) => <p key={line} className="text-[1.375rem] font-semibold leading-[1.45rem]">{line}</p>)}
        {warnings.map((one) => <Warned key={one.text} tone={one.tone} className="text-[1.375rem] font-semibold leading-[1.45rem]">{one.text}</Warned>)}
      </div>
    )
  }
  return (
    <div className="p-3.5 pt-2.5">
      <div className="flex items-start gap-1">
        <p className="min-w-0 flex-1 pt-0.5 font-serif text-xl font-semibold leading-tight text-loam-900">{capital(lines.title)}</p>
        <IconButton label={t('relief_repair.held.let_go')} onClick={onClose} className="-mr-2.5 -mt-2 size-12!"><X /></IconButton>
      </div>
      {lines.more.map((line) => <p key={line} className="text-sm leading-snug text-loam-800">{capital(line)}</p>)}
      {warnings.map((one) => <Warned key={one.text} tone={one.tone} className="text-sm leading-snug">{one.text}</Warned>)}
      <Hint pulls={pulls} many={ids.length > 1} touch={touch} />
      {beneath && (
        <Button size="sm" variant="ghost" className="-mx-2.5 mt-1 min-h-12 max-w-full" onClick={onBeneath}>
          <Layers2 className="size-4 shrink-0" aria-hidden /><span className="truncate">{t('relief_repair.held.beneath', { name: beneath })}</span>
        </Button>
      )}
    </div>
  )
}

/** Said the first times something is in hand, until it was carried. */
function Hint({ pulls, many, touch }: { pulls: HeldState['pulls']; many: boolean; touch: boolean }) {
  const [times] = useState(() => {
    const seen = Number(stored('relief.repair.seen') ?? 0)
    if (seen < HINTS) store('relief.repair.seen', String(seen + 1))
    return seen
  })
  if (times >= HINTS) return null
  return <p className="mt-1.5 border-l-2 border-leaf-500 pl-2 text-sm leading-snug text-leaf-800">{t(many ? 'relief_repair.hint.many' : pulls === 'ends' ? 'relief_repair.hint.ends' : pulls === 'litres' ? 'relief_repair.hint.litres' : pulls ? 'relief_repair.hint.line' : touch ? 'relief_repair.hint.touch' : 'relief_repair.hint.mouse')}</p>
}
const HINTS = 4
function stored(key: string): string | null { try { return window.localStorage.getItem(key) } catch { return null } }
function store(key: string, value: string) { try { window.localStorage.setItem(key, value) } catch { /* private mode */ } }

/** Going round several things: what to do, then how many are caught. */
function Around({ count, stays, touch, onClose }: { count: number | null; stays: boolean; touch: boolean; onClose: () => void }) {
  return (
    <div className="stroke-keeps pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center px-3 sm:left-(--scene-left) sm:right-(--scene-right)">
      <div role="status" className="flex max-w-96 items-center gap-2 rounded-3xl bg-paper/95 py-1.5 pl-4 pr-1.5 font-hand text-loam-900 shadow-[0_6px_20px_rgb(26_26_26/0.2)] ring-1 ring-loam-200">
        <p className="min-w-0 flex-1 text-[1.375rem] font-semibold leading-6">
          {count == null ? t(touch ? 'relief_repair.circle.touch' : 'relief_repair.circle.mouse') : t('relief_repair.circle.count', { count })}
          {stays && <span className="block text-[1.25rem] font-medium leading-5">{t('relief_repair.circle.stays')}</span>}
        </p>
        {count == null && <IconButton label={t('relief_repair.circle.close')} onClick={onClose} className="pointer-events-auto size-12!"><X /></IconButton>}
      </div>
    </div>
  )
}
