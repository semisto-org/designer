import { Marker, type Map as MapLibreMap } from 'maplibre-gl'
import { ArrowLeft, ArrowRight, Bird, BookOpenText, CloudRain, Clock, Footprints, House, Scale, Wheat, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { IconButton } from '@/components/ui/IconButton'
import { NumberPin } from '@/components/ui/NumberPin'
import { Segmented } from '@/components/ui/Segmented'
import { t } from '@/lib/i18n'
import { useMapInstance } from '@/map/MapContext'
import { Here, useChange } from '@/territories/change/Change'
import { DETAIL_LAYER } from '@/territories/maquette/detailLayer'
import { chaptersOf } from '@/territories/plan/chapters'
import { Story } from '@/territories/plan/Story'
import { KINDS, amount, count } from '@/territories/plan/words'
import { hush } from '@/territories/storm/hush'
import { useWater } from '@/territories/storm/useWater'
import { Said } from '@/territories/Said'
import { Swatch, Work } from '@/territories/works/Work'
import { useAsked, usePlants, useWorks } from '@/territories/works/useWorks'
import type { BBox } from '@/types'
import type { DetailedModel, PlanKind, PlanPlace, PlanSpot, Storm, StormWorks } from '@/types/territories'

const p = (key: string, options?: Record<string, string | number>) => t(`territories.plan.${key}`, options)

const YEARS = ['1', '5', '15', '30'] as const
type Year = (typeof YEARS)[number]
/** The garden grows before one's eyes when the plan opens: its thirty years, in so many seconds. */
const GROWTH = 6
/** How low and near one stands at a place of the visit. */
const NEAR = { zoom: 15.2, pitch: 62 }
const NOWHERE: PlanPlace[] = []

/**
 * What a team that brings landscapes back to life would do with this
 * commune (Flood::Plan): each work painted where it goes, the trees at year
 * 1, 5, 15 or 30. It is told in a few pages for who has to decide (Story),
 * and visited place by place, each with its reason and who to meet
 * there. A click on any work asks about it. The map stays whole: what is said
 * goes to `panel`, the column beside it.
 */
export function PlanView({ plan, storm, detail, bbox, panel, start, page, onPlace, onPage, onRain, onClose }: {
  plan: StormWorks; storm: Storm; detail: DetailedModel; bbox: BBox; panel: HTMLElement | null
  /** The place or the page it opens on (1 is the first), and what tells the address. */
  start: number | null; page: number | null; onPlace: (place: number | null) => void; onPage: (page: number | null) => void
  onRain: () => void; onClose: () => void
}) {
  const map = useMapInstance()
  const works = plan.works
  const visits = works?.visits ?? NOWHERE
  const chapters = useMemo(() => chaptersOf(plan, storm, plan.works ? KINDS.filter((kind) => amount(kind, plan.works as NonNullable<StormWorks['works']>)) : []), [plan, storm])
  const [reading, setReading] = useState(() => (page && chapters[page - 1] ? page - 1 : null))
  const [step, setStep] = useState(() => (reading == null && start && visits[start - 1] ? start - 1 : null))
  const [asked, setAsked] = useState<PlanSpot | null>(null)
  const [here, setHere] = useState<{ lng: number; lat: number } | null>(null)
  const [year, setYear] = useState<Year>('30')
  const growing = useRef(0)
  const chapter = reading == null ? null : chapters[reading]
  const spot: PlanSpot | null = asked ?? (step == null ? null : visits[step])

  // A page of the story shows its own works; elsewhere, the kind one asks about.
  const only = useMemo<PlanKind[] | null>(() => {
    if (spot) return spot.kind === 'town' ? null : [spot.kind]
    return chapter?.kinds ?? null
  }, [spot, chapter])
  useWorks(map, plan, { detail, look: 'plan', only, pinned: visits })

  const beside = chapter?.scenario === 'neighbours' && storm.neighbours ? storm.neighbours : plan
  const view = asked ? null : chapter?.water ?? null
  const { waiting } = useWater(map, { detail, bbox, hours: storm.hours ?? 1, water: beside, before: storm, view })
  const telling = view === 'change' || view === 'origin'
  const sheet = useChange(beside, telling)
  const under = telling ? 'change' : 'plan'
  useEffect(() => (map ? hush(map, under) : undefined), [map, detail, under])

  // The trees grow as the plan opens.
  const plants = usePlants(map, plan.plants, detail, bbox)
  useEffect(() => {
    if (!plants) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    plants.grow(still ? 30 : 0.5)
    if (still) return
    let began: number | null = null
    const grow = (now: number) => {
      if (plants.settled) began ??= now
      const share = began == null ? 0 : Math.min((now - began) / 1000 / GROWTH, 1)
      plants.grow(0.5 + 29.5 * share * share)
      if (share < 1) growing.current = requestAnimationFrame(grow)
    }
    growing.current = requestAnimationFrame(grow)
    return () => cancelAnimationFrame(growing.current)
  }, [plants])

  const showYear = (next: Year) => {
    cancelAnimationFrame(growing.current)
    setYear(next)
    plants?.grow(Number(next))
  }

  // The visit goes from place to place, near the ground; the story stands where its page says.
  const told = useRef({ onPlace, onPage })
  told.current = { onPlace, onPage }
  useEffect(() => {
    told.current.onPlace(step == null ? null : step + 1)
    panel?.parentElement?.scrollTo({ top: 0 })
    const place = step == null ? null : visits[step]
    if (map && place) goTo(map, place, bbox)
  }, [map, step, visits, panel, bbox])
  useEffect(() => {
    told.current.onPage(reading == null ? null : reading + 1)
    panel?.parentElement?.scrollTo({ top: 0 })
    setHere(null)
    const at = reading == null ? null : chapters[reading]
    if (!map || !at) return
    if (at.at) goTo(map, at.at, bbox)
    else seeWhole(map, bbox)
  }, [map, reading, chapters, panel, bbox])

  useAsked(map, chapter && !spot ? chapter.kinds : null, (hit) => {
    setHere(null)
    setAsked(hit)
  }, (place) => setHere(telling ? place : null))

  if (!works) return null
  const grows = plan.plants != null && map?.getLayer(DETAIL_LAYER) != null
  const visit = (place: number | null) => { setAsked(null); setReading(null); setStep(place) }
  const read = (next: number | null) => { setAsked(null); setStep(null); setReading(next) }
  const whole = () => { visit(null); if (step != null && map) seeWhole(map, bbox) }
  const kinds = KINDS.flatMap((kind) => { const text = amount(kind, works); return text ? [{ kind, text }] : [] })
  const title = spot ? p(`kinds.${spot.kind}.name`) : chapter ? p(`story.${chapter.name}.title`) : p('title')
  const over = spot
    ? step != null && !asked ? p('stop', { number: step + 1, count: visits.length }) : [spot.place, spot.stream].filter(Boolean).join(' · ')
    : chapter ? p('story.page', { number: (reading ?? 0) + 1, count: chapters.length }) : ''

  return (
    <>
      {(!chapter || asked) && <Pins map={map} places={visits} at={asked ? null : step} onPick={visit} />}
      {telling && <Here map={map} sheet={sheet} at={here} only={view === 'origin' ? 'origin' : undefined} />}
      {view && waiting && <p role="status" className="absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full bg-white/95 px-4 py-1.5 text-base text-loam-700 shadow">{t('territories.storm.loading')}</p>}
      {grows && !view && (
        <Segmented value={year} onChange={showYear} label={p('years')} className="absolute bottom-14 left-1/2 z-20 -translate-x-1/2 sm:bottom-28 whitespace-nowrap bg-white/95 shadow-lg ring-1 ring-loam-200"
          options={YEARS.map((value) => ({ value, label: p('year', { count: Number(value) }) }))} />
      )}
      {panel && createPortal(
        <section aria-label={p('title')} className="grid gap-5 px-5 pb-8 pt-5 text-base text-loam-800">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {over && <p className="text-loam-600">{over}</p>}
              <Said>{spot && <Swatch kind={spot.kind} />}{title}</Said>
            </div>
            <IconButton label={p('close')} size="sm" onClick={onClose}><X /></IconButton>
          </header>

          {spot ? (
            <>
              <Work key={`${spot.kind}-${asked ? `${spot.m3}-${spot.ha}` : step}`} spot={spot} works={works} age={Number(year) as 1 | 5 | 15 | 30} />
              <div className="flex flex-wrap items-center gap-2">
                {!asked && step != null && step < visits.length - 1 && <Button onClick={() => visit(step + 1)}>{p('next')}<ArrowRight className="h-4 w-4" aria-hidden /></Button>}
                {!asked && step != null && step > 0 && <IconButton label={p('previous')} onClick={() => visit(step - 1)} className="ring-1 ring-loam-200"><ArrowLeft /></IconButton>}
                {asked && chapter ? <Button onClick={() => setAsked(null)}>{p('story.resume')}</Button> : <Button variant="ghost" onClick={whole}>{p('whole')}</Button>}
              </div>
            </>
          ) : chapter && reading != null ? (
            <Story chapters={chapters} at={reading} plan={plan} storm={storm} age={Number(year) as 1 | 5 | 15 | 30} onTurn={read} onAsk={(kind) => setAsked({ kind })} onGo={(place) => { if (map) goTo(map, place, bbox) }} onEnd={() => { read(null); if (map) seeWhole(map, bbox) }} />
          ) : (
            <>
              <p className="font-serif text-xl leading-snug text-loam-900">{p('lead')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => read(0)}><BookOpenText className="h-4 w-4" aria-hidden />{p('story.open', { count: chapters.length })}</Button>
                {visits.length > 0 && <Button variant="secondary" onClick={() => visit(0)}><Footprints className="h-4 w-4" aria-hidden />{p('visit', { count: visits.length })}</Button>}
                <Button variant="secondary" onClick={onRain}><CloudRain className="h-4 w-4" aria-hidden />{p('rain')}</Button>
              </div>
              <Goals plan={plan} />
              {grows && <p aria-live="polite" className="flex items-start gap-2 text-loam-700"><Clock className="mt-1 h-4 w-4 shrink-0 text-loam-500" aria-hidden />{p(`then.y${year}`)}</p>}
              <div className="grid gap-2">
                <h3 className="text-xl">{p('legend')}</h3>
                <ul className="flex flex-wrap gap-1.5">
                  {kinds.map(({ kind, text }) => (
                    <li key={kind}><ChipButton className="text-base" icon={<Swatch kind={kind} />} onClick={() => setAsked({ kind })}>{text}</ChipButton></li>
                  ))}
                </ul>
              </div>
              <Truth plan={plan} />
            </>
          )}
        </section>, panel)}
    </>
  )
}

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Near a place, looking over it towards the middle of the commune: beyond its limits the land is only paper. */
function goTo(map: MapLibreMap, { lng, lat, kind }: { lng: number; lat: number; kind?: PlanKind }, [west, south, east, north]: BBox) {
  const across = ((west + east) / 2 - lng) * Math.cos((lat * Math.PI) / 180)
  const bearing = (Math.atan2(across, (south + north) / 2 - lat) * 180) / Math.PI
  map.flyTo({ center: [lng, lat], zoom: NEAR.zoom + (kind === 'town' || kind === 'basin' ? 0.5 : 0), pitch: NEAR.pitch, bearing, duration: still() ? 0 : 3200 })
}

function seeWhole(map: MapLibreMap, bbox: BBox) {
  map.fitBounds(bbox, { padding: 40, pitch: 50, bearing: -12, duration: still() ? 0 : 2000 })
}

/** The three things a commune asks for, each in one figure. */
function Goals({ plan }: { plan: StormWorks }) {
  const { homes_share, food } = plan.works ?? {}
  const rivers = plan.less?.map(({ less }) => less) ?? []
  const best = Math.max(...rivers, 0)
  const { change } = plan
  return (
    <div className="grid gap-2">
      {change && change.houses_lower > 0
        ? <Goal icon={<House />} title={p('goals.risk')} figure={count(change.houses_lower)} text={p('goals.houses', { all: count(change.houses) })} />
        : plan.less_built != null && plan.less_built >= 0.01
        ? <Goal icon={<House />} title={p('goals.risk')} figure={p('goals.less', { share: count(plan.less_built * 100) })} text={p('goals.built')} />
        : best >= 0.01 && <Goal icon={<House />} title={p('goals.risk')} figure={p('goals.less', { share: count(best * 100) })} text={p('goals.rivers')} />}
      {homes_share && <Goal icon={<Bird />} title={p('goals.life')} figure={p('goals.share', { share: count(homes_share[1] * 100) })} text={p('goals.homes', { before: count(homes_share[0] * 100) })} />}
      {food?.garden && food.orchard && food.forest && (
        <Goal icon={<Wheat />} title={p('goals.food')} figure={count(food.garden.people)} text={p('goals.fed', { fruit: count(food.orchard.people + (food.alley_fruit?.people ?? 0)), nuts: count(food.forest.people + (food.alley_nuts?.people ?? 0)) })} />
      )}
    </div>
  )
}

function Goal({ icon, title, figure, text }: { icon: ReactNode; title: string; figure: string; text: string }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 rounded-2xl bg-loam-50 p-4">
      <p className="font-serif text-4xl tabular-nums leading-none text-loam-900">{figure}</p>
      <div>
        <p className="flex items-center gap-1.5 font-medium text-loam-900 [&_svg]:h-4 [&_svg]:w-4"><span aria-hidden>{icon}</span>{title}</p>
        <p>{text}</p>
      </div>
    </div>
  )
}

