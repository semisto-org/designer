import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { PlainButton } from '@/components/ui/PlainButton'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { availableMoments, type Moment } from '@/map/time/moment'
import { Sprite } from './art'
import { useStudio } from './store'

/** How far up the stem each moment sits; the arrival lies under the ground. */
const HEIGHT: Record<Moment, number> = { arrival: -0.1, today: 0, year5: 0.31, year15: 0.69, year30: 1 }
const label = (moment: Moment) => ({
  arrival: t('studio.stem.arrival'), today: t('studio.stem.today'), year5: t('studio.stem.year5'), year15: t('studio.stem.year15'), year30: t('studio.stem.year30'),
})[moment]
/** The stem, from the ground (0) to the thirtieth year (1): it sways a little. */
const X = (up: number) => 8 * Math.sin(up * 7.2) - 2
const LEAVES = [0.16, 0.36, 0.5, 0.82]

/**
 * The years ahead as a plant that grows on the right of the page: choose
 * one, the garden takes its size on the land, and the rest of the stem stays
 * dotted.
 */
export function Stem({ compact = false }: { compact?: boolean }) {
  const { timeline, moment, setMoment } = useEditor()
  const simple = useStudio((s) => s.level === 'simple')
  const box = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const read = () => setHeight(element.clientHeight)
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const moments = availableMoments(timeline).filter((m) => m !== 'arrival' || !simple || moment === 'arrival')
  const onKey = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowUp' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowDown' || event.key === 'ArrowLeft' ? -1 : 0
    const next = moments[moments.indexOf(moment) + step]
    if (!step) return
    event.preventDefault()
    if (!next) return
    setMoment(next)
    box.current?.querySelector<HTMLElement>(`[data-moment="${next}"]`)?.focus()
  }

  const top = 34
  const ground = height - (moments.includes('arrival') ? 62 : 26)
  const y = (up: number) => ground - up * (ground - top)
  const grown = Math.max(0, HEIGHT[moment])
  const line = (from: number, to: number) => {
    const points = Array.from({ length: 25 }, (_, i) => from + ((to - from) * i) / 24)
    return points.map((up, i) => `${i ? 'L' : 'M'}${(40 + X(up)).toFixed(1)} ${y(up).toFixed(1)}`).join('')
  }
  return (
    <div ref={box} role="radiogroup" aria-label={t('studio.stem.label')} onKeyDown={onKey} className="studio-stem" data-compact={compact || undefined}>
      {height > 200 && (
        <>
          <svg aria-hidden width="80" height={height} className="absolute right-0 top-0 overflow-visible">
            <path d={line(grown, 1)} className="ahead" />
            <g filter="url(#studio-rough)">
              <path d={line(0, Math.max(0.04, grown))} className="grown" />
              {LEAVES.filter((up) => up < grown - 0.05).map((up, i) => (
                <path key={up} className="leaf" d="M0 0C6-11 22-13 31-6 25 5 10 8 0 0Z" transform={`translate(${40 + X(up)} ${y(up)}) scale(${i % 2 ? 1 : -1} 1) rotate(-12)`} />
              ))}
              <ellipse cx={38} cy={ground + 6} rx="21" ry="8" className="soil" />
            </g>
          </svg>
          {moments.map((m) => {
            const chosen = m === moment
            return (
              <PlainButton
                key={m} role="radio" aria-checked={chosen} title={compact ? label(m) : undefined} tabIndex={chosen ? 0 : -1} data-moment={m} onClick={() => setMoment(m)}
                className="studio-year pointer-events-auto" style={{ top: m === 'arrival' ? ground + 38 : y(HEIGHT[m]) }}
              >
                <span className="name">{label(m)}</span>
                <span className="mark" style={{ transform: `translateX(${X(Math.max(0, HEIGHT[m]))}px)` }}>
                  {chosen && m !== 'today' && m !== 'arrival'
                    ? <Sprite name={m === 'year5' ? 'groseillier' : m === 'year15' ? 'fruit' : 'pommier_fruit'} size={m === 'year5' ? 44 : 62} />
                    : <i data-soil={m === 'today' || undefined} />}
                </span>
              </PlainButton>
            )
          })}
        </>
      )}
    </div>
  )
}
