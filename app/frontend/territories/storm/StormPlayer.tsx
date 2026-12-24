import { Eye, Footprints, Handshake, Map as MapIcon, Pause, Play, Scale, Sprout, Trees, Waves, X } from 'lucide-react'
import { createElement, useEffect, useMemo, useRef, useState } from 'react'
import { ChipButton } from '@/components/ui/ChipButton'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { useMapInstance } from '@/map/MapContext'
import { DETAIL_LAYER, DetailLayer } from '@/territories/maquette/detailLayer'
import { stretchAt } from '@/territories/modelView'
import { hush } from '@/territories/storm/hush'
import { Planted } from '@/territories/storm/Planted'
import { STORM_LAYER, WaterLayer } from '@/territories/storm/waterLayer'
import { useBuild } from '@/territories/useBuild'
import type { BBox } from '@/types'
import type { DetailedModel, Planting, Storm, StormWater } from '@/types/territories'

const s = (key: string, options?: Record<string, string | number>) => t(`territories.storm.${key}`, options)

/** Hours of the storm that go by in a second. */
const PACE = 2
const SEEN = 'model-storm-seen'
const HEDGES = 'model-storm-hedges'
const PLANTINGS: Planting[] = ['planted', 'regenerated', 'neighbours']
const SEEN_INK = 'rgb(171, 52, 40)'
const LANDSCAPES = { planted: Sprout, regenerated: Trees, neighbours: Handshake }
/** The picture behind the slider: its height, in the units of its viewBox. */
const TALL = 24

/**
 * A past storm over the maquette, hour by hour: play it, or slide to a
 * moment. The curve behind the slider is how much of the commune is under
 * water; « Est-ce juste ? » says how close the work comes to what was seen
 * and measured then, and where only somebody who was there can tell.
 *
 * The same rain also runs over other landscapes (Planted): the hour stays,
 * so that they are compared.
 */