/** What is measured, what is worked out, what is assumed. */
function Truth({ plan }: { plan: StormWorks }) {
  const [asking, setAsking] = useState(false)
  const { food, food_sources } = plan.works ?? {}
  return (
    <div className="grid justify-items-start gap-2">
      <ChipButton className="text-base" pressed={asking} aria-expanded={asking} icon={<Scale aria-hidden />} onClick={() => setAsking(!asking)}>{p('truth.ask')}</ChipButton>
      {asking && (
        <>
          <p>{p('truth.measured')}</p>
          <p>{p('truth.placed')}</p>
          <p>{p('truth.effect')}</p>
          <p>{p('truth.life')}</p>
          {food?.garden && food.orchard && food.forest && food_sources && (
            <p>{p(food.alley_fruit ? 'truth.food_rows' : 'truth.food', { rows_nuts: count(food.alley_nuts?.kg_ha ?? 0), rows_fruit: count(food.alley_fruit?.kg_ha ?? 0), garden: count(food.garden.kg_ha), orchard: count(food.orchard.kg_ha), forest: count(food.forest.kg_ha), sources: food_sources })}</p>
          )}
          {plan.attribution && <p className="text-loam-600">{plan.attribution}</p>}
        </>
      )}
    </div>
  )
}

/** The numbered pins of the visit, on the relief. */
function Pins({ map, places, at, onPick }: { map: MapLibreMap | null; places: PlanPlace[]; at: number | null; onPick: (place: number) => void }) {
  const [holders, setHolders] = useState<HTMLElement[]>([])
  useEffect(() => {
    if (!map) return
    const markers = places.map(({ lng, lat }) => new Marker({ element: document.createElement('div'), anchor: 'bottom' }).setLngLat([lng, lat]).addTo(map))
    setHolders(markers.map((marker) => marker.getElement()))
    return () => markers.forEach((marker) => marker.remove())
  }, [map, places])
  return holders.map((holder, k) => places[k] && createPortal(
    <NumberPin label={`${k + 1}. ${p(`kinds.${places[k].kind}.name`)}`} number={k + 1} tone={at === k ? 'humus' : 'prune'} pressed={at === k} onClick={(event) => { event.stopPropagation(); onPick(k) }} />, holder, String(k),
  ))
}
