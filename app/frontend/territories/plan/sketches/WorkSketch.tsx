import clsx from 'clsx'
import { memo, useId, useMemo } from 'react'
import { t } from '@/lib/i18n'
import { INK, PAPER } from './palette'
import { paint, type SketchKind } from './scenes'
import { FLOOR, H, Sheet, W, smooth, type Pt } from './sheet'

export type { SketchKind }

/**
 * One work of the plan, cut open and painted as in a field notebook: what it
 * is on an ordinary day, and what it does on the day of a great rain. Both
 * weathers share the same framing and the same land, so that switching shows
 * what the water does (the machines go in, the umbrellas come out); `age` is
 * the age of what was planted.
 */
export const WorkSketch = memo(function WorkSketch({ kind, weather, age, className }: {
  kind: SketchKind
  weather: 'dry' | 'flood'
  age: 1 | 5 | 15 | 30
  className?: string
}) {
  const id = useId().replace(/[^\w-]/g, '')
  const { marks, notes } = useMemo(() => paint(new Sheet(weather === 'flood', age), kind), [kind, weather, age])
  const words = (key: string) => t(`territories.sketches.${kind}.${weather}.${key}`)
  return (
    <div className={clsx('@container overflow-hidden rounded-2xl bg-loam-50 ring-1 ring-loam-900/10', className)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={words('alt')} className="block h-auto w-full" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <defs>
          {/* The hand that trembles a little, then the grain of the paper through the washes. */}
          <filter id={`${id}-paper`} x="0" y="0" width={W} height={H} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="7" result="hand" />
            <feDisplacementMap in="SourceGraphic" in2="hand" scale="4" xChannelSelector="R" yChannelSelector="G" result="drawn" />
            <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="3" />
            <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.75 0.58" result="grain" />
            <feComposite in="drawn" in2="grain" operator="in" />
          </filter>
          <clipPath id={`${id}-edge`}><path d={EDGE} /></clipPath>
        </defs>
        <g filter={`url(#${id}-paper)`}>
          <g clipPath={`url(#${id}-edge)`}>
            {marks.map(({ d, fill, stroke, w, o }, i) => <path key={i} d={d} fill={fill} stroke={stroke} strokeWidth={w} opacity={o} />)}
          </g>
        </g>
        {notes.map(({ key, x, y, arrow }) => (
          <g key={key}>
            <path d={arrow} stroke={PAPER} strokeWidth="4" opacity="0.75" />
            <path d={arrow} stroke={INK} strokeWidth="1.25" opacity="0.9" />
            <text x={x} y={y} textAnchor="middle" fill={INK} stroke={PAPER} strokeWidth="5" paintOrder="stroke" className="font-serif text-[17px] font-medium @max-[400px]:text-[19.5px]">{words(key)}</text>
          </g>
        ))}
      </svg>
    </div>
  )
})

/** The painted part stops a little unevenly, as a wash does before the edge of the page. */
const EDGE = smooth([
  ...Array.from({ length: 12 }, (_, i): Pt => [9 + i * 38.4, 5 + Math.sin(i * 2.1) * 2]),
  ...Array.from({ length: 6 }, (_, i): Pt => [431 + Math.sin(i * 1.7) * 2, 24 + i * 34]),
  ...Array.from({ length: 12 }, (_, i): Pt => [431 - i * 38.4, FLOOR + 4]),
  ...Array.from({ length: 6 }, (_, i): Pt => [9 + Math.sin(i * 2.3) * 2, 196 - i * 34]),
])
