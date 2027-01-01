import { router } from '@inertiajs/react'
import clsx from 'clsx'
import type { Geometry } from 'geojson'
import { FileText, Hourglass, Loader2, Move, Undo2, X } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type Ref, type RefObject } from 'react'
import { Button } from '@/components/ui/Button'
import { confirmAction } from '@/components/ui/confirm'
import { IconButton } from '@/components/ui/IconButton'
import { ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { listenFingerTaps } from '@/map/editor/fingerTaps'
import { UndoRefused } from '@/map/editor/featureHistory'
import { historyShortcut, StepRefused } from '@/map/editor/history'
import type { Change } from '@/map/editor/steps'
import { usePlanting } from '@/map/plants/store'
import { canBePlanned } from '@/map/scenario'
import { shownVariantId } from '@/map/variants/store'
import { linesOf } from '@/relief/arrange'
import type { ReliefController } from '@/relief/controller'
import { toGrid } from '@/relief/grid'
import { GROWTH_YEARS, type GrowingPlantsData } from '@/relief/growth'
import { Settle } from '@/relief/keep/Settle'
import { keepLand } from '@/relief/keep/keepLand'
import type { Keeper, KeeperState } from '@/relief/keep/keeper'
import type { LandPage } from '@/relief/keep/land'
import { elementName, quoted } from '@/relief/keep/names'
import { tellSteps } from '@/relief/keep/tellSteps'
import { paletteNeeds, palettePlant } from '@/relief/paletteItem'
import { GuildCard } from '@/relief/guild/GuildCard'
import { metOf, type MetItem } from '@/relief/guild/met'
import { offersOf } from '@/relief/guild/offers'
import { heldBy, movedAsOne } from '@/relief/guild/places'
import { supportsOf, useGuild } from '@/relief/guild/useGuild'
import { useSee } from '@/relief/guild/useSee'
import type { PaletteItem, PlantingState } from '@/types/plants'
import type { MapFeature } from '@/types'
import { Bud } from './Bud.tsx'
import type { Spot } from './drain.ts'
import { Godet } from './Godet.tsx'
import { StrokeHand, type Focus, type HandState, type Ink, type Made, type Work } from './hand.ts'
import { PATH_INK, type PathInk } from './pathStroke.ts'
import { Pinned } from './Pinned.tsx'
import type { PlantInk } from './plantStroke.ts'
import { spacingOf } from './planting.ts'
import type { ProposalsHandle } from '@/relief/proposals/Proposals'
import type { WhoseAi } from '@/relief/proposals/whose.ts'
import { isProposal } from '@/relief/proposals/proposals.ts'
import type { RepairHandle } from '@/relief/repair/Repair'
import { useMeasured } from '@/relief/start/useMeasured'
import { stepOf } from './stepOf.ts'
import { closeLine, fine, joined, madeLines, noteLines, type Lines } from './words.ts'
import { Warned } from './Warned.tsx'
import type { Close } from './near.ts'
import './stroke.css'

export type StrokeHandHandle = {
  /** A plant chosen in « Ajouter » becomes the ink. */
  take: (item: PaletteItem) => void
  /** Drawing or carrying: what others change can wait a moment. */
  holding: () => boolean
  /** « Annuler » and « Rétablir » of the page: one history for all that is done in 3D. */
  step: (direction: 'undo' | 'redo') => void
}

type Growth = { target: number; set: (year: number) => void }

type Props = {
  ref?: Ref<StrokeHandHandle>
  mapId: number
  controller: RefObject<ReliefController | null>
  /** The element that holds the 3D picture. */
  surface: RefObject<HTMLDivElement | null>
  touch: boolean
  /** Whether the hand can draw now: no other tool of the page holds the pointer. */
  active: boolean
  /** Drawn in « Le projet », as the page's other tools do. */
  project: boolean
  elements: MapFeature[]
  /** Who asked an AI for what it proposes. */
  whose: WhoseAi
  growing: GrowingPlantsData
  growth: Growth
  /** The year of the plan one is in. */
  today: number
  /** The element whose sheet is open. */
  selectedId: number | null
  /** What the page and the keeper of its land give each other (relief/keep). */
  land: LandPage
  /** An ink is taken: the page closes what is open, and shows the project to plant in. */
  onTake: (ink: Ink) => void
  onMore: (page: 'root' | 'plants') => void
  onSheet: (id: number) => void
  /** The composition of a patch is saved: what grows in 3D with it. */
  onPlanted: () => void
  /** Something is taken in hand: the page's own cards close. */
  onHeld: () => void
  /** The element in hand, alone and known to the map; null: none. */
  onHolds?: (id: number | null) => void
  /** Another empty hand works on the land for now (relief/start: the outline, the first marks), with its own page: the inks are put away. */
  guest?: (lent: GuestHand) => ReactNode
}

/** What a guest hand works with: the paper and the pointers, the keeper of the land, « Annuler », and what it last did. */
export type GuestHand = { hand: StrokeHand; keeper: Keeper; kept: KeeperState; active: boolean; onStep: (direction: 'undo' | 'redo') => void; said: string | null; say: (text: string | null) => void }

const SWATCHES = 6
/** The tag of what was just drawn stays this long (ms), as « Annuler » does. */
const TAG_MS = 7000
/** What a step did is said this long (ms), and longer when there is more to read. */
const SAID_MS = 3600
const READ_MS = 60
/** Leaving the page waits at most this long (ms) for what is on its way. */
const LEAVE_MS = 4000

/** Lessons are given once. */
function learnt(key: string): boolean {
  try { return window.localStorage.getItem(`relief.hand.${key}`) === 'yes' } catch { return false }
}
function learn(key: string) {
  try { window.localStorage.setItem(`relief.hand.${key}`, 'yes') } catch { /* private mode: told again next time */ }
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The new hand of the 3D view: an ink, the land that answers, the plants and works it makes, and all of it kept. */
export default function StrokeHandLayer(props: Props) {
  const { ref, mapId, controller, surface, land } = props
  const latest = useRef(props)
  latest.current = props
  const paper = useRef<HTMLCanvasElement>(null)
  const [parts, setParts] = useState<{ hand: StrokeHand; keeper: Keeper } | null>(null)

  useEffect(() => {
    const ground = controller.current?.strokeLand
    if (!ground || !surface.current || !paper.current) return
    const made: { hand?: StrokeHand } = {}
    const keeper = keepLand(land, mapId, () => made.hand?.landed())
    const hand = made.hand = new StrokeHand({
      land: ground, surface: surface.current, paper: paper.current, calm: reducedMotion(),
      words: { december: t('relief_stroke.halo.december'), june: t('relief_stroke.halo.june'), noon: t('relief_stroke.halo.noon') },
      nameOf: (feature) => elementName(mapId, feature), metres: fine, today: () => latest.current.today,
      send: (work, about) => send(work, about, keeper, latest.current.project, made.hand!),
    })
    if (import.meta.env.MODE === 'development') Object.assign(window, { __hand: hand, __keeper: keeper })
    setParts({ hand, keeper })
    return () => {
      hand.dispose()
      keeper.dispose()
      land.keeper.current = null
      setParts(null)
    }
  }, [controller, surface, land, mapId])

  const root = surface.current?.closest<HTMLElement>('[data-relief-page]') ?? null
  useEffect(() => {
    if (!root) return
    root.dataset.strokeHand = ''
    return () => { delete root.dataset.strokeHand }
  }, [root])

  return (
    <>
      <canvas ref={paper} width={1} height={1} className="stroke-keeps pointer-events-none absolute inset-0 size-full" aria-hidden />
      {parts && <HandParts key={mapId} {...props} ref={ref} hand={parts.hand} keeper={parts.keeper} root={root} />}
    </>
  )
}

/** A stroke is a step of the history like any other; its elements stand on the land at once. */
function send(work: Work, about: Pick<Made, 'note' | 'ink'>, keeper: Keeper, project: boolean, hand: StrokeHand): number[] {
  const step = stepOf(work, about, {
    variant: project ? shownVariantId() : null, planned: (layer, kind) => project && canBePlanned(layer, kind), fresh: () => keeper.fresh(),
    climbs: (at) => heldBy(toGrid(hand.land.meta, at), supportsOf(hand, () => '')),
  })
  keeper.do(step.label, step.changes, { readsEnds: step.readsEnds })
  return step.changes.map((change) => change.id)
}

function HandParts({ ref, hand, keeper, root, mapId, controller, surface, touch, active, elements, whose, growing, growth, today, selectedId, land, onTake, onMore, onSheet, onHeld, onHolds, guest }: Props & { hand: StrokeHand; keeper: Keeper; root: HTMLElement | null }) {
  const state = useSyncExternalStore(hand.subscribe, hand.get)
  const kept = useSyncExternalStore(keeper.subscribe, keeper.get)
  const { ink, drawing, note, closes, made, budding } = state
  const { data } = usePlanting(mapId)
  const phone = useMediaQuery('(max-width: 639px)')
  const [recent, setRecent] = useState<string[]>([])
  // On foot or for a car: the path keeps the last one chosen.
  const [pathInk, setPathInk] = useState<PathInk>(PATH_INK)
  const growthRef = useRef(growth)
  growthRef.current = growth
  const repair = useRef<RepairHandle | null>(null)
  const proposing = useRef<ProposalsHandle | null>(null)

  const inks = useMemo(() => {
    const all = withinReach(mapId, data, recent).map((item) => inkOf(mapId, item, today))
    const rank = (one: PlantInk) => { const i = recent.indexOf(one.key); return i < 0 ? recent.length : i }
    return all.map((one, i) => ({ one, i })).sort((a, b) => rank(a.one) - rank(b.one) || a.i - b.i).slice(0, SWATCHES).map(({ one }) => one)
    // `data` brings the growth of each species with the palette.
  }, [data, recent, mapId, today])

  // A plant in hand is shown grown, fifteen years on, unless another year is chosen; put down, the year comes back.
  const lent = useRef<{ from: number; to: number } | null>(null)
  function lend(on: boolean) {
    const { target, set } = growthRef.current
    if (on) {
      if (lent.current || Math.round(target) !== today) return
      lent.current = { from: target, to: Math.min(GROWTH_YEARS, today + 15) }
      set(lent.current.to)
    } else if (lent.current) {
      const { from, to } = lent.current
      lent.current = null
      if (target === to) set(from)
    }
  }

  function take(next: Ink | null) {
    if (next) onTake(next)
    if (next?.kind === 'path') setPathInk(next)
    if (next?.kind === 'plant') setRecent((list) => [next.key, ...list.filter((key) => key !== next.key)].slice(0, SWATCHES))
    hand.take(next)
  }
  // Put down with Escape, or by another tool: the year comes back all the same.
  const planting = ink?.kind === 'plant'
  useEffect(() => { lend(planting) }, [planting]) // eslint-disable-line react-hooks/exhaustive-deps
  // What could stand beside it is asked for while it is being planted: the page of the layers opens with its answer.
  useEffect(() => { if (planting) offersOf(mapId).catch(() => { /* asked again by the page itself */ }) }, [planting, mapId])

  // ---- « Annuler » and « Rétablir » : the buttons, the thread of steps, two and three fingers, ⌘Z.
  const [said, setSaid] = useState<string | null>(null)
  useEffect(() => {
    if (!said) return
    const timer = window.setTimeout(() => setSaid(null), Math.max(SAID_MS, said.length * READ_MS))
    return () => window.clearTimeout(timer)
  }, [said])
  useMeasured({ controller, elements, keeper, kept, say: setSaid })
  const [moving, setMoving] = useState(false)
  const [circles, setCircles] = useState(false)
  const [held, setHeld] = useState<readonly number[]>([])
  const heldId = held.length === 1 ? keeper.idOf(held[0]) : null
  useEffect(() => { onHolds?.(heldId != null && heldId > 0 ? heldId : null) }, [heldId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onHolds?.(null), []) // eslint-disable-line react-hooks/exhaustive-deps
  const letGo = () => { hand.letGo(); hand.show(null); repair.current?.letGo() }
  const steps = useMemo(() => tellSteps({ keeper, say: setSaid, seen: ({ changes, outline }) => hand.trail([...(changes ?? []).flatMap((change) => outlinesOf(change, hand)), ...(outline ? [outline.from, outline.to].flatMap(({ boundary }) => (boundary ? linesOf(boundary, (p) => toGrid(hand.land.meta, p)) : [])) : [])]), failed }), [keeper, hand])
  const step = useRef<(direction: 'undo' | 'redo') => void>(() => {})
  step.current = (direction) => {
    if (direction === 'undo' && hand.takeBack()) return
    letGo()
    steps.step(direction)
  }
  const go = (count: number) => { letGo(); steps.go(count) }
  useEffect(() => {
    if (!root || !surface.current) return
    return listenFingerTaps(root, surface.current, (direction) => step.current(direction))
  }, [root, surface])
  const listening = useRef(active)
  listening.current = active
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const direction = historyShortcut(event)
      // While the studio holds a shape, its own ⌘Z takes back a point of it.
      if (!direction || !listening.current) return
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable], dialog, [role="dialog"]')) return
      event.preventDefault()
      event.stopImmediatePropagation()
      step.current(direction)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  useImperativeHandle(ref, () => ({
    take: (item) => take(inkOf(mapId, item, today)),
    holding: () => hand.busy,
    step: (direction) => step.current(direction),
  }))

  useEffect(() => { hand.setActive(active) }, [hand, active])
  useEffect(() => { if (!active) hand.take(null) }, [hand, active])

  // ---- What grows on the map takes the place of what was drawn see-through.
  const stands = useMemo(() => land.keeper.current?.grown(growing, elements) ?? growing, [land, growing, elements])
  const standing = useMemo(() => new Set([...stands.plants.map((p) => p.id), ...stands.patches.filter((p) => p.lines.length > 0).map((p) => p.id)]), [stands])
  useEffect(() => { hand.grown((id) => standing.has(id) || standing.has(keeper.idOf(id))) }, [hand, keeper, standing, made?.ids])
  const plantNamed = useCallback((id: number) => stands.plants.find((p) => p.id === id) ?? null, [stands])
  const nameOf = useCallback((feature: MapFeature | undefined) => elementName(mapId, feature, feature && plantNamed(feature.properties.id)), [mapId, plantNamed])

  // ---- What an AI proposes on the land shown.
  const proposals = useMemo(() => hand.land.features().filter(isProposal), [hand, elements, growing]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- The plant whose sheet is open has its halo and its bud.
  const chosen = useRef(false)
  useEffect(() => {
    const c = controller.current
    // The one plant the empty hand holds has them too, whenever it was planted.
    const id = selectedId ?? (held.length === 1 && !ink && !moving ? held[0] : null)
    const found = id != null ? c?.plantOfFeature(id) : null
    if (!found) {
      if (chosen.current) hand.show(null)
      chosen.current = false
      return
    }
    chosen.current = true
    const { plant, needs } = found
    const focus: Focus = { plant, needs, spot: { x: plant.x, y: plant.y } }
    hand.show(focus)
    // How it does there is known once the terrain is read.
    void c?.strokeLand?.read().then(() => hand.redraw())
  }, [hand, controller, selectedId, growing, held, ink, moving])
  const buddingName = budding && (selectedId != null ? plantNamed(selectedId)?.name : held.length === 1 && !ink ? plantNamed(held[0])?.name : made?.ink.kind === 'plant' ? made.ink.name : ink?.kind === 'plant' ? ink.name : null)

  // ---- The guild around what one last planted, or the plant one holds.
  const [around, setAround] = useState<Spot | null>(null)
  // A climber goes to its wall, maybe out of sight of the tree one was dressing: that one stays the guild one speaks of.
  useEffect(() => { if (made?.ink.kind === 'plant') setAround((was) => (was && made.ink.kind === 'plant' && made.ink.plant.strata === 'vine' ? was : middleOf(made.along))) }, [made?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const planted = hand.land.features().filter(({ properties: { id, layer, kind } }) => held.includes(id) && layer === 'plants' && !kind.startsWith('existing'))
    if (planted.length) setAround(middleOf(planted.flatMap(({ geometry }) => linesOf(geometry, (p) => toGrid(hand.land.meta, p))[0] ?? [])))
  }, [hand, held])
  const guild = useGuild(mapId, hand, stands, around, today, drawing || moving)
  const [asked, setAsked] = useState<{ words: string } | null>(null)
  const see = useSee(controller, hand)

  // ---- Its tag goes after a moment, or with what it speaks of.
  const madeId = made ? (made.ids.length ? keeper.idOf(made.ids[0]) : 0) : null
  const there = made?.ids.some((id) => elements.some((f) => f.properties.id === id || f.properties.id === keeper.idOf(id))) ?? false
  const appeared = useRef<number | null>(null)
  if (made && there) appeared.current = made.id
  const gone = made != null && !there && appeared.current === made.id
  const [resting, setResting] = useState(false)
  useEffect(() => {
    if (!made) return
    if (gone) { hand.letGo(); hand.show(null); return }
    if (resting) return
    const timer = window.setTimeout(() => hand.letGo(), TAG_MS)
    return () => window.clearTimeout(timer)
  }, [hand, made, gone, resting])

  // ---- Leaving: what is on its way gets there first; what waits for the network stays in this browser.
  useEffect(() => {
    const onUnload = (event: BeforeUnloadEvent) => { hand.lay(); if (keeper.fragile) event.preventDefault() }
    window.addEventListener('beforeunload', onUnload)
    let sure = false
    const stop = router.on('before', (event) => {
      const { visit } = event.detail
      hand.lay()
      const { waiting, offline, asked, refused: no } = keeper.get()
      if (sure || !waiting || visit.only.length || visit.method !== 'get') return
      event.preventDefault()
      const leave = () => { sure = true; router.visit(visit.url) }
      const ask = () => confirmAction({
        title: t(keeper.fragile ? 'relief_stroke.leaving.title' : 'relief_repair.leaving.title'),
        body: keeper.fragile ? t('relief_stroke.leaving.body') : t('relief_repair.leaving.body', { count: keeper.get().waiting }), tone: keeper.fragile ? 'danger' : undefined,
        confirmLabel: t('relief_stroke.leaving.confirm'), cancelLabel: t('relief_stroke.leaving.stay'),
      }).then((yes) => { if (yes) leave() })
      if (offline || asked.length || no.length) return void ask()
      void Promise.race([keeper.outbox.settled(), new Promise((resolve) => { window.setTimeout(resolve, LEAVE_MS) })]).then(() => (keeper.get().waiting ? ask() : leave()))
    })
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      stop()
    }
  }, [hand, keeper])

  useEffect(() => {
    if (!root) return
    if (drawing || moving) root.dataset.strokeDrawing = ''
    else delete root.dataset.strokeDrawing
    return () => { delete root.dataset.strokeDrawing }
  }, [root, drawing, moving])

  // ---- What each ink can do, said until it was used once.
  const [known, setKnown] = useState(() => ({ water: learnt('water'), path: learnt('path'), shelter: learnt('shelter'), plant: learnt('plant'), hand: learnt('hand'), walk: learnt('walk'), corners: learnt('corners'), bud: learnt('bud'), level: learnt('level'), stake: learnt('stake') }))
  const teach = useCallback((key: 'water' | 'path' | 'shelter' | 'plant' | 'hand' | 'bud' | 'stake') => {
    learn(key)
    setKnown((current) => (current[key] ? current : { ...current, [key]: true }))
  }, [])
  useEffect(() => { if (made && !known[made.ink.kind]) teach(made.ink.kind) }, [made]) // eslint-disable-line react-hooks/exhaustive-deps
  const lesson = ink && !known[ink.kind] ? `${joined(t(`relief_stroke.lesson.${ink.kind}`))} ${t(touch ? 'relief_stroke.lesson.turn_touch' : 'relief_stroke.lesson.turn_mouse')}` : null
  // One piece of advice for the land itself, once each, on the tag of the first swale, path, shelter and the first tree pulled.
  const [advised, setAdvised] = useState<number | null>(null)
  const advice = made && ADVICE[made.note.kind]
  useEffect(() => {
    if (!made || !advice || known[advice]) return
    setAdvised(made.id)
    learn(advice)
  }, [made, advice, known])
  const [pulledOnce, setPulledOnce] = useState(false)

  return (
    <>
      {note && (
        <TipNote hand={hand} hint={note.kind === 'hint'}>
          <NoteLines lines={noteLines(note, ink?.kind === 'plant' ? ink.name : '', ink?.kind === 'plant' ? ink.spacing : 0)} />
          <Closes closes={closes} className="text-[1.375rem] font-semibold leading-[1.45rem]" />
        </TipNote>
      )}
      {budding && buddingName && !drawing && (
        <Bud
          key={`${budding.spot.x} ${budding.spot.y}`} hand={hand} focus={budding} name={buddingName} growth={{ ...growth, set: (year) => { if (!pulledOnce) setPulledOnce(true); teach('bud'); growth.set(year) } }}
          today={today} touch={touch} hint={!known.bud}
        />
      )}
      {made && !drawing && madeId != null && (
        <MadeTag
          hand={hand} made={made} left={budding != null} saved={madeId > 0} offline={kept.offline}
          advice={warningOf(made) ?? (advised === made.id && advice ? t(`relief_stroke.advice.${advice}`) : null) ?? (pulledOnce && !known.stake && made.note.kind === 'plant' ? t('relief_stroke.advice.stake') : null)}
          onRest={setResting} onClose={() => { if (pulledOnce) teach('stake'); hand.letGo() }}
          onSheet={() => { take(null); onSheet(madeId) }}
          onAdjust={() => { const ids = made.ids; take(null); repair.current?.take(ids) }}
          onUndo={() => step.current('undo')}
        />
      )}
      <Settle hand={hand} keeper={keeper} state={kept} elements={elements} nameOf={nameOf} onSettled={steps.settled} />
      {guest ? guest({ hand, keeper, kept, active, onStep: (direction) => step.current(direction), said: said && quoted(said), say: setSaid }) : (
        <Suspense fallback={null}>
          <Repair
            ref={repair} mapId={mapId} hand={hand} keeper={keeper} across={land.across} today={today} touch={touch} active={active && !ink} nameOf={nameOf} whose={whose}
            onHeld={() => { teach('hand'); hand.letGo(); hand.show(null); onHeld() }} onSheet={onSheet} onSaid={setSaid}
            onDecide={(proposal, accept) => proposing.current?.decide(proposal, accept)}
            onState={(now) => { setMoving(now.moving); setCircles(now.circles); setHeld(now.ids) }}
          />
          {proposals.length > 0 && active && (
            <Proposals
              ref={proposing} hand={hand} keeper={keeper} controller={controller} proposals={proposals} nameOf={nameOf} whose={whose} held={held}
              quiet={drawing || moving || !!ink || circles} room={made == null}
              take={(id) => { if (id == null) return repair.current?.letGo(); take(null); repair.current?.take([id]) }} say={setSaid}
            />
          )}
        </Suspense>
      )}
      {active && !guest && (
        <Godet
          mapId={mapId} onPlant={(item) => { repair.current?.letGo(); take(inkOf(mapId, item, today)) }} asked={asked} types={!held.length && selectedId == null}
          above={guild && (!ink || ink.kind === 'plant') && (
            <GuildCard
              mapId={mapId} hand={hand} guild={guild} ink={ink} year={growth.target} today={today} quiet={drawing || moving} small={phone} holding={held.length > 0} nameOf={nameOf}
              onTake={(item) => { repair.current?.letGo(); take(inkOf(mapId, item, today)) }} onSearch={(words) => setAsked({ words })}
              onMoveAll={() => {
                const { ids, stay } = movedAsOne(guild, supportsOf(hand, () => ''))
                take(null)
                repair.current?.take(ids)
                if (stay.length) setSaid(t('relief_guild.card.stays_put', { names: [...new Set(stay.map(({ name }) => name))].join(', '), count: stay.length }))
              }} onSee={see}
            />
          )}
          ink={ink} inks={inks} pathInk={pathInk} onTake={(next) => { if (!next) repair.current?.letGo(); take(next) }} onMore={(page) => { hand.letGo(); onMore(page) }} touch={touch} quiet={drawing || moving}
          kept={kept} onStep={(direction) => step.current(direction)} onGo={go} onOpen={letGo} said={said && quoted(said)} lesson={lesson} circles={circles} onCircle={(on) => repair.current?.circle(on)}
        />
      )}
    </>
  )
}

const Repair = lazy(() => import('@/relief/repair/Repair'))
const Proposals = lazy(() => import('@/relief/proposals/Proposals'))

const failed = (error: unknown) => (error instanceof UndoRefused || error instanceof StepRefused ? error.message
  : t('undo.failed', { message: error instanceof ApiError && typeof error.data.message === 'string' ? error.data.message : t('relief_repair.lost') }))

/** Where a step had something, and where it has it now: a line in pencil, for a moment. */
function outlinesOf(change: Change, hand: StrokeHand): Spot[][] {
  const { meta } = hand.land
  const at = change.is === 'edited' ? [change.from.geometry?.[0], change.to.geometry?.[0]] : [change.state.geometry]
  return at.flatMap((geometry) => (geometry ? linesOf(geometry as Geometry, (p) => toGrid(meta, p)) : []))
}

/** What to go and see on the land, said once with the first of each. */
const ADVICE: Partial<Record<Made['note']['kind'], 'level' | 'walk' | 'corners'>> = { swale: 'level', path: 'walk', shelter: 'corners' }

/** What to change in what was just drawn, each time it asks for it. */
function warningOf({ note }: Made): string | null {
  if (note.kind === 'ditch') return t('relief_stroke.advice.ditch')
  if (note.kind === 'path' && note.steepest?.climb === 'steep') return t(note.way === 'path' ? 'relief_stroke.advice.steep_path' : 'relief_stroke.advice.steep_track')
  return null
}

function middleOf(line: readonly Spot[]): Spot | null {
  return line.length ? { x: line.reduce((sum, p) => sum + p.x, 0) / line.length, y: line.reduce((sum, p) => sum + p.y, 0) / line.length } : null
}

/** The palette, then what was planted or used here without being filed in it. */
function withinReach(mapId: number, data: PlantingState | null, recent: readonly string[]): MetItem[] {
  const palette: MetItem[] = data?.palette ?? []
  const known = new Set(palette.map(({ speciesId, varietyId }) => `${speciesId}:${varietyId ?? ''}`))
  const others = [
    ...recent.flatMap((key) => { const [species, variety] = key.split(':'); return metOf(mapId, Number(species), variety ? Number(variety) : null)?.item ?? [] }),
    ...(data?.onMap ?? []).flatMap(({ speciesId, varietyId, name, latinName, strata }): MetItem[] => {
      const species = data?.species[speciesId]
      return species ? [{ id: null, speciesId, varietyId, strata: null, effectiveStrata: strata, role: null, notes: null, targetCount: null, position: 0, name, latinName, species, variety: varietyId != null ? data?.varieties[varietyId] ?? null : null, planned: 0, placed: 0, planted: 0 }] : []
    }),
  ]
  return [...palette, ...others.filter(({ speciesId, varietyId }) => { const key = `${speciesId}:${varietyId ?? ''}`; return !known.has(key) && !!known.add(key) })]
}

/** The ink of a plant, of the palette or of the catalogue. */
function inkOf(mapId: number, item: MetItem, today: number): PlantInk {
  const plant = palettePlant(mapId, item, today)
  return {
    kind: 'plant', key: `${item.speciesId}:${item.varietyId ?? ''}`, speciesId: item.speciesId, varietyId: item.varietyId,
    name: item.name, plant, needs: paletteNeeds(item), spacing: spacingOf(plant.spreadM, plant.strata),
  }
}

function NoteLines({ lines: { title, more } }: { lines: Lines }) {
  return (
    <>
      {title && <span className="block text-[1.75rem] font-bold leading-7">{title}</span>}
      {more.map((line) => <span key={line} className="block text-[1.375rem] font-semibold leading-[1.45rem]">{line}</span>)}
    </>
  )
}

function Closes({ closes, className }: { closes: Close[]; className: string }) {
  return closes.map((close) => (close.tone === 'far'
    ? <span key={`${close.rule} ${close.other.id}`} className={clsx('mt-1 block', className)}>{closeLine(close)}</span>
    : <Warned key={`${close.rule} ${close.other.id}`} tone={close.tone} className={className}>{closeLine(close)}</Warned>))
}

/** What the land answers, in handwriting beside the tip. */
function TipNote({ hand, hint, children }: { hand: StrokeHand; hint: boolean; children: ReactNode }) {
  return (
    <p
      ref={hand.tipRef} role={hint ? 'status' : undefined} aria-hidden={hint ? undefined : true}
      className="stroke-keeps pointer-events-none absolute left-0 top-0 z-20 max-w-80 text-balance rounded-2xl bg-paper/90 px-3.5 py-2 font-hand text-loam-900 shadow-[0_3px_12px_rgb(26_26_26/0.18)]"
    >
      {children}
    </p>
  )
}

/** What was just drawn, with its exact figures, for a moment. */
function MadeTag({ hand, made, left, saved, offline, advice, onRest, onClose, onSheet, onAdjust, onUndo }: {
  hand: StrokeHand
  made: Made
  /** The bud of the plant stands there: the tag keeps clear of it. */
  left: boolean
  /** The server has it. */
  saved: boolean
  offline: boolean
  advice: string | null
  onRest: (on: boolean) => void
  onClose: () => void
  onSheet: () => void
  /** Taken in hand, on the land. */
  onAdjust: () => void
  onUndo: () => void
}) {
  const { title, more } = madeLines(made)
  return (
    <Pinned hand={hand} at={made.at} along={made.along} gap={left ? 46 : 22} onRest={onRest} className="pointer-events-none w-76 rounded-2xl bg-paper p-3.5 pb-2 shadow-[0_8px_24px_rgb(26_26_26/0.22)] ring-1 ring-loam-200 [&_button]:pointer-events-auto">
      <div className="flex items-start gap-1">
        <p className="min-w-0 flex-1 font-serif text-xl font-semibold leading-tight text-loam-900">{title}</p>
        <IconButton label={t('relief_stroke.made.close')} onClick={onClose} className="-mr-2 -mt-2 size-12!"><X /></IconButton>
      </div>
      {more.map((line) => <p key={line} className="text-sm leading-snug text-loam-800">{line}</p>)}
      <Closes closes={made.closes} className="text-sm leading-snug" />
      {advice && <p className="mt-2 border-l-2 border-leaf-500 pl-2 text-sm leading-snug text-leaf-800">{advice}</p>}
      <div className="-mx-2 mt-1 flex flex-wrap items-center">
        {saved ? (
          <Button size="sm" variant="ghost" className="min-h-12" onClick={onSheet}><FileText className="size-4" aria-hidden />{t('relief_stroke.made.sheet')}</Button>
        ) : (
          <span className="flex min-h-12 items-center gap-1.5 px-3 text-sm text-loam-700">
            {offline ? <Hourglass className="size-4 text-humus-700" aria-hidden /> : <Loader2 className="size-4 animate-spin" aria-hidden />}{t(offline ? 'relief_repair.waiting.short' : 'relief_stroke.made.saving')}
          </span>
        )}
        <Button size="sm" variant="ghost" className="min-h-12" onClick={onAdjust}><Move className="size-4" aria-hidden />{t('relief_stroke.made.adjust')}</Button>
        <Button size="sm" variant="ghost" className="min-h-12" onClick={onUndo}><Undo2 className="size-4" aria-hidden />{t('relief_stroke.made.undo')}</Button>
      </div>
    </Pinned>
  )
}

export type { HandState }
