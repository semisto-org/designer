import { X } from 'lucide-react'
import { useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { PlainButton } from '@/components/ui/PlainButton'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { Cloud } from './art'
import { useRain, type Rain } from './rain'
import { studioStore, useStudio } from './store'
import { alongArc, clockParts, daylight, heldSun, minuteAt, SUN_SEASONS, type SunSeason } from './sun'

const W = 508
const H = 142
const GROUND = 132
const ARC: Record<SunSeason, { rx: number; ry: number }> = { june: { rx: 230, ry: 92 }, equinox: { rx: 189, ry: 64 }, december: { rx: 143, ry: 34 } }
/** The hour is written where the sun of that season does not pass. */
const HOUR: Record<SunSeason, number> = { june: 84, equinox: 100, december: 44 }
/** Where the sun rests until one takes it: a June afternoon. */
const REST = { season: 'june' as SunSeason, minutes: 14 * 60 }

const seasonName = (season: SunSeason) => ({ june: t('studio.sky.june'), equinox: t('studio.sky.equinox'), december: t('studio.sky.december') })[season]
export function clock(minutes: number): string {
  const { hours, minutes: rest } = clockParts(minutes)
  return rest ? t('studio.sky.clock_minutes', { hours, minutes: rest }) : t('studio.sky.clock', { hours })
}

/** Above the land: a cloud one makes rain, and the sun one slides along its day, in June, in March or in December. */
export function Sky({ width }: { width: number }) {
  const cloud = 118
  const { rain, toggle } = useRain()
  return (
    <div className="flex shrink-0 items-start" style={{ width }}>
      <CloudButton rain={rain} toggle={toggle} width={cloud} />
      <SunArc width={Math.min(W, width - cloud - 8)} />
    </div>
  )
}

function CloudButton({ rain, toggle, width }: { rain: Rain; toggle: () => void; width: number }) {
  const say = {
    dry: null, raining: t('studio.sky.rain_look'), preparing: t('studio.sky.rain_preparing'),
    no_outline: t('studio.sky.rain_no_outline'), unavailable: t('studio.sky.rain_unavailable'),
  }[rain]
  return (
    <div className="relative shrink-0" style={{ width }}>
      <PlainButton onClick={toggle} aria-pressed={rain === 'raining'} className="studio-rain pointer-events-auto">
        <Cloud raining={rain === 'raining' || rain === 'preparing'} width={76} />
        <span className="name">{rain === 'raining' || rain === 'preparing' ? t('studio.sky.rain_stop') : t('studio.sky.rain')}</span>
      </PlainButton>
      <p role="status" className={say ? 'studio-say' : 'sr-only'}>{say}</p>
    </div>
  )
}

function SunArc({ width }: { width: number }) {
  const { timeline, instance, map } = useEditor()
  const held = useStudio((s) => s.sun)
  const workshop = useStudio((s) => s.level === 'workshop')
  const box = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const year = Number(timeline.today.slice(0, 4))
  const at = useMemo<[number, number]>(() => (map.center as [number, number] | null) ?? (instance.getCenter().toArray() as [number, number]), [map.center, instance])
  const days = useMemo(() => Object.fromEntries(SUN_SEASONS.map((s) => [s, daylight(s, year, at) ?? { rise: 0, set: 1440 }])) as Record<SunSeason, { rise: number; set: number }>, [year, at])
  const { season, minutes } = held ?? REST
  const day = days[season]
  const k = width / W
  const place = (s: SunSeason, along: number) => {
    const angle = Math.PI * (1 - along)
    return { x: W / 2 + ARC[s].rx * Math.cos(angle), y: GROUND - ARC[s].ry * Math.sin(angle) }
  }
  const sun = place(season, alongArc(minutes, day))
  const hold = (next: SunSeason, when: number) => studioStore.set({ sun: { season: next, minutes: Math.min(days[next].set, Math.max(days[next].rise, when)) } })

  const follow = (event: PointerEvent) => {
    const rect = box.current?.getBoundingClientRect()
    if (!rect) return
    const x = ((event.clientX - rect.left) / k - W / 2) / ARC[season].rx
    hold(season, minuteAt(1 - Math.acos(Math.min(1, Math.max(-1, x))) / Math.PI, day))
  }
  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowRight: 15, ArrowUp: 15, ArrowLeft: -15, ArrowDown: -15, PageUp: 60, PageDown: -60 }[event.key]
    if (step) hold(season, Math.round((minutes + step) / 15) * 15)
    else if (event.key === 'Home') hold(season, day.rise)
    else if (event.key === 'End') hold(season, day.set)
    else return
    event.preventDefault()
  }
  const stands = held && workshop ? heldSun(season, minutes, year, at) : null
  const degrees = (radians: number) => Math.round((radians * 180) / Math.PI)

  return (
    <div className="studio-sun relative shrink-0" style={{ width, height: H * k }} ref={box}>
      <svg aria-hidden viewBox={`0 0 ${W} ${H}`} width={width} height={H * k} className="overflow-visible">
        <g filter="url(#studio-rough)">
          {SUN_SEASONS.map((s) => (
            <path key={s} className="arc" data-season={s} data-on={s === season || undefined} d={`M${W / 2 - ARC[s].rx} ${GROUND}A${ARC[s].rx} ${ARC[s].ry} 0 0 1 ${W / 2 + ARC[s].rx} ${GROUND}`} />
          ))}
          <path className="ground" d={`M2 ${GROUND + 1}H${W - 2}`} />
        </g>
      </svg>
      <p className="studio-hour" style={{ left: '50%', top: `${(held ? HOUR[season] : 78) * k}px` }}>
        {held ? t('studio.sky.at', { hour: clock(minutes), season: seasonName(season) }) : t('studio.sky.invite')}
      </p>
      <PlainButton
        role="slider" aria-label={t('studio.sky.sun')} aria-valuemin={day.rise} aria-valuemax={day.set} aria-valuenow={minutes}
        aria-valuetext={t('studio.sky.at', { hour: clock(minutes), season: seasonName(season) })} onKeyDown={onKey}
        data-resting={!held || undefined} className="studio-orb pointer-events-auto touch-none" style={{ left: sun.x * k, top: sun.y * k }}
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); if (!held) hold(REST.season, REST.minutes) }}
        onPointerMove={(e) => dragging.current && follow(e)}
        onPointerUp={() => { dragging.current = false }} onPointerCancel={() => { dragging.current = false }}
      />
      {held && (
        <div className="studio-seasons pointer-events-auto" style={{ top: GROUND * k + 8 }}>
          <div role="group" aria-label={t('studio.sky.seasons')} className="flex">
            {SUN_SEASONS.map((s) => (
              <PlainButton key={s} aria-pressed={s === season} onClick={() => hold(s, minutes)}>
                {s === 'june' ? t('studio.sky.pick_june') : s === 'equinox' ? t('studio.sky.pick_equinox') : t('studio.sky.pick_december')}
              </PlainButton>
            ))}
          </div>
          {stands && <span className="px-1 text-sm tabular-nums text-loam-600">{t('studio.sky.stands', { azimuth: (degrees(stands.azimuth) + 360) % 360, altitude: degrees(stands.altitude) })}</span>}
          <IconButton size="sm" label={t('studio.sky.rest')} title={t('studio.sky.note')} onClick={() => studioStore.set({ sun: null })}><X aria-hidden /></IconButton>
        </div>
      )}
    </div>
  )
}

