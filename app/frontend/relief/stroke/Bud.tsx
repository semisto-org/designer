import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { GROWTH_YEARS, standsAt } from '@/relief/growth'
import { notches, pulled, PULL_PX } from './budYears.ts'
import type { Focus, StrokeHand } from './hand.ts'
import type { Px } from './recognise.ts'
import { metres } from './words.ts'

type Growth = { target: number; set: (year: number) => void }

/** The green tip on its stem, still closed or opening as the years go. */
function Tip() {
  return (
    <svg viewBox="0 0 44 44" className="size-full!" aria-hidden>
      <path d="M22 5c7 6 9 13 5 21-1.500 3-3 5-5 6-2-1-3.500-3-5-6-4-8-2-15 5-21Z" className="fill-paper stroke-clay-500" strokeWidth="1.6" />
      <path d="M22 34c-7-1-11-6-11-13 6 1 10 5 11 13Zm0 0c7-1 11-6 11-13-6 1-10 5-11 13Z" className="fill-leaf-500 stroke-leaf-800" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * The bud at the top of a plant: pulled up, the garden starts from the young
 * plant of today and goes through its thirty years under the hand; let go, it
 * comes back to the year of the bar.
 */
export function Bud({ hand, focus, name, growth, today, touch, hint }: {
  hand: StrokeHand
  focus: Focus
  name: string
  growth: Growth
  /** The year of the plan one is in. */
  today: number
  touch: boolean
  hint: boolean
}) {
  const root = useRef<HTMLDivElement>(null)
  const growthRef = useRef(growth)
  growthRef.current = growth
  const [pull, setPull] = useState<{ from: number; year: number; px: number } | null>(null)
  /** Where the pull began on the screen, the year at its foot, and the one to come back to. */
  const began = useRef<{ y: number; from: number; back: number } | null>(null)
  const held = useRef(false)
  held.current = pull != null

  // The bud stands on the crown, at every image; while it is pulled, its stem holds still.
  useEffect(() => {
    const el = root.current
    if (!el) return
    const { plant, spot } = focus
    let kept: Px | null = null
    const at = { ...spot, z: hand.altitude(spot) }
    return hand.pin(el, (sight) => {
      if (held.current && kept) return
      const size = standsAt(plant, Math.max(0, hand.year() - plant.start)) ?? standsAt(plant, 0)
      const top = sight.above(at, size?.height ?? 1)
      el.style.visibility = top ? 'visible' : 'hidden'
      if (!top) return
      kept = top
      el.style.transform = `translate3d(${top.x.toFixed(1)}px, ${top.y.toFixed(1)}px, 0)`
    })
  }, [hand, focus])

  function letGo() {
    if (began.current && pull) growthRef.current.set(began.current.back)
    began.current = null
    setPull(null)
  }
  // Gone while it was pulled: the year is given back.
  useEffect(() => () => { if (began.current && held.current) growthRef.current.set(began.current.back) }, [])

  function to(year: number, px: number) {
    if (!began.current) return
    if (pull?.year !== year) growth.set(year)
    setPull({ from: began.current.from, year, px })
  }

  const from = pull?.from ?? Math.round(growth.target)
  const year = pull?.year ?? from
  const size = standsAt(focus.plant, Math.max(0, year - focus.plant.start))
  const px = pull?.px ?? 0
  const height = size ? metres(Math.round(size.height * 10) / 10) : null

  return (
    <div ref={root} className="stroke-keeps pointer-events-none absolute left-0 top-0 z-[15] size-0">
      {pull && (
        <svg width="80" height={PULL_PX + 30} viewBox={`-40 ${-PULL_PX - 20} 80 ${PULL_PX + 30}`} className="absolute -left-10 overflow-visible" style={{ top: -PULL_PX - 20 }} aria-hidden>
          <path d={`M0 6 V${-px - 8}`} className="stroke-paper" strokeWidth="7" strokeLinecap="round" />
          <path d={`M0 6 V${-px - 8}`} className="stroke-leaf-700" strokeWidth="3" strokeLinecap="round" />
          {notches(from).map((notch) => (notch.share * PULL_PX <= px + 1 ? (
            <path
              key={notch.year} transform={`translate(0 ${-notch.share * PULL_PX})`} className="fill-leaf-500 stroke-leaf-800" strokeWidth="1.3" strokeLinejoin="round"
              d="M0 0C-5-8-14-9-20-5-15 2-6 4 0 0ZM0 0C5-8 14-9 20-5 15 2 6 4 0 0Z"
            />
          ) : (
            <path key={notch.year} d={`M-6 ${-notch.share * PULL_PX}H6`} className="stroke-paper" strokeWidth="2.5" strokeLinecap="round" />
          )))}
        </svg>
      )}
      <IconButton
        role="slider" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={GROWTH_YEARS} aria-valuenow={year}
        aria-valuetext={`${t('relief_stroke.bud.reading', { year })}${height ? `, ${t('relief_stroke.bud.tall', { height })}` : ''}`}
        label={t('relief_stroke.bud.label', { name })}
        className={clsx('pointer-events-auto absolute -left-6 size-12! touch-none cursor-grab bg-transparent! active:cursor-grabbing [&_svg]:drop-shadow-[0_1px_2px_rgb(26_26_26/0.45)]', !pull && 'stroke-sway')}
        style={{ top: -44 - px }}
        onPointerDown={(event) => {
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          event.currentTarget.focus({ preventScroll: true })
          const back = growth.target
          began.current = { y: event.clientY, from: Math.min(today, Math.round(back)), back }
        }}
        onPointerMove={(event) => {
          if (!began.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
          const up = Math.min(PULL_PX, Math.max(0, began.current.y - event.clientY))
          if (!pull && up < 3) return
          to(pulled(began.current.from, up), up)
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onKeyDown={(event) => {
          const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key]
          const leap = event.key === 'PageUp' || event.key === 'End'
          if (event.key === 'Escape' && began.current) { event.stopPropagation(); return letGo() }
          if (!step && !leap && event.key !== 'Home') return
          event.preventDefault()
          event.stopPropagation()
          began.current ??= { y: 0, from: Math.min(today, Math.round(growth.target)), back: growth.target }
          const base = began.current.from
          const next = event.key === 'Home' ? base : leap ? notches(year)[0]?.year ?? GROWTH_YEARS : Math.min(GROWTH_YEARS, Math.max(base, year + (step ?? 0)))
          to(next, base >= GROWTH_YEARS ? 0 : ((next - base) / (GROWTH_YEARS - base)) * PULL_PX)
        }}
        onBlur={() => { if (began.current) letGo() }}
      >
        <Tip />
      </IconButton>
      {pull && (
        <p className={clsx('absolute whitespace-nowrap rounded-xl bg-paper/95 px-3 py-1 shadow-[0_3px_10px_rgb(26_26_26/0.18)]', touch ? 'left-9' : 'left-7')} style={{ top: -px - 44 }}>
          <span className="font-serif text-2xl font-semibold text-prune-700">{t('relief_stroke.bud.reading', { year })}</span>
          {height && <span className="ml-2 text-base text-loam-800">{height}</span>}
        </p>
      )}
      {!pull && hint && (
        <p className="absolute -top-20 left-0 -translate-x-1/2 -rotate-1 whitespace-nowrap rounded-full bg-paper/95 px-3 font-hand text-xl font-semibold leading-8 text-leaf-800 shadow-[0_2px_8px_rgb(26_26_26/0.16)]">{t('relief_stroke.bud.hint')}</p>
      )}
    </div>
  )
}