export function StormPlayer({ territoryId, storm, canEdit, detail, bbox, start, landscape, onPlan, onClose }: {
  territoryId: number; storm: Storm; canEdit: boolean; detail: DetailedModel; bbox: BBox; start: number | null; landscape: string | null
  onPlan: (plan: Planting) => void; onClose: () => void
}) {
  const map = useMapInstance()
  const [planted, setPlanted] = useState(() => PLANTINGS.find((name) => name === landscape && storm[name]) ?? null)
  const planting = useBuild(`/territories/${territoryId}/storms/${storm.storm}?scenario=${planted ?? 'as_is'}`, storm, (state) => (planted ? state[planted] : undefined))
  const plantings = PLANTINGS.filter((name) => planting.state[name])
  const works = planted ? planting.state[planted] : undefined
  const water: StormWater = works?.sheets ? works : storm
  const hours = storm.hours ?? 1
  const [moment, setMoment] = useState(start ?? 0)
  const [playing, setPlaying] = useState(() => start == null && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [highest, setHighest] = useState(false)
  const [seen, setSeen] = useState(false)
  const [asking, setAsking] = useState(false)
  const [waiting, setWaiting] = useState(true)
  const layer = useRef<WaterLayer | null>(null)
  const now = useRef(moment)
  const top = useRef(highest)

  useEffect(() => {
    if (!map || !detail.tiles || !water.sheets || !water.place) return
    const own = new WaterLayer({ ground: detail.tiles.replace('{kind}', 'ground'), sheets: water.sheets, place: water.place, hours, bbox, level: detail.level ?? 0, stretch: () => stretchAt(map.getZoom()).relief })
    own.onWaiting = setWaiting
    own.show(now.current, top.current)
    // Over the houses and trees, which hide it where they stand; under the names.
    const layers = map.getStyle().layers.map(({ id }) => id)
    map.addLayer(own, layers[Math.max(layers.indexOf(DETAIL_LAYER), layers.indexOf('model-shade')) + 1])
    layer.current = own
    return () => {
      layer.current = null
      if (map.getLayer(STORM_LAYER)) map.removeLayer(STORM_LAYER)
    }
  }, [map, detail, water.sheets, water.place, hours, bbox])

  // The land goes quiet while the player is open.
  useEffect(() => (map ? hush(map) : undefined), [map, detail])

  useEffect(() => { now.current = moment; top.current = highest; layer.current?.show(moment, highest) }, [moment, highest])

  // The hedges and woods stand where the maquette's own trees do (not on a phone).
  const plants = works?.plants
  useEffect(() => {
    if (!map || !plants || !map.getLayer(DETAIL_LAYER)) return
    map.addLayer(new DetailLayer({ id: HEDGES, tiles: plants, bbox, level: detail.level ?? 0, stretch: () => stretchAt(map.getZoom()) }), DETAIL_LAYER)
    return () => { if (map.getLayer(HEDGES)) map.removeLayer(HEDGES) }
  }, [map, plants, detail, bbox])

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
    let shown = now.current
    const step = (time: number) => {
      const passed = Math.min(time - before, 200) / 1000
      before = time
      if (layer.current?.ready) shown = Math.min(shown + passed * PACE, hours - 1)
      layer.current?.tick(time / 1000)
      now.current = shown
      layer.current?.show(shown)
      setMoment(shown)
      if (shown >= hours - 1) setPlaying(false)
      else frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [playing, map, hours])

  const flooded = useMemo(() => water.flooded_ha ?? [], [water.flooded_ha])
  // Both curves are drawn at the same scale.
  const scale = Math.max(...(storm.flooded_ha ?? []), 1)
  const without = works?.sheets ? storm.flooded_ha?.[Math.round(moment)] : undefined
  const hour = Math.round(moment)
  const time = new Date(new Date(storm.from ?? 0).getTime() + (hour + 1) * 3_600_000)
  const hectares = (value: number) => value.toLocaleString(localeTag(), { maximumFractionDigits: value < 10 ? 1 : 0 })
  const curve = useMemo(() => {
    const draw = (values: number[]) => `M0,${TALL} L${values.map((value, k) => `${(k / Math.max(values.length - 1, 1)) * 100},${TALL - (value / scale) * (TALL - 2)}`).join(' L')} L100,${TALL} Z`
    return { now: draw(flooded), before: draw(storm.flooded_ha ?? []) }
  }, [flooded, storm.flooded_ha, scale])

  const play = () => {
    if (!playing && moment >= hours - 1) { now.current = 0; setMoment(0) }
    setHighest(false)
    setPlaying(!playing)
  }

  return (
    <section aria-label={s(`names.${storm.storm}`)} className="absolute inset-x-2 bottom-14 z-20 mx-auto grid max-h-[calc(100%-6rem)] max-w-2xl gap-2 overflow-y-auto rounded-2xl bg-white/95 px-4 py-3 text-base text-loam-800 shadow-lg ring-1 ring-loam-200">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-xl leading-tight text-loam-900">{s(`names.${storm.storm}`)}</h2>
          <p className="tabular-nums text-loam-700" aria-live={playing ? 'off' : 'polite'}>
            {highest
              ? s('at_highest', { area: hectares(water.most ?? 0) })
              : <><span className="font-medium text-loam-900">{time.toLocaleString(localeTag(), { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', timeZone: 'Europe/Brussels' })}</span>{' · '}{s('under_water', { area: hectares(flooded[hour] ?? 0) })}</>}
            {without != null && ` ${s('planted.instead', { area: hectares(highest ? storm.most ?? 0 : without) })}`}
            {highest && works?.works?.welcome_ha != null && `, ${s('regenerated.welcomed', { area: hectares(works.works.welcome_ha) })}`}
          </p>
        </div>
        <IconButton label={s('close')} size="sm" onClick={onClose}><X /></IconButton>
      </header>

      {plantings.length > 0 && (
        <div role="group" aria-label={s('planted.choice')} className="flex flex-wrap gap-1.5">
          <ChipButton className="text-base" pressed={!planted} onClick={() => setPlanted(null)}>{s('planted.without')}</ChipButton>
          {plantings.map((name) => (
            <ChipButton key={name} className="text-base" pressed={planted === name} icon={createElement(LANDSCAPES[name], { 'aria-hidden': true })} onClick={() => { setPlanted(name); setSeen(false) }}>{s(`${name}.with`)}</ChipButton>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3">
        <IconButton label={s(playing ? 'pause' : 'play')} tone="prune" pressed={playing} onClick={play} className="ring-1 ring-prune-200">{playing ? <Pause /> : <Play />}</IconButton>
        <div className="relative min-w-0 flex-1">
          <svg viewBox={`0 0 100 ${TALL}`} preserveAspectRatio="none" className="block h-9 w-full" aria-hidden>
            {without != null && <path d={curve.before} className="fill-loam-300/60" />}
            <path d={curve.now} className="fill-lichen-300/80" />
          </svg>
          <input type="range" min={0} max={hours - 1} step={0.25} value={moment} aria-label={s('hour')} aria-valuetext={time.toLocaleString(localeTag(), { weekday: 'long', hour: 'numeric', timeZone: 'Europe/Brussels' })}
            onChange={(event) => { setPlaying(false); setHighest(false); setMoment(Number(event.target.value)) }} className="-mt-2 block w-full accent-prune-600" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <ChipButton className="text-base" pressed={highest} icon={<Waves aria-hidden />} onClick={() => { setPlaying(false); setHighest(!highest) }}>{s('highest')}</ChipButton>
        {!planted && storm.check && storm.check.seen_ha > 0 && <ChipButton className="text-base" pressed={seen} icon={<Eye aria-hidden />} onClick={() => setSeen(!seen)}>{s('seen')}</ChipButton>}
        {!planted && <ChipButton className="text-base" pressed={asking} icon={<Scale aria-hidden />} aria-expanded={asking} onClick={() => setAsking(!asking)}>{s('right')}</ChipButton>}
        {works?.works && <ChipButton className="text-base" pressed={asking} icon={<Scale aria-hidden />} aria-expanded={asking} onClick={() => setAsking(!asking)}>{s('planted.change')}</ChipButton>}
        {planted && works?.drawing && <ChipButton tone="leaf" className="text-base" icon={<MapIcon aria-hidden />} onClick={() => onPlan(planted)}>{t('territories.plan.see')}</ChipButton>}
        {waiting && <span role="status" className="text-loam-600">{s('loading')}</span>}
      </div>
      {seen && <p className="flex items-center gap-2 text-loam-700"><span aria-hidden className="h-0.5 w-6 shrink-0 bg-clay-500" />{s('seen_legend')}</p>}
      {planted && works && <Planted key={planted} scenario={planted} works={works} open={asking} building={planting} canEdit={canEdit} />}
      {!planted && asking && <Truth storm={storm} onGo={([lng, lat]) => { setPlaying(false); setHighest(true); map?.flyTo({ center: [lng, lat], zoom: 15.8, pitch: 55, duration: 2500 }) }} />}
    </section>
  )
}

/** What is measured, what is worked out, how close it comes; and where to go and ask. */
function Truth({ storm, onGo }: { storm: Storm; onGo: (place: [number, number]) => void }) {
  const percent = (share: number) => Math.round(share * 100)
  const { check } = storm
  return (
    <div className="grid max-h-60 gap-2 overflow-y-auto border-t border-loam-200 pt-2">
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
