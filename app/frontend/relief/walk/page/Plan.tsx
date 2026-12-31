import clsx from 'clsx'
import { useMemo, useRef, type ReactNode } from 'react'
import { t } from '@/lib/i18n'
import { STRATA_COLORS } from '@/map/plants/strataColors'
import { toGrid, toLngLat } from '@/relief/grid'
import type { Garden } from '../edition.ts'
import { crownAt, drawn, frameOf, metaOf, outline } from './drawing.ts'
import type { PublicStop } from '../types.ts'

type Position = [number, number]

/**
 * The land drawn from above: what waits for the relief, and what takes its
 * place where a browser cannot draw it. The same years, stops and places.
 */
export function Plan({ garden, today, year, stop, stops, at, marks, onStop, onTouch, className }: {
  garden: Garden
  today: boolean
  year: number
  /** Looked at closer. */
  stop: PublicStop | null
  stops: readonly PublicStop[]
  at: number | null
  marks: { key: string; at: Position; children: ReactNode }[]
  onStop?: (index: number) => void
  onTouch?: (place: Position) => void
  className?: string
}) {
  const svg = useRef<SVGSVGElement>(null)
  const meta = useMemo(() => metaOf(garden), [garden])
  const { shapes, crowns } = useMemo(() => drawn(garden, today), [garden, today])
  const land = useMemo(() => outline(garden), [garden])
  const whole = useMemo(() => frameOf(garden), [garden])
  // Closer to the stop, never so close that one no longer knows where it is.
  const frame = stop ? frameOf(garden, { center: stop.view.center, widthM: Math.max(45, Math.min(whole.width, whole.height) * 0.55) }) : whole
  const unit = Math.max(frame.width, frame.height) / 100
  const spot = (place: Position) => toGrid(meta, place)

  function touched(event: React.PointerEvent) {
    const matrix = svg.current?.getScreenCTM()
    if (!matrix || !onTouch || (event.target as Element).closest('[data-stone]')) return
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    onTouch(toLngLat(meta, p))
  }

  return (
    <svg
      ref={svg} viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`} preserveAspectRatio={stop ? 'xMidYMid slice' : 'xMidYMid meet'} className={clsx('walk-plan', stop && 'walk-plan-near', className)}
      role="img" aria-label={t('relief_walk.page.plan')} onPointerUp={onTouch ? touched : undefined}
    >
      {land && <path d={land} className="walk-plan-land" strokeWidth={unit * 0.5} strokeDasharray={`${unit * 2.4} ${unit * 1.2}`} />}
      {shapes.map((shape, i) => <path key={i} d={shape.d} data-look={shape.look} strokeWidth={unit * (shape.look === 'way' ? 1.5 : shape.look === 'hedge' ? 1.8 : 0.4)} fill={shape.closed ? undefined : 'none'} />)}
      <g className="walk-plan-crowns">
        {crowns.map((crown, i) => {
          const spread = crownAt(crown, year)
          return spread ? <circle key={i} cx={crown.x} cy={crown.y} r={Math.max(unit * 0.35, spread / 2)} style={{ fill: STRATA_COLORS[crown.strata], stroke: STRATA_COLORS[crown.strata] }} strokeWidth={unit * 0.15} /> : null
        })}
      </g>
      {onStop && stops.map((s, i) => {
        const p = spot(s.view.center)
        return (
          <g
            key={s.id} data-stone role="button" tabIndex={0} aria-label={t('relief_walk.page.go', { number: i + 1, name: s.name })} transform={`translate(${p.x} ${p.y})`}
            onPointerUp={() => onStop(i)} onKeyDown={(event) => { if (event.key === 'Enter') onStop(i) }} className={clsx('walk-plan-stone', at === i && 'walk-plan-stone-on')}
          >
            <circle r={unit * 6.5} className="opacity-0" />
            <circle r={unit * 2.8} strokeWidth={unit * 0.35} />
            <text textAnchor="middle" dominantBaseline="central" fontSize={unit * 4}>{i + 1}</text>
          </g>
        )
      })}
      {marks.map((mark) => { const p = spot(mark.at); return <circle key={mark.key} cx={p.x} cy={p.y} r={unit * 1.6} strokeWidth={unit * 0.6} className="walk-plan-mark" /> })}
    </svg>
  )
}
