import { Eye, Footprints, Pause, Play, Scale, Waves, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChipButton } from '@/components/ui/ChipButton'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { useMapInstance } from '@/map/MapContext'
import { DETAIL_LAYER } from '@/territories/maquette/detailLayer'
import { stretchAt } from '@/territories/modelView'
import { STORM_LAYER, WaterLayer } from '@/territories/storm/waterLayer'
import type { BBox } from '@/types'
import type { DetailedModel, Storm } from '@/types/territories'

const s = (key: string, options?: Record<string, string | number>) => t(`territories.storm.${key}`, options)

/** Hours of the storm that go by in a second. */
const PACE = 2
const SEEN = 'model-storm-seen'
const SEEN_INK = 'rgb(171, 52, 40)'
/** The picture behind the slider: its height, in the units of its viewBox. */
const TALL = 24

/**
 * A past storm over the maquette, hour by hour: play it, or slide to a
 * moment. The curve behind the slider is how much of the commune is under
 * water; « Est-ce juste ? » says how close the work comes to what was seen
 * and measured then, and where only somebody who was there can tell.
 */
export function StormPlayer({ storm, detail, bbox, start, onClose }: { storm: Storm; detail: DetailedModel; bbox: BBox; start: number | null; onClose: () => void }) {
  const map = useMapInstance()
  const hours = storm.hours ?? 1
  const [moment, setMoment] = useState(start ?? 0)
  const [playing, setPlaying] = useState(() => start == null && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [highest, setHighest] = useState(false)
  const [seen, setSeen] = useState(false)
  const [asking, setAsking] = useState(false)
  const [waiting, setWaiting] = useState(true)
  const layer = useRef<WaterLayer | null>(null)
  const now = useRef(moment)

  useEffect(() => {
    if (!map || !detail.tiles || !storm.sheets || !storm.place) return
    const water = new WaterLayer({ ground: detail.tiles.replace('{kind}', 'ground'), sheets: storm.sheets, place: storm.place, hours, bbox, level: detail.level ?? 0, stretch: () => stretchAt(map.getZoom()).relief })
    water.onWaiting = setWaiting
    water.show(now.current)
    // Over the houses and trees, which hide it where they stand; under the names.
    const layers = map.getStyle().layers.map(({ id }) => id)
    map.addLayer(water, layers[Math.max(layers.indexOf(DETAIL_LAYER), layers.indexOf('model-shade')) + 1])
    layer.current = water
    return () => {
      layer.current = null
      if (map.getLayer(STORM_LAYER)) map.removeLayer(STORM_LAYER)
    }
  }, [map, detail, storm, hours, bbox])

  useEffect(() => { now.current = moment; layer.current?.show(moment, highest) }, [moment, highest])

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

  const flooded = storm.flooded_ha ?? []
  const hour = Math.round(moment)
  const time = new Date(new Date(storm.from ?? 0).getTime() + (hour + 1) * 3_600_000)
  const hectares = (value: number) => value.toLocaleString(localeTag(), { maximumFractionDigits: value < 10 ? 1 : 0 })
  const curve = useMemo(() => {
    const top = Math.max(...flooded, 1)
    const points = flooded.map((value, k) => `${(k / Math.max(flooded.length - 1, 1)) * 100},${TALL - (value / top) * (TALL - 2)}`)
    return `M0,${TALL} L${points.join(' L')} L100,${TALL} Z`
  }, [flooded])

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
              ? s('at_highest', { area: hectares(storm.most ?? 0) })
              : <><span className="font-medium text-loam-900">{time.toLocaleString(localeTag(), { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', timeZone: 'Europe/Brussels' })}</span>{' · '}{s('under_water', { area: hectares(flooded[hour] ?? 0) })}</>}
          </p>
        </div>
        <IconButton label={s('close')} size="sm" onClick={onClose}><X /></IconButton>
      </header>

      <div className="flex items-center gap-3">
        <IconButton label={s(playing ? 'pause' : 'play')} tone="prune" pressed={playing} onClick={play} className="ring-1 ring-prune-200">{playing ? <Pause /> : <Play />}</IconButton>
        <div className="relative min-w-0 flex-1">
          <svg viewBox={`0 0 100 ${TALL}`} preserveAspectRatio="none" className="block h-9 w-full" aria-hidden>
            <path d={curve} className="fill-lichen-300/60" />
          </svg>
          <input type="range" min={0} max={hours - 1} step={0.25} value={moment} aria-label={s('hour')} aria-valuetext={time.toLocaleString(localeTag(), { weekday: 'long', hour: 'numeric', timeZone: 'Europe/Brussels' })}
            onChange={(event) => { setPlaying(false); setHighest(false); setMoment(Number(event.target.value)) }} className="-mt-2 block w-full accent-prune-600" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <ChipButton className="text-base" pressed={highest} icon={<Waves aria-hidden />} onClick={() => { setPlaying(false); setHighest(!highest) }}>{s('highest')}</ChipButton>
        {storm.check && storm.check.seen_ha > 0 && <ChipButton className="text-base" pressed={seen} icon={<Eye aria-hidden />} onClick={() => setSeen(!seen)}>{s('seen')}</ChipButton>}
        <ChipButton className="text-base" pressed={asking} icon={<Scale aria-hidden />} aria-expanded={asking} onClick={() => setAsking(!asking)}>{s('right')}</ChipButton>
        {waiting && <span role="status" className="text-loam-600">{s('loading')}</span>}
      </div>
      {seen && <p className="flex items-center gap-2 text-loam-700"><span aria-hidden className="h-0.5 w-6 shrink-0 bg-clay-500" />{s('seen_legend')}</p>}
      {asking && <Truth storm={storm} onGo={([lng, lat]) => { setPlaying(false); setHighest(true); map?.flyTo({ center: [lng, lat], zoom: 15.8, pitch: 55, duration: 2500 }) }} />}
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
                {s('gauge', { place: gauge.name, river: gauge.river ?? '', share: percent(gauge.peak) })}, {s(gauge.late === 0 ? 'on_time' : gauge.late > 0 ? 'late' : 'early', { count: Math.abs(gauge.late) })}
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
