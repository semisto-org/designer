import { X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { confirmAction } from '@/components/ui/confirm'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { setVariants, showVariant, useShownVariant, useVariants } from '@/map/variants/store'
import type { MapVariant } from '@/map/variants/variants'
import { useBeside } from './beside.ts'
import type { Day, Year } from './figures.ts'
import { YEARS } from './figures.ts'
import { HalfName } from './HalfName.tsx'
import { Ledger, type From, type Needs } from './Ledger.tsx'
import { pairPlaces, placesOf, type PlacePair } from './places.ts'
import { across, type Half, type IdeasProps } from './types.ts'
import { useFigures } from './useFigures.ts'
import { useIdea } from './useIdea.ts'
import { IdeasEye, standOf } from './view.ts'
import './ideas.css'

/** The year two ideas are first looked at: the trees have their shade, and most of those who plant will see it. */
const FIRST_YEAR: Year = 15
/** Ideas a place can have (MapVariant::MAX_PER_MAP). */
const MOST = 10

type Props = IdeasProps & { half: Half; other: number | null; onOther: (id: number | null) => void; onStart: () => void; starting: boolean }
type Answer = { variants: MapVariant[]; trashed?: number[] }

export default function TwoIdeas(props: Props) {
  const { map, controller, land, landOf, elements, growth, sun, walking, half, onHalf, other, onOther, onStart, starting, acts } = props
  const pane = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const variants = useVariants((s) => s.variants)
  const worked = useShownVariant()
  const beyond = variants.find((idea) => idea.id === other && idea.id !== worked?.id) ?? variants.find((idea) => idea.id !== worked?.id) ?? null
  const here = useIdea(() => landOf.current(worked?.id ?? null))
  const there = useIdea(() => landOf.current(beyond?.id ?? worked?.id ?? null))
  const { beside, standing } = useBeside(controller, pane, beyond ? there : null)
  if (import.meta.env.MODE === 'development') Object.assign(window, { __beside: beside })

  // ---- One eye, one year, one light.
  const [eye, setEye] = useState<IdeasEye | null>(null)
  const [from, setFrom] = useState<From>('aslant')
  const [open, setOpen] = useState(true)
  const sky = useRef<(() => void) | null>(null)
  useEffect(() => {
    const root = page.current?.closest<HTMLElement>('[data-relief-page]')
    if (!root) return
    const own = new IdeasEye(() => controller.current, root)
    setEye(own)
    // Once the picture has its two halves.
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => own.land()))
    if (!sky.current) {
      sky.current = acts.keepSky()
      growth.set(YEARS.find((year) => year === growth.target) ?? FIRST_YEAR)
      acts.noon('summer')
    }
    return () => { cancelAnimationFrame(frame); own.dispose(); setEye(null) }
  }, [controller]) // eslint-disable-line react-hooks/exhaustive-deps
  const stand = useMemo(() => standOf(here.features), [here])
  const day: Day | null = sun.mode === 'instant' && (sun.date === 'summer' || sun.date === 'winter') ? sun.date : null
  const looking: From = walking ? 'stand' : from === 'stand' ? 'aslant' : from

  function look(way: From) {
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
    onHalf(null)
  }, [walking, controller, onHalf])
  // The other idea is gone (thrown away, here or by someone else): one is left, and has the whole picture.
  const alone = !beyond && !starting
  useEffect(() => { if (alone) close() }, [alone, close])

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
  const own = useFigures(controller.current, standing, here, outlines(half), year)
  const others = useFigures(beside, standing, beyond ? there : null, outlines(across(half)), year)
  const [needs, setNeeds] = useState<Record<number, Needs>>({})
  useEffect(() => {
    let over = false
    const timer = window.setTimeout(async () => {
      await land.keeper.current?.settled()
      const { needs: found } = await api<{ needs: Record<number, Needs> }>(`/maps/${map.id}/ideas`).catch(() => ({ needs: null }))
      if (!over && found) setNeeds(found)
    }, 400)
    return () => { over = true; window.clearTimeout(timer) }
  }, [map.id, land, elements, variants])

  // ---- Which idea one draws in, which one is the plan.
  function drawThere() {
    if (!beyond || !worked) return
    onOther(worked.id)
    showVariant(beyond.id)
    onHalf(across(half))
  }
  const change = async (path: string, method: 'PATCH' | 'DELETE', body?: object) => {
    try {
      const answer = await api<Answer>(`/maps/${map.id}/variants/${path}`, { method, ...(body ? { body } : {}) })
      setVariants(answer.variants)
      return answer
    } catch (error) {
      toast((error as Error).message || t('relief_ideas.failed'), { tone: 'error' })
      return null
    }
  }
  async function keep(idea: MapVariant, back = false) {
    const before = variants.find((one) => one.retained)
    if (!(await change(String(idea.id), 'PATCH', { variant: { retained: true } }))) return
    if (back || !before) return void toast(t('relief_ideas.keep.undone', { name: idea.name }))
    toast(t('relief_ideas.keep.done', { name: idea.name, other: before.name }), { tone: 'success', action: { label: t('relief_ideas.undo'), roomy: true, run: () => void keep(before, true) } })
  }
  async function throwAway(idea: MapVariant) {
    const sure = await confirmAction({ title: t('relief_ideas.half.throw_title', { name: idea.name }), body: t('relief_ideas.half.throw_body'), confirmLabel: t('relief_ideas.half.throw'), tone: 'danger' })
    if (!sure) return
    if (idea.id === worked?.id && beyond) drawThere()
    const answer = await change(String(idea.id), 'DELETE')
    if (answer?.trashed?.length) land.learnt([], answer.trashed)
  }

  const away = variants.filter((idea) => idea.id !== worked?.id && idea.id !== beyond?.id)
  const name = (idea: MapVariant | null, side: Half) => idea && (
    <HalfName
      half={side} idea={idea} away={away} worked={idea.id === worked?.id} full={variants.length >= MOST}
      onWork={drawThere} onKeep={() => void keep(idea)} onRename={(value) => void change(String(idea.id), 'PATCH', { variant: { name: value } })}
      onTake={(id) => (idea.id === worked?.id ? showVariant(id) : onOther(id))} onAnother={onStart} onThrow={() => void throwAway(idea)}
    />
  )
  const inOrder = <T,>(mine: T, its: T) => (half === 'first' ? [mine, its] : [its, mine]) as readonly [T, T]
  const need = (idea: MapVariant | null) => (idea ? needs[idea.id] ?? null : null)

  return (
    <div ref={page} className="contents">
      <div ref={pane} className="idea-half idea-beside" data-half={across(half)} data-standing={standing || undefined}>
        <span className="idea-veil" role="status">{!standing && <span className="font-hand text-2xl text-prune-800">{t('relief_ideas.half.waiting')}</span>}</span>
      </div>
      <div className="idea-spine" aria-hidden />
      {name(worked, half)}
      {name(beyond, across(half))}
      <IconButton label={t('relief_ideas.close')} onClick={close} className="idea-close size-[44px]! bg-paper! shadow-lg ring-1 ring-loam-200"><X /></IconButton>
      <Ledger
        names={inOrder(worked?.name ?? '', beyond?.name ?? '')} figures={inOrder(own, others)} needs={inOrder(need(worked), need(beyond))} places={pairs}
        year={growth.target} onYear={growth.set} day={day} onDay={acts.noon} from={looking} onFrom={look} stand={stand?.from ?? null}
        open={open} onOpen={setOpen} lesson={null} outside={null}
      />
    </div>
  )
}
