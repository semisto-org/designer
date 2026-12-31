import { usePage } from '@inertiajs/react'
import { X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { confirmAction } from '@/components/ui/confirm'
import { toast, type ToastAction } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { tf as t } from '@/lib/content'
import { useMapActivity } from '@/lib/mapActivity'
import { showVariant, useShownVariant, useVariants } from '@/map/variants/store'
import type { MapVariant } from '@/map/variants/variants'
import type { IdeaStep } from '@/map/editor/ideaSteps'
import type { OverlayFeature } from '@/relief/overlay'
import { onImage } from '@/relief/renderLoop'
import type { SharedProps } from '@/types'
import { useBeside } from './beside.ts'
import { carried } from './carry.ts'
import { LessonNote, OutsideNote, type NotedOutside } from './Companion.tsx'
import type { Day, Year } from './figures.ts'
import { YEARS } from './figures.ts'
import { HalfName } from './HalfName.tsx'
import { Labels } from './Labels.tsx'
import { Ledger, type From, type Needs } from './Ledger.tsx'
import { lessons } from './lesson.ts'
import type { Side } from './marks.ts'
import { twinOf } from './pair.ts'
import { isVegetables, pairPlaces, placesOf, type PlacePair } from './places.ts'
import { keepOpened, type Opened } from './reopen.ts'
import { namesOn, said } from './said.ts'
import { failedSaid } from './say.ts'
import { Slip } from './Slip.tsx'
import { TouchedCard } from './TouchedCard.tsx'
import { across, type Half, type IdeasProps } from './types.ts'
import { useApart } from './useApart.ts'
import { useDiffer } from './useDiffer.ts'
import { useFigures } from './useFigures.ts'
import { useIdea } from './useIdea.ts'
import { useMarks } from './useMarks.ts'
import { useReach } from './useReach.ts'
import { useTouched } from './useTouched.ts'
import { IdeasEye, standOf } from './view.ts'
import './ideas.css'

/** The year two ideas are first looked at: the trees have their shade, and most of those who plant will see it. */
const FIRST_YEAR: Year = 15
/** Ideas a place can have (MapVariant::MAX_PER_MAP). */
const MOST = 10

type Named = { id: number; name: string }
type Props = IdeasProps & {
  half: Half
  other: number | null
  onOther: (id: number | null) => void
  /** Another idea, copied from this one. */
  onStart: (from: number) => void
  starting: boolean
  onStanding: () => void
  /** What was open when the page was loaded again. */
  before: Opened | null
  thrown: readonly Named[]
  onBack: (idea: Named) => void
  /** « Annuler », on what is said of a step. */
  undo: (token: string) => ToastAction
}
/** What each idea asks to buy, the first element each copy was made from, and what is noted to go and see. */
type Known = { needs: Record<number, Needs>; origins: Record<number, number>; outside: NotedOutside }
/** Without an answer, asked again after so long (ms). */
const AGAIN_MS = 5000

export default function TwoIdeas(props: Props) {
  const { map, controller, land, landOf, elements, growth, sun, walking, half, onHalf, other, onOther, onStart, starting, onStanding, growing, acts, before, thrown, onBack, undo } = props
  const pane = useRef<HTMLDivElement>(null)
  /** The half one works in: the page's own picture. */
  const hold = useRef<HTMLElement | null>(null)
  const page = useRef<HTMLDivElement>(null)
  const variants = useVariants((s) => s.variants)
  const worked = useShownVariant()
  const beyond = variants.find((idea) => idea.id === other && idea.id !== worked?.id) ?? variants.find((idea) => idea.id !== worked?.id) ?? null
  const here = useIdea(() => landOf.current(worked?.id ?? null))
  const there = useIdea(() => landOf.current(beyond?.id ?? worked?.id ?? null))
  const { beside, standing } = useBeside(controller, pane, beyond ? there : null)
  if (import.meta.env.MODE === 'development') Object.assign(window, { __beside: beside })
  useEffect(() => { if (standing) onStanding() }, [standing, onStanding])

  // ---- One eye, one year, one light.
  const [eye, setEye] = useState<IdeasEye | null>(null)
  const [from, setFrom] = useState<From>('aslant')
  const [open, setOpen] = useState(true)
  const sky = useRef<(() => void) | null>(null)
  useEffect(() => {
    const root = page.current?.closest<HTMLElement>('[data-relief-page]')
    if (!root) return
    hold.current = root.querySelector<HTMLElement>('.idea-worked')
    const own = new IdeasEye(() => controller.current, root)
    setEye(own)
    // Once the picture has its two halves.
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => own.land()))
    if (!sky.current) {
      sky.current = acts.keepSky()
      growth.set(before?.year ?? YEARS.find((year) => year === growth.target) ?? FIRST_YEAR)
      acts.noon(before ? before.day : 'summer')
    }
    return () => { cancelAnimationFrame(frame); own.dispose(); setEye(null) }
  }, [controller]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => controller.current?.halvesMoved(), [controller, half])
  const stand = useMemo(() => standOf(here.features), [here])
  const day: Day | null = sun.mode === 'instant' && (sun.date === 'summer' || sun.date === 'winter') ? sun.date : null
  const looking: From = walking ? 'stand' : from === 'stand' ? 'aslant' : from

  // Turned by hand, « D'en haut » is no longer from above.
  const turned = useRef(false)
  useEffect(() => {
    const root = page.current?.closest<HTMLElement>('[data-relief-page]')
    if (!eye || !root) return
    const moves = () => { turned.current = true }
    root.addEventListener('pointerdown', moves, true)
    root.addEventListener('wheel', moves, { capture: true, passive: true })
    const leave = onImage(() => {
      const above = turned.current ? eye.isAbove() : null
      if (above != null) setFrom(above ? 'above' : 'aslant')
    })
    return () => {
      leave()
      root.removeEventListener('pointerdown', moves, true)
      root.removeEventListener('wheel', moves, true)
    }
  }, [eye])

  function look(way: From) {
    turned.current = false
    if (walking && way !== 'stand') controller.current?.stopWalk()
    setFrom(way)
    if (way === 'stand' && stand) eye?.stand(stand)
    else if (way === 'above') eye?.above()
    else eye?.land()
  }

  const close = useCallback(() => {
    if (walking) controller.current?.stopWalk()
    sky.current?.()
    sky.current = null
    // One looked at the plan, and still does if someone keeps another one.
    if (worked?.retained) showVariant(null)
    keepOpened(map.id, null)
    onHalf(null)
  }, [walking, controller, onHalf, map.id, worked?.retained])
  // The other idea is gone (thrown away, here or by someone else): one is left, and has the whole picture.
  const alone = !beyond && !starting
  useEffect(() => { if (alone) close() }, [alone, close])
  // Kept for a reload once both stand: what could not be shown is not tried again and again.
  const [lying, seenAt] = [beyond?.id ?? null, YEARS.find((year) => year === growth.target) ?? null]
  useEffect(() => { if (standing && lying != null) keepOpened(map.id, { half, other: lying, year: seenAt, day }) }, [standing, map.id, half, lying, seenAt, day])

  // ---- What each gives, counted on the land.
  const pairs = useMemo(() => {
    const [a, b] = half === 'first' ? [here, there] : [there, here]
    const found = pairPlaces(placesOf(a.features as never), placesOf(b.features as never))
    const boundary = controller.current?.options.boundary
    // Nothing named yet: the sun of the whole land still says something.
    if (found.length || !boundary) return found
    const whole = { key: 'land', id: 0, kind: 'land', name: null, geometry: boundary as never }
    return [{ key: 'land', kind: 'land', name: null, first: whole, second: whole }] satisfies PlacePair[]
  }, [here, there, half, controller])
  const outlines = (side: Half) => pairs.flatMap((pair) => { const place = pair[side]; return place ? [{ key: pair.key, geometry: place.geometry }] : [] })
  const year = YEARS.find((one) => one === growth.target) ?? FIRST_YEAR
  const own = useFigures(worked?.id ?? null, controller.current, standing, here, outlines(half), year)
  const others = useFigures(beyond?.id ?? null, beside, standing, beyond ? there : null, outlines(across(half)), year)
  const [known, setKnown] = useState<Known | null>(null)
  const needs = known?.needs ?? {}
  // A task noted, ticked or deleted elsewhere: on another tab, by someone else, on the phone.
  const [tasksMoved, setTasksMoved] = useState(0)
  useMapActivity(map.id, 'tasks', usePage<SharedProps>().props.currentUser?.id, () => setTasksMoved((times) => times + 1))
  useEffect(() => {
    let timer = 0
    let over = false
    const ask = async () => {
      await land.keeper.current?.settled()
      const found = await api<Known>(`/maps/${map.id}/ideas`).catch(() => null)
      if (over) return
      if (found) setKnown(found)
      else timer = window.setTimeout(() => void ask(), AGAIN_MS)
    }
    timer = window.setTimeout(() => void ask(), known ? 400 : 0)
    return () => { over = true; window.clearTimeout(timer) }
  }, [map.id, land, elements, variants, tasksMoved]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- What differs, drawn on the land and said in words.
  const [clear, setClear] = useState(false)
  const main = controller.current
  const nameOf = useMemo(() => namesOn(map.id, growing), [map.id, growing])
  const origins = known?.origins
  /** The first element this one was copied from: here a moment ago, or as the map knows it. */
  const rootOf = useCallback((id: number) => {
    let first = id
    // Copies of copies: never so many, and never round in circles.
    for (let steps = 0; steps < 20; steps++) {
      const from = origins?.[first] ?? land.keeper.current?.twinOf(first)
      if (from == null || from === first) break
      first = from
    }
    return first
  }, [origins, land])
  const { differ, sides, count } = useDiffer(elements, rootOf, half === 'first' ? [worked, beyond] : [beyond, worked])
  const [mine, its] = [sides[half], sides[across(half)]]
  useMarks(main, beside, standing, mine, clear)
  useMarks(beside, main, standing, its, clear)

  // ---- From one idea into the other.
  const byId = useMemo(() => new Map(elements.map((feature) => [feature.properties.id, feature])), [elements])
  function trace(ids: readonly number[], into: MapVariant | null) {
    const keeper = land.keeper.current
    const features = ids.flatMap((id) => byId.get(id) ?? [])
    if (!keeper || !into || !features.length) return
    // Which things are the same in both is not known yet: nothing is guessed.
    if (!origins) return void toast(t('relief_ideas.offline'), { tone: 'error' })
    const { changes } = carried(features, into.id, differ, () => keeper.fresh())
    if (!changes.length) return void toast(t('relief_ideas.across.already', { name: into.name }))
    const what = said(features.filter(({ properties: p }) => p.variant_id != null), nameOf)
    keeper.do(t('relief_ideas.across.step', { what, name: into.name }), changes)
    toast(t('relief_ideas.across.done', { what, name: into.name }), { tone: 'success' })
  }
  const [touched, setTouched] = useTouched(beside, pane, (id) => byId.get(id)?.properties.variant_id === beyond?.id)
  const under = touched && byId.get(touched.id)
  const twin = under && twinOf(differ, under.properties.id)

  useApart(land, worked, variants, elements)
  // Read by the ring around what one holds, as it is drawn.
  land.across.current = worked && beyond ? { name: beyond.name, trace: (ids) => trace(ids, beyond) } : null
  useEffect(() => () => { land.across.current = null }, [land])

  // ---- Which idea one draws in, which one is the plan.
  function drawThere() {
    if (!beyond || !worked) return
    onOther(worked.id)
    showVariant(beyond.id)
    onHalf(across(half))
  }
  /** One step to an idea itself, and what to say of it. */
  async function act(step: Exclude<IdeaStep, { is: 'begun' }>, says?: string, tone?: 'success') {
    try {
      const token = await land.keeper.current?.act(step)
      if (token && says) toast(says, { tone, action: undo(token) })
    } catch (error) {
      toast(failedSaid(error), { tone: 'error' })
    }
  }
  const keep = (idea: MapVariant) => {
    const was = variants.find((one) => one.retained)
    return act({ is: 'kept', id: idea.id, was: was?.id ?? null }, was && t('relief_ideas.keep.done', { name: idea.name, other: was.name }), 'success')
  }
  const rename = (idea: MapVariant, name: string) => act({ is: 'named', id: idea.id, name, was: idea.name })
  async function throwAway(idea: MapVariant) {
    const sure = await confirmAction({ title: t('relief_ideas.half.throw_title', { name: idea.name }), body: t('relief_ideas.half.throw_body'), confirmLabel: t('relief_ideas.half.throw'), tone: 'danger', roomy: true })
    if (sure) await act({ is: 'thrown', id: idea.id }, t('relief_ideas.thrown.done', { name: idea.name }))
  }

  const away = variants.filter((idea) => idea.id !== worked?.id && idea.id !== beyond?.id)
  const name = (idea: MapVariant | null, side: Half, words: Side) => idea && (
    <HalfName
      half={side} idea={idea} away={away} worked={idea.id === worked?.id} full={variants.length >= MOST}
      onWork={drawThere} onKeep={() => void keep(idea)} onRename={(value) => void rename(idea, value)}
      onTake={(id) => (idea.id === worked?.id ? showVariant(id) : onOther(id))} onAnother={() => onStart(idea.id)} onThrow={() => void throwAway(idea)}
      thrown={thrown} onBack={onBack}
    >{clear && count > 0 && <Slip side={words} nameOf={nameOf} />}</HalfName>
  )
  const inOrder = <T,>(mine: T, its: T) => (half === 'first' ? [mine, its] : [its, mine]) as readonly [T, T]
  const need = (idea: MapVariant | null) => (idea ? needs[idea.id] ?? null : null)

  // ---- What it means on this land, and what to go and see there.
  const names = inOrder(worked?.name ?? '', beyond?.name ?? '')
  const figures = inOrder(own, others)
  const needed = inOrder(need(worked), need(beyond))
  const ponds = inOrder(here, there).map(({ features }) => features.filter((feature) => feature.properties?.kind === 'pond')) as [OverlayFeature[], OverlayFeature[]]
  /** How high the land lies where something stands, before anything was dug in it. */
  const heightOf = (feature: OverlayFeature) => {
    const rim = (main?.outlinesOf(feature).flat() ?? []).flatMap((p) => main?.landAt(p) ?? [])
    return rim.length ? rim.reduce((sum, altitude) => sum + altitude, 0) / rim.length : null
  }
  const highest = (all: OverlayFeature[]) => all.reduce<{ pond: OverlayFeature; altitude: number } | null>((top, pond) => {
    const altitude = heightOf(pond)
    return altitude != null && (!top || altitude > top.altitude) ? { pond, altitude } : top
  }, null)
  const tops = [highest(ponds[0]), highest(ponds[1])] as const
  const reach = [useReach(map.id, land, tops[0]?.pond as never ?? null), useReach(map.id, land, tops[1]?.pond as never ?? null)] as const
  const garden = pairs.find((pair) => isVegetables(pair.name))?.[half]
  const gardenLies = garden ? heightOf({ type: 'Feature', geometry: garden.geometry, properties: { id: garden.id } } as OverlayFeature) : null
  const learnt = standing ? lessons({
    same: count === 0, places: pairs, hours: [figures[0].hours, figures[1].hours], held: [figures[0].heldM3, figures[1].heldM3], before: [figures[0].beforeM3, figures[1].beforeM3],
    ponds: [tops[0]?.altitude ?? null, tops[1]?.altitude ?? null], reach, garden: garden?.name && gardenLies != null ? { name: garden.name, altitude: gardenLies } : null,
    plants: [needed[0] && needed[0].plants + needed[0].hedge_plants, needed[1] && needed[1].plants + needed[1].hedge_plants],
  }) : []

  return (
    <div ref={page} className="contents">
      <div ref={pane} className="idea-half idea-beside" data-half={across(half)} data-standing={standing || undefined}>
        <span className="idea-veil" role="status">{!standing && <span className="font-hand text-2xl text-prune-800">{t('relief_ideas.half.waiting')}</span>}</span>
      </div>
      <div className="idea-spine" aria-hidden />
      {clear && standing && <Labels controller={main} pane={hold} side={mine} nameOf={nameOf} />}
      {clear && standing && <Labels controller={beside} pane={pane} side={its} nameOf={nameOf} />}
      {name(worked, half, mine)}
      {name(beyond, across(half), its)}
      {standing && beyond && known && (count > 0
        ? (
          <Button variant="ghost" aria-pressed={clear} onClick={() => setClear(!clear)} className="idea-differ min-h-[44px] rounded-none! px-4! font-hand text-xl! font-bold! text-prune-900! hover:bg-paper!">
            <span className={clear ? 'field-underline' : ''}>{t('relief_ideas.differ.button')}</span><span className="tabular-nums text-loam-600">{count}</span>
          </Button>
        )
        : <p className="idea-differ flex min-h-[44px] items-center px-4 font-hand text-xl font-bold text-loam-700">{t('relief_ideas.differ.none')}</p>)}
      {touched && under && worked && beyond && (
        <TouchedCard
          at={touched} name={nameOf(under)} beyond={beyond.name} worked={worked.name} onClose={() => setTouched(null)}
          is={under.properties.variant_id == null || twin?.same ? 'shared' : twin ? 'otherwise' : 'only'} onTrace={() => { setTouched(null); trace([under.properties.id], worked) }}
        />
      )}
      <IconButton label={t('relief_ideas.close')} onClick={close} className="idea-close size-[44px]! bg-paper! shadow-lg ring-1 ring-loam-200"><X /></IconButton>
      <Ledger
        names={names} figures={figures} needs={needed} places={pairs} ponds={[{ count: ponds[0].length, reach: reach[0] }, { count: ponds[1].length, reach: reach[1] }]}
        year={growth.target} onYear={growth.set} day={day} onDay={acts.noon} from={looking} onFrom={look} stand={stand?.from ?? null}
        open={open} onOpen={setOpen}
        lesson={<LessonNote lessons={learnt} names={names} />}
        outside={
          <OutsideNote
            mapId={map.id} lesson={learnt[0] ?? null} names={names} about={{ pond: ponds.flat().map((pond) => Number((pond.properties as { id?: number } | null)?.id)) }}
            noted={known?.outside ?? null} onNoted={(question, task) => setKnown((now) => now && { ...now, outside: { ...now.outside, [question]: task } })}
          />
        }
      />
    </div>
  )
}
