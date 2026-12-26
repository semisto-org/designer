import { Marker, type Map as MapLibreMap, type MapMouseEvent } from 'maplibre-gl'
import { ArrowLeft, ArrowRight, Bird, CloudRain, Clock, Footprints, House, Scale, Wheat, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { IconButton } from '@/components/ui/IconButton'
import { NumberPin } from '@/components/ui/NumberPin'
import { Segmented } from '@/components/ui/Segmented'
import { t } from '@/lib/i18n'
import { useMapInstance } from '@/map/MapContext'
import { DETAIL_LAYER, DetailLayer } from '@/territories/maquette/detailLayer'
import { stretchAt } from '@/territories/modelView'
import { INKS } from '@/territories/plan/ink'
import { ASKED_LAYERS, brighten, layPlan } from '@/territories/plan/layers'
import { KINDS, amount, count, here, why } from '@/territories/plan/words'
import { hush } from '@/territories/storm/hush'
import type { BBox } from '@/types'
import type { DetailedModel, PlanKind, PlanPlace, PlanSpot, StormWorks } from '@/types/territories'

const p = (key: string, options?: Record<string, string | number>) => t(`territories.plan.${key}`, options)

const PLANTS = 'plan-plants'
const YEARS = ['1', '5', '15', '30'] as const
type Year = (typeof YEARS)[number]
/** The garden grows before one's eyes when the plan opens: its thirty years, in so many seconds. */
const GROWTH = 6
/** How low and near one stands at a place of the visit. */
const NEAR = { zoom: 15.2, pitch: 62 }

/**
 * What a team that brings landscapes back to life would do with this
 * commune (Flood::Plan): each work painted where it goes, the trees at year
 * 1, 5, 15 or 30, and a visit of the places that show it best, each with its
 * reason and who to meet there. A click on any work asks about it. The map
 * stays whole: what is said goes to `panel`, the column beside it.
 */
export function PlanView({ plan, detail, bbox, panel, start, onPlace, onRain, onClose }: {
  plan: StormWorks; detail: DetailedModel; bbox: BBox; panel: HTMLElement | null
  /** The place it opens on (1 is the first), and what tells the address. */
  start: number | null; onPlace: (place: number | null) => void
  onRain: () => void; onClose: () => void
}) {
  const map = useMapInstance()
  const works = plan.works
  const visits = useMemo(() => works?.visits ?? [], [works])
  const [step, setStep] = useState(() => (start && visits[start - 1] ? start - 1 : null))
  const [asked, setAsked] = useState<PlanSpot | null>(null)
  const [year, setYear] = useState<Year>('30')
  const plants = useRef<DetailLayer | null>(null)
  const growing = useRef(0)
  const spot: PlanSpot | null = step == null ? asked : visits[step]

  useEffect(() => (map ? hush(map, 'plan') : undefined), [map, detail])

  useEffect(() => {
    if (!map || !plan.drawing) return
    return layPlan(map, plan.drawing, plan.attribution)
  }, [map, plan.drawing, plan.attribution])

  // The trees, where the maquette's own stand (not on a phone); they grow as the plan opens.
  useEffect(() => {
    if (!map || !plan.plants || !map.getLayer(DETAIL_LAYER)) return
    const own = new DetailLayer({ id: PLANTS, tiles: plan.plants, bbox, level: detail.level ?? 0, stretch: () => stretchAt(map.getZoom()) })
    map.addLayer(own, DETAIL_LAYER)
    plants.current = own
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    own.grow(still ? 30 : 0.5)
    if (!still) {
      let began: number | null = null
      const grow = (now: number) => {
        if (own.settled) began ??= now
        const share = began == null ? 0 : Math.min((now - began) / 1000 / GROWTH, 1)
        own.grow(0.5 + 29.5 * share * share)
        if (share < 1) growing.current = requestAnimationFrame(grow)
      }
      growing.current = requestAnimationFrame(grow)
    }
    return () => {
      cancelAnimationFrame(growing.current)
      plants.current = null
      if (map.getLayer(PLANTS)) map.removeLayer(PLANTS)
    }
  }, [map, plan.plants, detail, bbox])

  const showYear = (next: Year) => {
    cancelAnimationFrame(growing.current)
    setYear(next)
    plants.current?.grow(Number(next))
  }

  useEffect(() => { if (map?.getLayer('plan-areas')) brighten(map, spot && spot.kind !== 'town' ? spot.kind : null) }, [map, spot])

  // The visit: from place to place, near the ground.
  const told = useRef(onPlace)
  told.current = onPlace
  useEffect(() => {
    told.current(step == null ? null : step + 1)
    panel?.parentElement?.scrollTo({ top: 0 })
    const place = step == null ? null : visits[step]
    if (map && place) goTo(map, place)
  }, [map, step, visits, panel])

  useEffect(() => {
    if (!map) return
    const under = (event: MapMouseEvent) => map.queryRenderedFeatures(event.point, { layers: ASKED_LAYERS.filter((id) => map.getLayer(id)) })
      .sort((a, b) => ASKED_LAYERS.indexOf(a.layer.id) - ASKED_LAYERS.indexOf(b.layer.id))[0]
    const click = (event: MapMouseEvent) => {
      const hit = under(event)
      if (!hit) return
      const { kind, ...figures } = hit.properties as PlanSpot
      setStep(null)
      setAsked({ ...figures, kind: (kind as string) === 'dam' ? 'basin' : kind })
    }
    const move = (event: MapMouseEvent) => { map.getCanvas().style.cursor = under(event) ? 'pointer' : '' }
    map.on('click', click)
    map.on('mousemove', move)
    return () => {
      map.off('click', click)
      map.off('mousemove', move)
      map.getCanvas().style.cursor = ''
    }
  }, [map])

  if (!works) return null
  const grows = plan.plants != null && map?.getLayer(DETAIL_LAYER) != null
  const whole = () => {
    setStep(null)
    setAsked(null)
    if (step != null) map?.fitBounds(bbox, { padding: 40, pitch: 50, bearing: -12, duration: 2000 })
  }
  const kinds = KINDS.flatMap((kind) => { const text = amount(kind, works); return text ? [{ kind, text }] : [] })

  return (
    <>
      <Pins map={map} places={visits} at={step} onPick={(place) => { setAsked(null); setStep(place) }} />
      {grows && (
        <Segmented value={year} onChange={showYear} label={p('years')} className="absolute bottom-14 left-1/2 z-20 -translate-x-1/2 sm:bottom-28 whitespace-nowrap bg-white/95 shadow-lg ring-1 ring-loam-200"
          options={YEARS.map((value) => ({ value, label: p('year', { count: Number(value) }) }))} />
      )}
      {panel && createPortal(
        <section aria-label={p('title')} className="grid gap-5 px-5 pb-8 pt-5 text-base text-loam-800">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {step != null && <p className="text-loam-600">{p('stop', { number: step + 1, count: visits.length })}</p>}
              <h2 className="flex items-center gap-2 text-3xl leading-tight">{spot && <Swatch kind={spot.kind} />}{spot ? p(`kinds.${spot.kind}.name`) : p('title')}</h2>
            </div>
            <IconButton label={p('close')} size="sm" onClick={onClose}><X /></IconButton>
          </header>

          {spot ? (
            <>
              <Place key={`${spot.kind}-${step ?? 'asked'}`} spot={spot} works={works} />
              <div className="flex flex-wrap items-center gap-2">
                {step != null && step < visits.length - 1 && <Button onClick={() => setStep(step + 1)}>{p('next')}<ArrowRight className="h-4 w-4" aria-hidden /></Button>}
                {step != null && step > 0 && <IconButton label={p('previous')} onClick={() => setStep(step - 1)} className="ring-1 ring-loam-200"><ArrowLeft /></IconButton>}
                <Button variant="ghost" onClick={whole}>{p('whole')}</Button>
              </div>
            </>
          ) : (
            <>
              <p className="font-serif text-xl leading-snug text-loam-900">{p('lead')}</p>
              <Goals plan={plan} />
              <div className="flex flex-wrap items-center gap-2">
                {visits.length > 0 && <Button onClick={() => setStep(0)}><Footprints className="h-4 w-4" aria-hidden />{p('visit', { count: visits.length })}</Button>}
                <Button variant="secondary" onClick={onRain}><CloudRain className="h-4 w-4" aria-hidden />{p('rain')}</Button>
              </div>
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

function goTo(map: MapLibreMap, { lng, lat, kind }: PlanPlace) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  map.flyTo({ center: [lng, lat], zoom: NEAR.zoom + (kind === 'town' || kind === 'basin' ? 0.5 : 0), pitch: NEAR.pitch, bearing: map.getBearing() + 25, duration: still ? 0 : 3200 })
}

function Swatch({ kind }: { kind: PlanKind }) {
  return <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-loam-900/15" style={{ backgroundColor: INKS[kind] }} />
}

/** One work: what is known of it here, why it goes there, when it serves, and who to go and see it with. */
function Place({ spot, works }: { spot: PlanSpot; works: NonNullable<StormWorks['works']> }) {
  const known = here(spot)
  return (
    <div className="grid gap-3" aria-live="polite">
      {known && <p className="font-medium text-loam-900">{known}</p>}
      <p>{why(spot.kind, works)}</p>
      <p className="flex items-start gap-2 text-loam-700"><Clock className="mt-1 h-4 w-4 shrink-0 text-loam-500" aria-hidden />{p(`kinds.${spot.kind}.time`)}</p>
      <p className="flex items-start gap-2 rounded-xl bg-leaf-50 p-3"><Footprints className="mt-0.5 h-5 w-5 shrink-0 text-leaf-700" aria-hidden />{p(`kinds.${spot.kind}.go`)}</p>
    </div>
  )
}

/** The three things a commune asks for, each in one figure. */
function Goals({ plan }: { plan: StormWorks }) {
  const { homes_share, food } = plan.works ?? {}
  const rivers = plan.less?.map(({ less }) => less) ?? []
  const best = Math.max(...rivers, 0)
  return (
    <div className="grid gap-2">
      {plan.less_built != null && plan.less_built >= 0.01
        ? <Goal icon={<House />} title={p('goals.risk')} figure={p('goals.less', { share: count(plan.less_built * 100) })} text={p('goals.built')} />
        : best >= 0.01 && <Goal icon={<House />} title={p('goals.risk')} figure={p('goals.less', { share: count(best * 100) })} text={p('goals.rivers')} />}
      {homes_share && <Goal icon={<Bird />} title={p('goals.life')} figure={p('goals.share', { share: count(homes_share[1] * 100) })} text={p('goals.homes', { before: count(homes_share[0] * 100) })} />}
      {food?.garden && food.orchard && food.forest && (
        <Goal icon={<Wheat />} title={p('goals.food')} figure={count(food.garden.people)} text={p('goals.fed', { fruit: count(food.orchard.people), nuts: count(food.forest.people) })} />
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
          <p>{p('truth.life')}</p>
          {food?.garden && food.orchard && food.forest && food_sources && (
            <p>{p('truth.food', { garden: count(food.garden.kg_ha), orchard: count(food.orchard.kg_ha), forest: count(food.forest.kg_ha), sources: food_sources })}</p>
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
