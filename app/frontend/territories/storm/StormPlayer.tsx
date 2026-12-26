import type { MultiPolygon } from 'geojson'
import { Eye, Footprints, Handshake, Map as MapIcon, Pause, Play, Scale, Sprout, Trees, X } from 'lucide-react'
import { createElement, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { useMapInstance } from '@/map/MapContext'
import { ChangeLegend, Here, Houses, InView, useChange } from '@/territories/change/Change'
import { hush } from '@/territories/storm/hush'
import { Planted } from '@/territories/storm/Planted'
import { useWater } from '@/territories/storm/useWater'
import { useBuild } from '@/territories/useBuild'
import { useAsked, usePlants, useWorks } from '@/territories/works/useWorks'
import { WorkCard } from '@/territories/works/Work'
import type { BBox } from '@/types'
import type { DetailedModel, PlanKind, PlanSpot, Planting, Storm, StormWater, StormWorks } from '@/types/territories'

const s = (key: string, options?: Record<string, string | number>) => t(`territories.storm.${key}`, options)

/** Hours of the storm that go by in a second. */
const PACE = 2
const SEEN = 'model-storm-seen'
const PLANTINGS: Planting[] = ['planted', 'regenerated', 'neighbours']
const SEEN_INK = 'rgb(171, 52, 40)'
/** The works that explain what changes: the others would hide its colours. */
const HOLDING: PlanKind[] = ['basin', 'wet']
const LANDSCAPES = { planted: Sprout, regenerated: Trees, neighbours: Handshake }
/** The picture behind the slider: its height, in the units of its viewBox. */
const TALL = 24
export type Shown = 'hour' | 'highest' | 'change'
export const SHOWN: Shown[] = ['hour', 'highest', 'change']

/**
 * A past storm over the maquette, hour by hour: play it, or slide to a
 * moment. The curve behind the slider is how much of the commune is under
 * water. The column beside the map (`panel`) says how close the work comes to
 * what was seen and measured then, and where only somebody who was there can tell.
 *
 * The same rain also runs over other landscapes (Planted), their works drawn
 * and named on the land: the hour stays, so that they are compared; and « Ce
 * qui change » paints the difference itself, for no eye finds it between two pictures.
 */
export function StormPlayer({ territoryId, storm, canEdit, detail, bbox, boundary, panel, start, landscape, open, onShow, onPlan, onClose }: {
  territoryId: number; storm: Storm; canEdit: boolean; detail: DetailedModel; bbox: BBox; boundary: MultiPolygon | null; panel: HTMLElement | null; start: number | null; landscape: string | null
  /** What it opens on, and what tells the address. */
  open: Shown | null; onShow: (landscape: Planting | null, shown: Shown) => void
  onPlan: (plan: Planting) => void; onClose: () => void
}) {
  const map = useMapInstance()
  const [planted, setPlanted] = useState(() => PLANTINGS.find((name) => name === landscape && storm[name]) ?? null)
  const planting = useBuild(`/territories/${territoryId}/storms/${storm.storm}?scenario=${planted ?? 'as_is'}`, storm, (state) => (planted ? state[planted] : undefined))
  // Hedges and ponds alone were a first step, which the plan contains: once it is there, two landscapes are enough to choose from.
  const plantings = PLANTINGS.filter((name) => planting.state[name] && (name !== 'planted' || planted === name || !planting.state.regenerated?.sheets))
  const works = planted ? planting.state[planted] : undefined
  // What tells the storm's own highest water from afar comes with a plan: the two were compared.
  const water: StormWater & Pick<StormWorks, 'changes'> = works?.sheets ? works : { ...storm, changes: storm.regenerated?.changes }
  const hours = storm.hours ?? 1
  const still = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const [moment, setMoment] = useState(start ?? 0)
  const [asked, setAsked] = useState<Shown>(open ?? 'hour')
  const shown: Shown = asked === 'change' && !works?.changes ? 'highest' : asked
  const [playing, setPlaying] = useState(() => start == null && !open && !still)
  const [seen, setSeen] = useState(false)
  const [spot, setSpot] = useState<PlanSpot | null>(null)
  const [at, setAt] = useState<{ lng: number; lat: number } | null>(null)
  const now = useRef(moment)
  now.current = moment
  const { layer, waiting } = useWater(map, { detail, bbox, hours, water, before: storm, view: shown === 'highest' && !works?.sheets ? 'before' : shown, moment })
  const drawing = useWorks(map, works?.sheets ? works : undefined, { detail, look: 'rain', only: shown === 'change' ? HOLDING : null })
  usePlants(map, works?.plants, detail, bbox)
  const sheet = useChange(works, shown !== 'hour')
  useAsked(map, (hit) => { setAt(null); setSpot(hit) }, (place) => { setSpot(null); setAt(shown === 'change' ? place : null) })

  // The land goes quiet while the player is open, less so where the works are to be seen on it.
  const under = shown === 'change' ? 'change' : drawing ? 'plan' : 'storm'
  useEffect(() => (map ? hush(map, under) : undefined), [map, detail, under])

  const told = useRef(onShow)
  told.current = onShow
  useEffect(() => told.current(planted, shown), [planted, shown])

  // The outlines the region drew after the flood.
  useEffect(() => {
    if (!map || !seen || !storm.sheets) return
    map.addSource(SEEN, { type: 'geojson', data: storm.sheets.replace('{sheet}', 'seen'), attribution: storm.attribution })
    map.addLayer({ id: SEEN, type: 'line', source: SEEN, layout: { 'line-join': 'round' }, paint: { 'line-color': SEEN_INK, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 15, 3] } }, 'model-shade')
    return () => {
      if (map.getLayer(SEEN)) map.removeLayer(SEEN)
      if (map.getSource(SEEN)) map.removeSource(SEEN)
    }
  }, [map, seen, storm])

  // The storm goes on by itself, and waits for the water of the next hour.
  useEffect(() => {
    if (!playing || !map) return
    let frame = 0
    let before = performance.now()
    let hour = now.current
    const step = (time: number) => {
      const passed = Math.min(time - before, 200) / 1000
      before = time
      if (layer.current?.ready) hour = Math.min(hour + passed * PACE, hours - 1)
      layer.current?.tick(time / 1000)
      layer.current?.show(hour)
      setMoment(hour)
      if (hour >= hours - 1) setPlaying(false)
      else frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [playing, map, hours, layer])

  const flooded = useMemo(() => water.flooded_ha ?? [], [water.flooded_ha])
  // Both curves are drawn at the same scale.
  const scale = Math.max(...(storm.flooded_ha ?? []), 1)
  const without = works?.sheets ? storm.flooded_ha?.[Math.round(moment)] : undefined
  const time = new Date(new Date(storm.from ?? 0).getTime() + (Math.round(moment) + 1) * 3_600_000)
  const hectares = (value: number) => value.toLocaleString(localeTag(), { maximumFractionDigits: value < 10 ? 1 : 0 })
  const curve = useMemo(() => {
    const draw = (values: number[]) => `M0,${TALL} L${values.map((value, k) => `${(k / Math.max(values.length - 1, 1)) * 100},${TALL - (value / scale) * (TALL - 2)}`).join(' L')} L100,${TALL} Z`
    return { now: draw(flooded), before: draw(storm.flooded_ha ?? []) }
  }, [flooded, storm.flooded_ha, scale])

  const show = (next: Shown) => { setPlaying(false); setAt(null); setAsked(next) }
  const play = () => {
    if (!playing && moment >= hours - 1) setMoment((now.current = 0))
    setAsked('hour')
    setPlaying(!playing)
  }
  const goTo = ({ lng, lat }: { lng: number; lat: number }) => {
    setPlaying(false)
    map?.flyTo({ center: [lng, lat], zoom: 15.6, pitch: 50, duration: still ? 0 : 2500 })
  }
  const options = SHOWN.filter((name) => name !== 'change' || works?.changes).map((value) => ({ value, label: s(`shown.${value}`) }))

  // Said beside the map, so that the map stays whole: what one reads the water with, then what it means.
  const said = (
    <section aria-label={s(`names.${storm.storm}`)} className="grid gap-4 px-5 pb-8 pt-5 text-base text-loam-800">
      <header className="flex items-start justify-between gap-3">
        <h2 className="text-3xl leading-tight">{s(works?.works && shown === 'change' ? 'shown.change' : `names.${storm.storm}`)}</h2>
        <IconButton label={s('close')} size="sm" onClick={onClose}><X /></IconButton>
      </header>
      {doubtful(storm) && <p className="flex items-start gap-2 rounded-xl bg-humus-50 p-3 text-humus-900"><Scale className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />{s('doubt')}</p>}
      {shown === 'change' && <p>{s('compared')}</p>}
      {shown !== 'hour' && works?.changes && <InView map={map} sheet={sheet} change={works.change} boundary={boundary} neighbours={planted === 'neighbours'} onGo={(place) => { setAsked('change'); goTo(place) }} />}
      {works?.change && <Houses change={works.change} onGo={(place) => { setAsked('change'); goTo(place) }} />}
      {planted && works && <Planted key={planted} scenario={planted} works={works} building={planting} canEdit={canEdit} />}
      {planted && works?.drawing && <Button variant="secondary" className="justify-self-start" onClick={() => onPlan(planted)}><MapIcon className="h-4 w-4" aria-hidden />{t('territories.plan.see')}</Button>}
      {!planted && storm.check && storm.check.seen_ha > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <ChipButton className="text-base" pressed={seen} icon={<Eye aria-hidden />} onClick={() => setSeen(!seen)}>{s('seen')}</ChipButton>
          {seen && <p className="flex items-center gap-2 text-loam-700"><span aria-hidden className="h-0.5 w-6 shrink-0 bg-clay-500" />{s('seen_legend')}</p>}
        </div>
      )}
      {!planted && <Truth storm={storm} onGo={([lng, lat]) => { setAsked('highest'); goTo({ lng, lat }) }} />}
    </section>
  )

  return (
    <>
      {spot && works?.works && <WorkCard spot={spot} works={works.works} onClose={() => setSpot(null)} />}
      {shown === 'change' && <Here map={map} sheet={sheet} at={at} />}
      <section aria-label={s('player')} className="absolute inset-x-2 bottom-10 z-20 mx-auto grid max-w-2xl gap-2 rounded-2xl bg-white/95 px-4 py-3 text-base text-loam-800 shadow-lg ring-1 ring-loam-200">
        {plantings.length > 0 && (
          <div role="group" aria-label={s('planted.choice')} className="flex flex-wrap gap-1.5">
            <ChipButton className="text-base" pressed={!planted} onClick={() => { setPlanted(null); setSpot(null) }}>{s('planted.without')}</ChipButton>
            {plantings.map((name) => (
              <ChipButton key={name} className="text-base" pressed={planted === name} icon={createElement(LANDSCAPES[name], { 'aria-hidden': true })} onClick={() => { setPlanted(name); setSeen(false); setSpot(null) }}>{s(`${name}.with`)}</ChipButton>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Segmented value={shown} onChange={show} label={s('shown.label')} options={options} />
          {waiting && <span role="status" className="text-loam-600">{s('loading')}</span>}
        </div>
        {shown === 'change' ? <ChangeLegend change={works?.change} /> : (
          <p className="tabular-nums text-loam-700" aria-live={playing ? 'off' : 'polite'}>
            {shown === 'highest' ? s('at_highest', { area: hectares(water.most ?? 0) })
              : <><span className="font-medium text-loam-900">{time.toLocaleString(localeTag(), { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', timeZone: 'Europe/Brussels' })}</span>{' · '}{s('under_water', { area: hectares(flooded[Math.round(moment)] ?? 0) })}</>}
            {without != null && ` ${s('planted.instead', { area: hectares(shown === 'highest' ? storm.most ?? 0 : without) })}`}
            {shown === 'highest' && works?.works?.welcome_ha != null && `, ${s('regenerated.welcomed', { area: hectares(works.works.welcome_ha) })}`}
          </p>
        )}
        {shown === 'hour' && (
          <div className="flex items-center gap-3">
            <IconButton label={s(playing ? 'pause' : 'play')} tone="prune" pressed={playing} onClick={play} className="ring-1 ring-prune-200">{playing ? <Pause /> : <Play />}</IconButton>
            <div className="relative min-w-0 flex-1">
              <svg viewBox={`0 0 100 ${TALL}`} preserveAspectRatio="none" className="block h-9 w-full" aria-hidden>
                {without != null && <path d={curve.before} className="fill-loam-300/60" />}
                <path d={curve.now} className="fill-lichen-300/80" />
              </svg>
              <input type="range" min={0} max={hours - 1} step={0.25} value={moment} aria-label={s('hour')} aria-valuetext={time.toLocaleString(localeTag(), { weekday: 'long', hour: 'numeric', timeZone: 'Europe/Brussels' })}
                onChange={(event) => { setPlaying(false); setMoment(Number(event.target.value)) }} className="-mt-2 block w-full accent-prune-600" />
            </div>
          </div>
        )}
      </section>
      {panel && createPortal(said, panel)}
    </>
  )
}

/** Whether the flood worked out here has little to do with the one the gauges measured. */
const doubtful = ({ check }: Storm) => check != null && check.gauges.length > 0 && check.gauges.every(({ peak }) => peak < 0.4 || peak > 2.5)

/** What is measured, what is worked out, how close it comes; and where to go and ask. */
function Truth({ storm, onGo }: { storm: Storm; onGo: (place: [number, number]) => void }) {
  const percent = (share: number) => Math.round(share * 100)
  const { check } = storm
  return (
    <div className="grid gap-3">
      <h3 className="text-xl">{s('right')}</h3>
      {storm.to_ask && storm.to_ask.length > 0 && (
        <div className="grid gap-1.5 rounded-xl bg-leaf-50 p-3">
          <p className="flex items-start gap-2"><Footprints className="mt-0.5 h-5 w-5 shrink-0 text-leaf-700" aria-hidden />{s('to_ask')}</p>
          <div className="flex flex-wrap gap-1.5">
            {storm.to_ask.map(({ lng, lat, ha }, k) => (
              <ChipButton key={`${lng}-${lat}`} tone="leaf" className="text-base" onClick={() => onGo([lng, lat])}>{s('place', { number: k + 1, area: ha.toLocaleString(localeTag()) })}</ChipButton>
            ))}
          </div>
        </div>
      )}
      {check?.found_share != null && <p>{s('found', { share: percent(check.found_share) })}</p>}
      {check && check.gauges.length > 0 && (
        <div>
          <p>{s('gauges')}</p>
          <ul className="ml-5 list-disc">
            {check.gauges.map((gauge) => (
              <li key={`${gauge.name}-${gauge.km2}`}>
                {s('gauge', { place: gauge.name, river: gauge.river ?? '', km2: gauge.km2, share: percent(gauge.peak) })}, {s(gauge.late === 0 ? 'on_time' : gauge.late > 0 ? 'late' : 'early', { count: Math.abs(gauge.late) })}
                {!gauge.whole && ` ${s('gauge_partial')}`}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p>{s('measured')}</p>
      <p>{s('worked_out')}</p>
      <p>{s('limits')}</p>
      {storm.attribution && <p className="text-loam-600">{storm.attribution}</p>}
    </div>
  )
}
